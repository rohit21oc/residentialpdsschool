import type { Express, Request, Response } from 'express';
import { StudentStatusHistoryModel } from '../models/StudentStatusHistory.ts';
import { StudentEnrollmentModel } from '../models/StudentEnrollment.ts';
import { StudentStatusRequestModel } from '../models/StudentStatusRequest.ts';
import { Store } from '../services/memoryStore.ts';
import {
  ENROLLMENT_CLOSING_STATUSES,
  READMITTABLE_STATUSES,
  STATUS_LABELS,
  canDecideRequest,
  countByStatus,
  decideApproval,
  describeChange,
  isIsoDate,
  isTransitionAllowed,
  normalizeStatus,
  outcomeForStatus,
  releasesHostelAndTransport,
  shouldAutoReactivate,
  statusOf,
  suspensionDue,
  validateStatusChange,
  type AnyStudentStatus,
  type StatusChangeInput,
  type StatusHistoryRecord,
} from '../../src/utils/studentStatus.ts';
import { sameSession } from '../../src/utils/academicSession.ts';
import { statusAccessFor } from '../../src/utils/studentStatusAccess.ts';

/**
 * Student status management: the six statuses (Active, Suspended, Withdrawn, Inactive, Graduated,
 * Transferred), the confirmation form rules, approval, status history, session-wise enrollments,
 * re-admission and suspension expiry.
 *
 * Rules live in src/utils/studentStatus.ts (shared with the web app). This file applies them to the
 * records. Nothing here deletes student data: a status change only updates the profile's current
 * status and adds history, enrollment and audit rows. Attendance, fees, payments, marks and
 * documents are keyed by student id and are never touched.
 */

export interface StatusActor {
  id: string;
  name: string;
  role: string;
  /** Holds `students.status.change` (or approve). */
  canChange: boolean;
  /** Holds `students.status.approve`: changes take effect at once. */
  canApprove: boolean;
  /** May read histories (any signed-in office role with `students.view`). */
  canView: boolean;
}

/**
 * What a signed-in user may do with student status.
 * Roles saved before these permissions existed fall back to their built-in default (Principal and above
 * can approve; Vice Principal can request) unless the permission was denied on purpose.
 */
export function buildStatusActor(user: any): StatusActor | null {
  if (!user) return null;
  return { id: String(user.id || ''), name: user.name || user.id || 'Unknown', role: String(user.role || '').toUpperCase(), ...statusAccessFor(user) };
}

export interface StudentStatusDeps {
  requireAuth: (req: Request, res: Response, next: any) => any;
  getActor: (req: Request) => StatusActor | null;
  getStudents: () => any[];
  getClasses: () => any[];
  getFeeLedgers: () => any[];
  today: () => string;
  /** Saves part of a student in the database. Resolves false when the database could not save it. */
  updateStudentInDb: (id: string, patch: Record<string, any>) => Promise<boolean>;
  isDbConnected: () => boolean;
  persistStudents: () => void;
  stripSecrets: <T extends Record<string, any>>(s: T) => T;
  /** Frees the hostel bed and van seat of students who are no longer enrolled. */
  releaseHostelAndTransport: () => void;
  refreshStudents?: () => Promise<void>;
  logAudit: (userName: string, role: string, action: string, entity: string, entityId: string, details: string) => void;
  broadcast: (student: any, description: string) => void;
}

const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const clean = (v: unknown, max = 500) => String(v ?? '').trim().slice(0, max);
const cleanDate = (v: unknown) => {
  const s = String(v ?? '').trim().slice(0, 10);
  return isIsoDate(s) ? s : '';
};

export function registerStudentStatusRoutes(app: Express, deps: StudentStatusDeps) {
  const history = new Store<StatusHistoryRecord>(StudentStatusHistoryModel, 'timestamp', 'StudentStatusHistory');
  const enrollments = new Store<any>(StudentEnrollmentModel, 'startDate', 'StudentEnrollment');
  const requests = new Store<any>(StudentStatusRequestModel, 'requestedAt', 'StudentStatusRequest');

  const ready = async () => {
    await Promise.all([history.ready(), enrollments.ready(), requests.ready()]);
  };

  const findStudent = (idOrAdm: string) =>
    deps.getStudents().find((s) => s.id === idOrAdm || s.admissionNumber === idOrAdm || (s as any)._id?.toString() === idOrAdm);

  // -------------------------------------------------------------------------------------------
  // Enrollments (session-wise, separate from the profile)
  // -------------------------------------------------------------------------------------------

  const openEnrollment = (studentId: string) => enrollments.items.find((e) => e.studentId === studentId && e.status === 'OPEN');
  const enrollmentsOf = (studentId: string) =>
    enrollments.items
      .filter((e) => e.studentId === studentId)
      .sort((a, b) => (a.admissionSequence || 1) - (b.admissionSequence || 1) || String(a.startDate).localeCompare(String(b.startDate)));

  async function closeEnrollment(e: any, endDate: string, outcome: string, reason: string, by: string, transfer?: any) {
    await enrollments.upsert({
      ...e,
      status: 'CLOSED',
      endDate,
      outcome,
      closedReason: reason,
      closedBy: by,
      closedAt: new Date().toISOString(),
      ...(transfer ? { transfer } : {}),
    });
  }

  async function createEnrollment(student: any, startDate: string, by: string, sequence?: number) {
    const existing = enrollmentsOf(student.id);
    const rec = {
      id: newId('enr'),
      studentId: student.id,
      studentName: student.name,
      admissionNumber: student.admissionNumber,
      admissionSequence: sequence || (existing.length ? Math.max(...existing.map((x) => x.admissionSequence || 1)) : 1),
      academicSession: student.academicSession || '',
      classId: student.classId,
      className: student.className,
      section: student.section,
      rollNumber: student.rollNumber,
      status: 'OPEN',
      startDate,
      openedBy: by,
      openedAt: new Date().toISOString(),
    };
    await enrollments.upsert(rec);
    return rec;
  }

  /**
   * Keeps the enrollment history in step with the profile. Call after admission, promotion, a class
   * change or a move to another session: when the class, section or session no longer matches the open
   * enrollment, that enrollment is closed (PROMOTED / CLASS_CHANGED) and a new one is opened.
   * A student whose enrollment is closed (withdrawn, graduated, transferred) gets no new enrollment here.
   */
  async function syncEnrollment(student: any, by = 'System') {
    if (!student?.id) return null;
    await ready();
    const status = statusOf(student);
    const open = openEnrollment(student.id);
    if (ENROLLMENT_CLOSING_STATUSES.includes(status)) return open || null;
    const today = deps.today();
    if (!open) {
      const start = cleanDate(student.enrollmentDate) || cleanDate(student.admissionDate) || today;
      return createEnrollment(student, start, by);
    }
    const sameYear = sameSession(open.academicSession, student.academicSession);
    const sameClass = open.classId === student.classId && String(open.section || '') === String(student.section || '');
    if (sameYear && sameClass) {
      if (String(open.rollNumber || '') !== String(student.rollNumber || '')) {
        await enrollments.upsert({ ...open, rollNumber: student.rollNumber });
      }
      return open;
    }
    const outcome = sameYear ? 'CLASS_CHANGED' : 'PROMOTED';
    await closeEnrollment(open, today, outcome, outcome === 'PROMOTED' ? 'Moved to the next session or class' : 'Class or section changed', by);
    return createEnrollment(student, today, by, open.admissionSequence || 1);
  }

  /**
   * One-time fill for students that existed before enrollments were tracked: one OPEN (or CLOSED, for a
   * left student) enrollment from the profile, plus a CLOSED row for every earlier session in the
   * student's academic history.
   */
  async function backfillEnrollments() {
    await ready();
    const have = new Set(enrollments.items.map((e) => e.studentId));
    const created: any[] = [];
    for (const s of deps.getStudents()) {
      if (have.has(s.id)) continue;
      const status = statusOf(s);
      const start = cleanDate(s.enrollmentDate) || cleanDate(s.admissionDate) || deps.today();
      const closed = ENROLLMENT_CLOSING_STATUSES.includes(status);
      const prior: any[] = Array.isArray(s.academicHistory) ? s.academicHistory : [];
      let seq = 1;
      for (const h of prior) {
        if (!h?.session || sameSession(h.session, s.academicSession)) continue;
        created.push({
          id: newId('enr'),
          studentId: s.id,
          studentName: s.name,
          admissionNumber: s.admissionNumber,
          admissionSequence: seq,
          academicSession: h.session,
          className: h.className,
          section: h.section,
          rollNumber: h.rollNumber,
          status: 'CLOSED',
          startDate: start,
          endDate: cleanDate(h.promotionDate) || start,
          outcome: 'PROMOTED',
          closedReason: h.result ? `Result: ${h.result}` : 'Promoted',
          openedBy: 'System (history import)',
          closedBy: 'System (history import)',
        });
      }
      created.push({
        id: newId('enr'),
        studentId: s.id,
        studentName: s.name,
        admissionNumber: s.admissionNumber,
        admissionSequence: seq,
        academicSession: s.academicSession || '',
        classId: s.classId,
        className: s.className,
        section: s.section,
        rollNumber: s.rollNumber,
        status: closed ? 'CLOSED' : 'OPEN',
        startDate: start,
        ...(closed
          ? {
              endDate: cleanDate(s.statusEffectiveDate) || start,
              outcome: outcomeForStatus(status),
              closedReason: s.statusReason || STATUS_LABELS[status],
              closedBy: 'System (history import)',
              ...(s.transferDetails ? { transfer: s.transferDetails } : {}),
            }
          : {}),
        openedBy: 'System (history import)',
        openedAt: new Date().toISOString(),
      });
    }
    if (created.length) await enrollments.upsertMany(created);
    return created.length;
  }

  // -------------------------------------------------------------------------------------------
  // Applying a change
  // -------------------------------------------------------------------------------------------

  const highestClassOrder = () => {
    const orders = deps
      .getClasses()
      .filter((c) => (c.status || 'ACTIVE') === 'ACTIVE')
      .map((c) => Number(c.numericOrder))
      .filter((n) => Number.isFinite(n));
    return orders.length ? Math.max(...orders) : null;
  };
  const isHighestClass = (student: any): boolean | undefined => {
    const top = highestClassOrder();
    if (top === null) return undefined;
    const cls = deps.getClasses().find((c) => c.id === student.classId || c.name === student.className);
    if (!cls || !Number.isFinite(Number(cls.numericOrder))) return undefined;
    return Number(cls.numericOrder) === top;
  };

  /** Unpaid dues and bills dated after the effective date, so the office can settle or review them. */
  function feeNotes(student: any, effectiveDate: string) {
    const rows = deps.getFeeLedgers().filter((l) => l.studentId === student.id);
    const unpaid = rows.filter((l) => !['PAID', 'WAIVED'].includes(String(l.status || '').toUpperCase()) && Number(l.pendingAmount ?? 0) > 0);
    const after = rows.filter((l) => String(l.createdAt || l.dueDate || '').slice(0, 10) > effectiveDate);
    return {
      unpaidBills: unpaid.length,
      unpaidAmount: Math.round(unpaid.reduce((n, l) => n + Number(l.pendingAmount || 0), 0)),
      billsDatedAfterEffectiveDate: after.length,
    };
  }

  interface ApplyArgs {
    student: any;
    input: StatusChangeInput;
    actor: { id?: string; name: string; role: string };
    approver: { name: string; role?: string };
    source: StatusHistoryRecord['source'];
    requestId?: string;
  }

  async function applyStatusChange({ student, input, actor, approver, source, requestId }: ApplyArgs) {
    const from = statusOf(student);
    const to = normalizeStatus(input.status) as AnyStudentStatus;
    const effectiveDate = cleanDate(input.effectiveDate) || deps.today();
    const reason = clean(input.reason);
    const remarks = clean(input.remarks, 1000);
    const nowIso = new Date().toISOString();

    const patch: Record<string, any> = {
      status: to,
      statusEffectiveDate: effectiveDate,
      statusReason: reason,
      statusChangedAt: nowIso,
    };
    const details: Record<string, unknown> = {};

    if (to === 'SUSPENDED') {
      patch.suspension = {
        startDate: cleanDate(input.suspensionStartDate) || effectiveDate,
        endDate: cleanDate(input.suspensionEndDate),
        reason,
        approvingAuthority: clean(input.approvingAuthority, 200),
        autoReactivate: input.autoReactivate !== false,
        approvedBy: approver.name,
      };
      details.suspension = patch.suspension;
    } else if (from === 'SUSPENDED') {
      // The suspension is over. Its details stay in the history row below.
      details.endedSuspension = student.suspension || null;
      patch.suspension = null;
    }
    if (to === 'TRANSFERRED') {
      patch.transferDetails = {
        destinationSchool: clean(input.destinationSchool, 200),
        tcNumber: clean(input.tcNumber, 100),
        tcIssueDate: cleanDate(input.tcIssueDate),
        transferDate: effectiveDate,
      };
      details.transfer = patch.transferDetails;
    }

    // Activity timeline shown on the student's profile (same shape the profile already uses).
    const activity = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: effectiveDate,
      title: `Status changed to ${STATUS_LABELS[to]}`,
      description: `Status changed from ${STATUS_LABELS[from]} to ${STATUS_LABELS[to]}. Reason: ${reason}${remarks ? `. Remarks: ${remarks}` : ''}`,
      category: 'STATUS',
      performedBy: actor.name,
    };
    patch.activityHistory = [activity, ...(Array.isArray(student.activityHistory) ? student.activityHistory : [])];

    // 1. Save the student first. If the database refuses, nothing else changes.
    if (deps.isDbConnected()) {
      const saved = await deps.updateStudentInDb(student.id, patch);
      if (!saved) throw new Error('Could not save the status change. Please try again.');
    }
    Object.assign(student, patch);
    if (patch.suspension === null) delete student.suspension;
    deps.persistStudents();

    // 2. Enrollment: close it for withdrawn / graduated / transferred.
    let enrollmentId: string | undefined;
    try {
      await ready();
      let open = openEnrollment(student.id);
      if (!open && from !== 'ADMITTED') open = (await syncEnrollment({ ...student, status: from }, actor.name)) || undefined;
      enrollmentId = open?.id;
      if (open && ENROLLMENT_CLOSING_STATUSES.includes(to)) {
        await closeEnrollment(open, effectiveDate, outcomeForStatus(to) as string, reason, actor.name, patch.transferDetails);
      }
    } catch (err: any) {
      console.warn('[StudentStatus] Enrollment update failed:', err?.message);
    }

    // 3. History row (append-only) and the audit log.
    const record: StatusHistoryRecord = {
      id: newId('ssh'),
      studentId: student.id,
      studentName: student.name,
      admissionNumber: student.admissionNumber,
      oldStatus: from,
      newStatus: to,
      reason,
      remarks: remarks || undefined,
      effectiveDate,
      changedBy: actor.name,
      changedById: actor.id,
      changedByRole: actor.role,
      approvedBy: approver.name,
      approvedByRole: approver.role,
      timestamp: nowIso,
      source,
      enrollmentId,
      requestId,
      details: Object.keys(details).length ? details : undefined,
    };
    try {
      await history.upsert(record);
    } catch (err: any) {
      console.error('[StudentStatus] History write failed:', err?.message);
    }
    deps.logAudit(
      actor.name,
      actor.role,
      'STUDENT_STATUS_CHANGE',
      'Student',
      student.id,
      `${student.name} (Adm ${student.admissionNumber}): ${describeChange(record)}; effective ${effectiveDate}; approved by ${approver.name}`
    );

    // 4. Other modules.
    if (releasesHostelAndTransport(to)) {
      try {
        deps.releaseHostelAndTransport();
      } catch (err) {
        console.warn('[StudentStatus] Hostel/transport release warning:', err);
      }
    }
    deps.broadcast(student, `Changed status of ${student.name} to ${STATUS_LABELS[to]}`);
    return { record, fees: ENROLLMENT_CLOSING_STATUSES.includes(to) || to === 'INACTIVE' ? feeNotes(student, effectiveDate) : undefined };
  }

  // -------------------------------------------------------------------------------------------
  // Re-admission
  // -------------------------------------------------------------------------------------------

  function nextRoll(classId: string, section: string, session: string, wanted?: string): string {
    const peers = deps
      .getStudents()
      .filter(
        (s) =>
          ['ACTIVE', 'SUSPENDED'].includes(statusOf(s)) &&
          s.classId === classId &&
          String(s.section) === String(section) &&
          sameSession(s.academicSession, session)
      );
    const taken = new Set(peers.map((s) => String(s.rollNumber)));
    if (wanted && !taken.has(wanted)) return wanted;
    const max = peers.reduce((n, s) => Math.max(n, parseInt(s.rollNumber || '', 10) || 0), 0);
    return String(max + 1);
  }

  function validateReadmission(student: any, input: any): { errors: string[]; cls?: any } {
    const errors: string[] = [];
    const from = statusOf(student);
    if (!READMITTABLE_STATUSES.includes(from)) errors.push(`Only a withdrawn, graduated, transferred or inactive student can be re-admitted (this student is ${STATUS_LABELS[from]}).`);
    if (!clean(input.reason)) errors.push('Reason is required.');
    const eff = input.effectiveDate;
    if (!eff) errors.push('Re-admission date is required.');
    else if (!isIsoDate(eff)) errors.push('Re-admission date must be a valid date (YYYY-MM-DD).');
    else if (eff > deps.today()) errors.push('Re-admission date cannot be in the future.');
    const cls = deps.getClasses().find((c) => c.id === input.classId || c.name === input.classId);
    if (!cls) errors.push('Choose the class to re-admit the student into.');
    const section = clean(input.section, 20);
    if (!section) errors.push('Choose a section.');
    else if (cls && Array.isArray(cls.sections) && cls.sections.length && !cls.sections.map(String).includes(section)) {
      const detailed = Array.isArray(cls.detailedSections) ? cls.detailedSections.map((d: any) => String(d.name)) : [];
      if (!detailed.includes(section)) errors.push(`Section ${section} does not exist in ${cls.name}.`);
    }
    if (!clean(input.academicSession, 40)) errors.push('Academic session is required.');
    return { errors, cls };
  }

  async function applyReadmission(student: any, input: any, actor: any, approver: { name: string; role?: string }, requestId?: string) {
    const from = statusOf(student);
    const cls = deps.getClasses().find((c) => c.id === input.classId || c.name === input.classId);
    const effectiveDate = cleanDate(input.effectiveDate) || deps.today();
    const reason = clean(input.reason);
    const remarks = clean(input.remarks, 1000);
    const section = clean(input.section, 20);
    const session = clean(input.academicSession, 40);
    const rollNumber = nextRoll(cls.id, section, session, clean(input.rollNumber, 20) || undefined);
    const nowIso = new Date().toISOString();

    await ready();
    const previous = {
      className: student.className,
      section: student.section,
      academicSession: student.academicSession,
      rollNumber: student.rollNumber,
    };
    const activity = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: effectiveDate,
      title: 'Re-admitted',
      description: `Re-admitted to ${cls.name} ${section} (${session}) from ${STATUS_LABELS[from]}. Reason: ${reason}${remarks ? `. Remarks: ${remarks}` : ''}`,
      category: 'STATUS',
      performedBy: actor.name,
    };
    const patch: Record<string, any> = {
      status: 'ACTIVE',
      classId: cls.id,
      className: cls.name,
      section,
      academicSession: session,
      rollNumber,
      // Fees restart from the re-admission date: months of the earlier stay are not billed again.
      enrollmentDate: effectiveDate,
      feeStartDate: effectiveDate,
      statusEffectiveDate: effectiveDate,
      statusReason: reason,
      statusChangedAt: nowIso,
      suspension: null,
      activityHistory: [activity, ...(Array.isArray(student.activityHistory) ? student.activityHistory : [])],
    };
    if (deps.isDbConnected()) {
      const saved = await deps.updateStudentInDb(student.id, patch);
      if (!saved) throw new Error('Could not save the re-admission. Please try again.');
    }
    Object.assign(student, patch);
    delete student.suspension;
    deps.persistStudents();

    let closedId: string | undefined;
    const open = openEnrollment(student.id);
    if (open) {
      closedId = open.id;
      await closeEnrollment(open, effectiveDate, 'READMITTED', reason, actor.name);
    } else {
      const last = enrollmentsOf(student.id).slice(-1)[0];
      closedId = last?.id;
    }
    const seq = Math.max(0, ...enrollmentsOf(student.id).map((e) => e.admissionSequence || 1)) + 1;
    const enrollment = await createEnrollment(student, effectiveDate, actor.name, seq);

    const record: StatusHistoryRecord = {
      id: newId('ssh'),
      studentId: student.id,
      studentName: student.name,
      admissionNumber: student.admissionNumber,
      oldStatus: from,
      newStatus: 'ACTIVE',
      reason,
      remarks: remarks || undefined,
      effectiveDate,
      changedBy: actor.name,
      changedById: actor.id,
      changedByRole: actor.role,
      approvedBy: approver.name,
      approvedByRole: approver.role,
      timestamp: nowIso,
      source: 'READMISSION',
      enrollmentId: enrollment.id,
      requestId,
      details: { readmission: true, previous, closedEnrollmentId: closedId, newEnrollmentId: enrollment.id, rollNumber },
    };
    try {
      await history.upsert(record);
    } catch (err: any) {
      console.error('[StudentStatus] History write failed:', err?.message);
    }
    deps.logAudit(
      actor.name,
      actor.role,
      'STUDENT_READMISSION',
      'Student',
      student.id,
      `${student.name} (Adm ${student.admissionNumber}) re-admitted from ${STATUS_LABELS[from]} to ${cls.name} ${section} (${session}); effective ${effectiveDate}; approved by ${approver.name}`
    );
    deps.broadcast(student, `Re-admitted ${student.name}`);
    return { record, enrollment };
  }

  // -------------------------------------------------------------------------------------------
  // Suspension expiry
  // -------------------------------------------------------------------------------------------

  async function processSuspensionExpiry() {
    await ready();
    const today = deps.today();
    const reactivated: string[] = [];
    const reviewDue: string[] = [];
    for (const s of deps.getStudents()) {
      if (!suspensionDue(s, today)) continue;
      if (!shouldAutoReactivate(s, today)) {
        reviewDue.push(s.id);
        continue;
      }
      try {
        await applyStatusChange({
          student: s,
          input: {
            status: 'ACTIVE',
            reason: `Suspension period ended on ${s.suspension?.endDate}`,
            effectiveDate: today,
            remarks: 'Reactivated automatically by the system.',
          },
          actor: { name: 'System', role: 'SYSTEM' },
          approver: { name: s.suspension?.approvedBy || s.suspension?.approvingAuthority || 'System' },
          source: 'SYSTEM',
        });
        reactivated.push(s.id);
      } catch (err: any) {
        console.warn('[StudentStatus] Auto-reactivation failed for', s.id, err?.message);
      }
    }
    return { reactivated, reviewDue };
  }

  let lastExpiryRun = 0;
  const maybeExpire = async () => {
    if (Date.now() - lastExpiryRun < 60_000) return;
    lastExpiryRun = Date.now();
    await processSuspensionExpiry().catch((e) => console.warn('[StudentStatus] Expiry run failed:', e?.message));
  };
  const timer = setInterval(() => void maybeExpire(), 10 * 60_000);
  (timer as any).unref?.();
  setTimeout(() => void backfillEnrollments().then(() => maybeExpire()).catch(() => {}), 20_000).unref?.();

  // -------------------------------------------------------------------------------------------
  // HTTP helpers
  // -------------------------------------------------------------------------------------------

  const needActor = (req: Request, res: Response, need: 'view' | 'change' | 'approve'): StatusActor | null => {
    const a = deps.getActor(req);
    if (!a) {
      res.status(401).json({ success: false, error: 'Unauthorized: Session expired or invalid token' });
      return null;
    }
    const ok = need === 'view' ? a.canView : need === 'change' ? a.canChange || a.canApprove : a.canApprove;
    if (!ok) {
      res.status(403).json({
        success: false,
        error:
          need === 'approve'
            ? 'Forbidden: Missing required permission [students.status.approve]'
            : need === 'change'
              ? 'Forbidden: Missing required permission [students.status.change]'
              : 'Forbidden: Insufficient privileges for this operation',
      });
      return null;
    }
    return a;
  };

  const requestView = (r: any) => ({ ...r });

  // ---- Summary counts ----------------------------------------------------------------------
  app.get('/api/students/status-summary', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'view');
    if (!actor) return;
    await deps.refreshStudents?.();
    await maybeExpire();
    const session = clean(req.query.academicSession, 40);
    const classId = clean(req.query.classId, 80);
    let list = deps.getStudents();
    if (session) list = list.filter((s) => !s.academicSession || sameSession(s.academicSession, session));
    if (classId && classId !== 'ALL') list = list.filter((s) => s.classId === classId || s.className === classId);
    const today = deps.today();
    await ready();
    res.json({
      success: true,
      counts: countByStatus(list, today),
      pendingRequests: requests.items.filter((r) => r.state === 'PENDING').length,
      asOf: today,
    });
  });

  // ---- History, enrollments, requests for one student ---------------------------------------
  app.get('/api/students/:id/status-history', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'view');
    if (!actor) return;
    const student = findStudent(req.params.id);
    if (!student) return res.status(404).json({ success: false, error: 'Student not found' });
    await ready();
    await syncEnrollment(student).catch(() => {});
    res.json({
      success: true,
      status: statusOf(student),
      suspension: student.suspension || null,
      transferDetails: student.transferDetails || null,
      history: history.items.filter((h) => h.studentId === student.id).sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))),
      enrollments: enrollmentsOf(student.id),
      pendingRequest: requests.items.find((r) => r.studentId === student.id && r.state === 'PENDING') || null,
      allowedTargets: statusOf(student) && ENROLLMENT_CLOSING_STATUSES.includes(statusOf(student)) ? [] : undefined,
    });
  });

  app.get('/api/students/:id/enrollments', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'view');
    if (!actor) return;
    const student = findStudent(req.params.id);
    if (!student) return res.status(404).json({ success: false, error: 'Student not found' });
    await ready();
    await syncEnrollment(student).catch(() => {});
    res.json({ success: true, enrollments: enrollmentsOf(student.id) });
  });

  // ---- School-wide status log (audit) -------------------------------------------------------
  app.get('/api/student-status/history', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'view');
    if (!actor) return;
    await ready();
    const status = normalizeStatus(req.query.status);
    const from = cleanDate(req.query.from);
    const to = cleanDate(req.query.to);
    const studentId = clean(req.query.studentId, 80);
    const limit = Math.min(500, Math.max(1, parseInt(String(req.query.limit || '100'), 10) || 100));
    let rows = history.items.slice();
    if (status) rows = rows.filter((h) => h.newStatus === status);
    if (studentId) rows = rows.filter((h) => h.studentId === studentId);
    if (from) rows = rows.filter((h) => h.effectiveDate >= from);
    if (to) rows = rows.filter((h) => h.effectiveDate <= to);
    rows.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
    res.json({ success: true, total: rows.length, history: rows.slice(0, limit) });
  });

  // ---- Change status ------------------------------------------------------------------------
  const handleChange = async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'change');
    if (!actor) return;
    await deps.refreshStudents?.();
    await ready();
    const student = findStudent(req.params.id);
    if (!student) return res.status(404).json({ success: false, error: 'Student not found' });

    const body = req.body || {};
    const input: StatusChangeInput = {
      status: String(body.status ?? ''),
      reason: clean(body.reason),
      effectiveDate: clean(body.effectiveDate, 10) || undefined,
      remarks: clean(body.remarks, 1000),
      suspensionStartDate: clean(body.suspensionStartDate, 10) || undefined,
      suspensionEndDate: clean(body.suspensionEndDate, 10) || undefined,
      autoReactivate: body.autoReactivate === undefined ? true : body.autoReactivate !== false && body.autoReactivate !== 'false',
      approvingAuthority: clean(body.approvingAuthority, 200),
      destinationSchool: clean(body.destinationSchool, 200),
      tcNumber: clean(body.tcNumber, 100),
      tcIssueDate: clean(body.tcIssueDate, 10) || undefined,
    };
    const from = statusOf(student);
    const check = validateStatusChange(from, input, { today: deps.today(), isHighestClass: isHighestClass(student) });
    if (!check.ok) return res.status(400).json({ success: false, error: check.errors[0], errors: check.errors });

    const pending = requests.items.find((r) => r.studentId === student.id && r.state === 'PENDING');
    if (pending) {
      return res.status(409).json({ success: false, code: 'REQUEST_PENDING', error: `A status change request for ${student.name} is already waiting for approval.` });
    }

    const decision = decideApproval(actor);
    const to = normalizeStatus(input.status) as AnyStudentStatus;
    if (!decision.applyNow) {
      const request = {
        id: newId('ssr'),
        kind: 'STATUS',
        studentId: student.id,
        studentName: student.name,
        admissionNumber: student.admissionNumber,
        className: student.className,
        section: student.section,
        fromStatus: from,
        toStatus: to,
        input,
        state: 'PENDING',
        requestedBy: actor.name,
        requestedById: actor.id,
        requestedByRole: actor.role,
        requestedAt: new Date().toISOString(),
      };
      await requests.upsert(request);
      deps.logAudit(actor.name, actor.role, 'STUDENT_STATUS_REQUEST', 'Student', student.id, `Requested ${STATUS_LABELS[from]} → ${STATUS_LABELS[to]} for ${student.name}: ${input.reason}`);
      return res.status(202).json({ success: true, applied: false, pendingApproval: true, request: requestView(request), message: 'Request sent for approval. The status changes once an authorised approver approves it.' });
    }
    try {
      const out = await applyStatusChange({
        student,
        input,
        actor,
        approver: { name: decision.approvedBy as string, role: actor.role },
        source: 'MANUAL',
      });
      res.json({ success: true, applied: true, student: deps.stripSecrets(student), history: out.record, fees: out.fees });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Could not save the status change. Please try again.' });
    }
  };
  app.post('/api/students/:id/status-change', deps.requireAuth, handleChange);
  // Older clients call PATCH /status. Same rules: a reason and an effective date are required.
  app.patch('/api/students/:id/status', deps.requireAuth, async (req: Request, res: Response) => {
    if (req.body && !req.body.effectiveDate) req.body.effectiveDate = deps.today();
    return handleChange(req, res);
  });

  // ---- Re-admit -----------------------------------------------------------------------------
  app.post('/api/students/:id/readmit', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'change');
    if (!actor) return;
    await deps.refreshStudents?.();
    await ready();
    const student = findStudent(req.params.id);
    if (!student) return res.status(404).json({ success: false, error: 'Student not found' });
    const body = req.body || {};
    const input = {
      reason: clean(body.reason),
      remarks: clean(body.remarks, 1000),
      effectiveDate: clean(body.effectiveDate, 10) || undefined,
      classId: clean(body.classId, 80),
      section: clean(body.section, 20),
      academicSession: clean(body.academicSession, 40),
      rollNumber: clean(body.rollNumber, 20),
    };
    const { errors } = validateReadmission(student, input);
    if (errors.length) return res.status(400).json({ success: false, error: errors[0], errors });
    const pending = requests.items.find((r) => r.studentId === student.id && r.state === 'PENDING');
    if (pending) return res.status(409).json({ success: false, code: 'REQUEST_PENDING', error: `A request for ${student.name} is already waiting for approval.` });

    const decision = decideApproval(actor);
    if (!decision.applyNow) {
      const request = {
        id: newId('ssr'),
        kind: 'READMIT',
        studentId: student.id,
        studentName: student.name,
        admissionNumber: student.admissionNumber,
        className: student.className,
        section: student.section,
        fromStatus: statusOf(student),
        toStatus: 'ACTIVE',
        input,
        state: 'PENDING',
        requestedBy: actor.name,
        requestedById: actor.id,
        requestedByRole: actor.role,
        requestedAt: new Date().toISOString(),
      };
      await requests.upsert(request);
      deps.logAudit(actor.name, actor.role, 'STUDENT_STATUS_REQUEST', 'Student', student.id, `Requested re-admission of ${student.name}: ${input.reason}`);
      return res.status(202).json({ success: true, applied: false, pendingApproval: true, request: requestView(request), message: 'Re-admission sent for approval.' });
    }
    try {
      const out = await applyReadmission(student, input, actor, { name: decision.approvedBy as string, role: actor.role });
      res.json({ success: true, applied: true, student: deps.stripSecrets(student), history: out.record, enrollment: out.enrollment });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Could not save the re-admission. Please try again.' });
    }
  });

  // ---- Approval requests --------------------------------------------------------------------
  app.get('/api/student-status/requests', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'view');
    if (!actor) return;
    await ready();
    const state = clean(req.query.state, 20).toUpperCase();
    let rows = requests.items.slice();
    if (state) rows = rows.filter((r) => r.state === state);
    // People who can only request see their own requests; approvers see all.
    if (!actor.canApprove) rows = rows.filter((r) => r.requestedById === actor.id);
    rows.sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt)));
    res.json({ success: true, requests: rows.map(requestView) });
  });

  app.post('/api/student-status/requests/:id/approve', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'approve');
    if (!actor) return;
    await deps.refreshStudents?.();
    await ready();
    const request = requests.items.find((r) => r.id === req.params.id);
    if (!request) return res.status(404).json({ success: false, error: 'Request not found' });
    const verdict = canDecideRequest(actor, { requestedById: request.requestedById, state: request.state });
    if (!verdict.ok) return res.status(409).json({ success: false, error: verdict.reason });
    const student = findStudent(request.studentId);
    if (!student) return res.status(404).json({ success: false, error: 'Student not found' });
    if (statusOf(student) !== request.fromStatus) {
      return res.status(409).json({ success: false, code: 'STALE_REQUEST', error: `The student is now ${STATUS_LABELS[statusOf(student)]}, not ${STATUS_LABELS[request.fromStatus as AnyStudentStatus]}. Reject this request and raise a new one if still needed.` });
    }
    try {
      let record: StatusHistoryRecord;
      if (request.kind === 'READMIT') {
        const { errors } = validateReadmission(student, request.input);
        if (errors.length) return res.status(400).json({ success: false, error: errors[0], errors });
        const requester = { id: request.requestedById, name: request.requestedBy, role: request.requestedByRole };
        record = (await applyReadmission(student, request.input, requester, { name: actor.name, role: actor.role }, request.id)).record;
      } else {
        const check = validateStatusChange(statusOf(student), request.input, { today: deps.today(), isHighestClass: isHighestClass(student) });
        if (!check.ok) return res.status(400).json({ success: false, error: check.errors[0], errors: check.errors });
        const requester = { id: request.requestedById, name: request.requestedBy, role: request.requestedByRole };
        record = (
          await applyStatusChange({ student, input: request.input, actor: requester, approver: { name: actor.name, role: actor.role }, source: 'REQUEST_APPROVAL', requestId: request.id })
        ).record;
      }
      await requests.upsert({
        ...request,
        state: 'APPROVED',
        decidedBy: actor.name,
        decidedById: actor.id,
        decidedByRole: actor.role,
        decidedAt: new Date().toISOString(),
        decisionRemarks: clean(req.body?.remarks, 500),
      });
      deps.logAudit(actor.name, actor.role, 'STUDENT_STATUS_APPROVED', 'Student', student.id, `Approved ${STATUS_LABELS[request.fromStatus as AnyStudentStatus]} → ${STATUS_LABELS[request.toStatus as AnyStudentStatus]} for ${student.name}, requested by ${request.requestedBy}`);
      res.json({ success: true, applied: true, student: deps.stripSecrets(student), history: record });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Could not apply the request.' });
    }
  });

  app.post('/api/student-status/requests/:id/reject', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'approve');
    if (!actor) return;
    await ready();
    const request = requests.items.find((r) => r.id === req.params.id);
    if (!request) return res.status(404).json({ success: false, error: 'Request not found' });
    const verdict = canDecideRequest(actor, { requestedById: request.requestedById, state: request.state });
    if (!verdict.ok) return res.status(409).json({ success: false, error: verdict.reason });
    const remarks = clean(req.body?.remarks, 500);
    if (!remarks) return res.status(400).json({ success: false, error: 'Please give a reason for rejecting the request.' });
    await requests.upsert({ ...request, state: 'REJECTED', decidedBy: actor.name, decidedById: actor.id, decidedByRole: actor.role, decidedAt: new Date().toISOString(), decisionRemarks: remarks });
    deps.logAudit(actor.name, actor.role, 'STUDENT_STATUS_REJECTED', 'Student', request.studentId, `Rejected ${STATUS_LABELS[request.fromStatus as AnyStudentStatus]} → ${STATUS_LABELS[request.toStatus as AnyStudentStatus]} for ${request.studentName}: ${remarks}`);
    res.json({ success: true });
  });

  app.post('/api/student-status/requests/:id/cancel', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'change');
    if (!actor) return;
    await ready();
    const request = requests.items.find((r) => r.id === req.params.id);
    if (!request) return res.status(404).json({ success: false, error: 'Request not found' });
    if (request.state !== 'PENDING') return res.status(409).json({ success: false, error: `This request is already ${String(request.state).toLowerCase()}.` });
    if (request.requestedById !== actor.id && !actor.canApprove) return res.status(403).json({ success: false, error: 'Only the person who raised the request can cancel it.' });
    await requests.upsert({ ...request, state: 'CANCELLED', decidedBy: actor.name, decidedById: actor.id, decidedAt: new Date().toISOString() });
    deps.logAudit(actor.name, actor.role, 'STUDENT_STATUS_CANCELLED', 'Student', request.studentId, `Cancelled the status request for ${request.studentName}`);
    res.json({ success: true });
  });

  // ---- Suspension expiry (also runs on a timer) ---------------------------------------------
  app.post('/api/student-status/process-expiry', deps.requireAuth, async (req: Request, res: Response) => {
    const actor = needActor(req, res, 'approve');
    if (!actor) return;
    await deps.refreshStudents?.();
    const out = await processSuspensionExpiry();
    res.json({ success: true, ...out });
  });

  return {
    syncEnrollment,
    backfillEnrollments,
    processSuspensionExpiry,
    /** Used by tests and other modules. */
    applyStatusChange,
    isTransitionAllowed,
  };
}
