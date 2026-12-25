/**
 * Stage 1 of a two-stage examination: who is charged the exam fee, and the bills themselves.
 * Pure functions; server.ts supplies the students, the bills and the saving.
 */
import { isTwoStage, scheduleGaps } from '../../src/utils/examStage';

export interface AnnouncementInput {
  name: string;
  examType: string;
  academicSession: string;
  classIds: string[];
  section: string;
  examFee: number;
  instructions: string;
}

export function parseAnnouncement(body: any): { value?: AnnouncementInput; error?: string } {
  const name = String(body?.name || '').trim();
  const examType = String(body?.examType || '').trim();
  const academicSession = String(body?.academicSession || '').trim();
  const classIds: string[] = Array.isArray(body?.classIds) ? Array.from(new Set<string>(body.classIds.map(String).filter(Boolean))) : [];
  const rawFee = body?.examFee;
  const examFee = Number(rawFee);
  if (!name) return { error: 'Enter the examination name.' };
  if (!examType) return { error: 'Choose the examination type.' };
  if (!academicSession) return { error: 'Choose the academic session.' };
  if (!classIds.length) return { error: 'Select at least one class.' };
  if (rawFee === '' || rawFee === null || rawFee === undefined || !Number.isFinite(examFee) || examFee < 0 || examFee > 100000 || Math.abs(Math.round(examFee * 100) - examFee * 100) > 1e-6) {
    return { error: 'Enter the exam fee as an amount from 0 to 1,00,000 (0 = no fee).' };
  }
  return { value: { name, examType, academicSession, classIds, section: String(body?.section || 'ALL'), examFee, instructions: String(body?.instructions || '') } };
}

export interface PlanRow {
  studentId: string;
  name: string;
  admissionNumber: string;
  className: string;
  section: string;
  amount: number;
  reason?: string;
}

export interface AnnouncementPlan {
  examFee: number;
  eligible: PlanRow[];
  exempt: PlanRow[];
  existing: PlanRow[];
  totalAmount: number;
}

export interface PlanContext {
  students: any[];
  classes: { id: string; name: string }[];
  ledgers: any[];
  canBill: (student: any) => boolean;
  isExempt: (student: any) => boolean;
  /** An earlier yearly exam fee of this session. Only consulted for an Annual / Final examination. */
  sessionExamBill: (student: any) => any | undefined;
  isAnnual: boolean;
}

export function planAnnouncement(exam: any, ctx: PlanContext): AnnouncementPlan {
  const classIds: string[] = exam.classIds || [];
  const examClasses = ctx.classes.filter((c) => classIds.includes(c.id) || classIds.includes(c.name));
  const section = exam.section && exam.section !== 'ALL' ? String(exam.section).trim().toUpperCase() : '';
  const own = new Map<string, any>();
  for (const l of ctx.ledgers) if (l.examId === exam.id) own.set(l.studentId, l);

  const plan: AnnouncementPlan = { examFee: Number(exam.examFee || 0), eligible: [], exempt: [], existing: [], totalAmount: 0 };
  for (const s of ctx.students) {
    const inClass = classIds.includes(s.classId) || examClasses.some((c) => c.id === s.classId || c.name === s.className);
    if (!inClass || (section && String(s.section || '').trim().toUpperCase() !== section) || !ctx.canBill(s)) continue;
    const row = { studentId: s.id, name: s.name, admissionNumber: s.admissionNumber || '', className: s.className || '', section: s.section || '' };
    const bill = own.get(s.id) || (ctx.isAnnual ? ctx.sessionExamBill(s) : undefined);
    if (bill) {
      plan.existing.push({ ...row, amount: Number(bill.total ?? bill.amount ?? 0), reason: bill.invoiceNumber || 'Already billed' });
    } else if (ctx.isExempt(s)) {
      plan.exempt.push({ ...row, amount: 0, reason: 'Exam fee switched off in fee profile' });
    } else {
      plan.eligible.push({ ...row, amount: plan.examFee });
    }
  }
  plan.totalAmount = Math.round(plan.eligible.reduce((t, r) => t + r.amount, 0) * 100) / 100;
  return plan;
}

/** The id depends only on exam + student, so a repeat or retry can never create a second bill. */
export function examBillId(examId: string, studentId: string): string {
  return `fl-exam-${examId}-${studentId}`;
}

export function buildExamBill(exam: any, row: PlanRow, opts: { dueDate: string; isAnnual: boolean; now: string }): any {
  const title = exam.title || exam.name;
  return {
    id: examBillId(exam.id, row.studentId),
    invoiceNumber: `INV-EXM-${String(exam.id).replace(/^ex-/, '')}-${row.admissionNumber || row.studentId}`,
    studentId: row.studentId,
    admissionNumber: row.admissionNumber,
    studentName: row.name,
    className: row.className,
    section: row.section,
    academicSession: exam.academicSession,
    feeMonth: `Exam - ${title}`,
    monthYear: `Exam - ${title}`,
    billingPeriod: 'EXAM',
    feeType: 'Exam Fee',
    breakdown: [{ head: `Exam Fee - ${title}`, amount: row.amount, isOneTime: true }],
    amount: row.amount,
    discount: 0,
    fine: 0,
    total: row.amount,
    totalAmount: row.amount,
    paidAmount: 0,
    pendingAmount: row.amount,
    status: 'PENDING',
    dueDate: opts.dueDate,
    billKind: 'EXTRA',
    examId: exam.id,
    examAnnouncement: true,
    // Marks the yearly fee as charged, so the older Annual Examination billing does not add it again.
    ...(opts.isAnnual ? { examFeeSession: exam.academicSession } : {}),
    createdAt: opts.now,
    updatedAt: opts.now,
  };
}

/** Fields only the announcement routes may set. */
export function stripServerExamFields(body: any): any {
  const { workflow, announcedAt, examFee, ...rest } = body || {};
  return rest;
}

/** Rules for the general edit / publish routes on a two-stage exam. Returns the reason to refuse, or null. */
export function checkTwoStageChange(current: any, incoming: any, classes: { id: string; name: string; sections?: string[] }[]): string | null {
  if (!isTwoStage(current)) return null;
  const changed = (key: string) => incoming[key] !== undefined && incoming[key] !== current[key];
  if (!current.announcedAt) {
    if ((changed('status') && incoming.status !== 'DRAFT') || incoming.admitCardStatus === 'PUBLISHED') {
      return 'Publish the announcement first: review the fee preview and confirm.';
    }
    if (['examFee', 'classIds', 'section', 'examType', 'academicSession'].some((k) => incoming[k] !== undefined && JSON.stringify(incoming[k]) !== JSON.stringify(current[k]))) {
      return 'Edit a draft from the announcement form.';
    }
    return null;
  }
  const sameClasses = !incoming.classIds || [...incoming.classIds].sort().join() === [...(current.classIds || [])].sort().join();
  if (!sameClasses || ['section', 'examType', 'academicSession', 'examFee'].some(changed)) {
    return 'The classes, section, type, session and fee are locked after the announcement because fees are already assigned.';
  }
  if (incoming.status === 'DRAFT') return 'An announced examination cannot go back to draft.';
  const next = { ...current, ...incoming };
  if (next.admitCardStatus === 'PUBLISHED') {
    const gaps = scheduleGaps(next, classes);
    if (gaps.length) return `Complete the schedule before releasing admit cards. ${gaps.slice(0, 4).join(' ')}`;
  }
  return null;
}
