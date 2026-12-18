/**
 * Pure rules for turning an APPROVED leave into attendance rows (students and staff).
 * No database, no Express: scripts/verify-leave-attendance.ts tests every rule with plain arrays.
 *
 * Rules
 *  - One attendance row per person per day. A day that already has a row is updated in place (same id),
 *    a day without one gets a new row. Two rows are never produced for the same day.
 *  - A day already marked Present / Late / Half day / Excused / Holiday / Week off, or already on leave, is
 *    left exactly as it is (the teacher's / admin's mark is history and wins).
 *  - A day marked Absent is changed to LEAVE (that is what an approved leave means). The status and remarks it
 *    had are kept on the row (previousStatus / previousRemarks) together with the leave id, so the change can
 *    be undone and nothing is lost.
 *  - Running it again for the same leave changes nothing (idempotent).
 */

/** Student days that are never changed by an approved leave. */
export const STUDENT_KEEP_STATUSES = new Set(['PRESENT', 'LATE', 'HALF_DAY', 'EXCUSED', 'HOLIDAY', 'LEAVE']);
/** Staff days that are never changed by an approved leave. */
export const STAFF_KEEP_STATUSES = new Set(['PRESENT', 'LATE', 'HALF_DAY', 'HOLIDAY', 'WEEK_OFF', 'LEAVE', 'ON_LEAVE']);

export interface LeaveAttendancePlan<T> {
  /** Rows to write (upsert): new rows and converted rows only. */
  records: T[];
  created: number;
  converted: number;
  /** Days left untouched because they already carry a mark that must be kept. */
  skipped: Array<{ date: string; status: string }>;
}

const day = (v: unknown) => String(v ?? '').slice(0, 10);

function emptyPlan<T>(): LeaveAttendancePlan<T> {
  return { records: [], created: 0, converted: 0, skipped: [] };
}

export interface StudentLeavePlanInput {
  leave: { id: string; leaveType?: string };
  /** The student's CURRENT record (class, section, roll number), not the snapshot taken when the leave was applied. */
  student: { id: string; name?: string; classId?: string; className?: string; section?: string; rollNumber?: string; admissionNumber?: string };
  /** Working dates covered by the leave (YYYY-MM-DD, already without Sundays / holidays). */
  dates: string[];
  /** The attendance rows already stored (any student; only this student's are looked at). */
  existing: any[];
  academicSession: string;
  decidedBy: string;
  nowIso: string;
  newId: () => string;
}

export function planStudentLeaveAttendance(input: StudentLeavePlanInput): LeaveAttendancePlan<any> {
  const { leave, student, dates, existing, academicSession, decidedBy, nowIso, newId } = input;
  const plan = emptyPlan<any>();
  const wanted = new Set(dates);
  const byDate = new Map<string, any>();
  for (const r of existing) {
    if (!r || r.studentId !== student.id) continue;
    const d = day(r.date);
    if (wanted.has(d) && !byDate.has(d)) byDate.set(d, r);
  }
  const remarks = `Approved leave (${leave.leaveType || 'CASUAL'})`;
  for (const date of Array.from(new Set(dates)).sort()) {
    const cur = byDate.get(date);
    if (cur && STUDENT_KEEP_STATUSES.has(String(cur.status))) {
      plan.skipped.push({ date, status: String(cur.status) });
      continue;
    }
    if (cur) {
      plan.records.push({
        ...cur,
        status: 'LEAVE',
        remarks,
        rollNumber: cur.rollNumber || student.rollNumber || '',
        markedBy: decidedBy,
        markedAt: nowIso,
        leaveId: leave.id,
        previousStatus: String(cur.status),
        previousRemarks: cur.remarks || '',
      });
      plan.converted++;
    } else {
      plan.records.push({
        id: newId(),
        date,
        classId: student.classId || '',
        section: String(student.section || 'A').trim().toUpperCase(),
        studentId: student.id,
        studentName: student.name || '',
        rollNumber: student.rollNumber || '',
        status: 'LEAVE',
        remarks,
        markedBy: decidedBy,
        markedAt: nowIso,
        academicSession,
        leaveId: leave.id,
      });
      plan.created++;
    }
  }
  return plan;
}

export interface StaffLeavePlanInput {
  leave: { id: string; staffId: string; employeeId: string; staffName: string; leaveType?: string; reason?: string };
  department?: string;
  dates: string[];
  existing: any[];
  academicSession: string;
  decidedBy: string;
  nowIso: string;
  newId: () => string;
}

const sameStaff = (r: any, leave: { staffId: string; employeeId: string }) =>
  !!r && ((!!leave.staffId && r.staffId === leave.staffId) || (!!leave.employeeId && r.employeeId === leave.employeeId));

export function planStaffLeaveAttendance(input: StaffLeavePlanInput): LeaveAttendancePlan<any> {
  const { leave, dates, existing, academicSession, decidedBy, nowIso, newId } = input;
  const plan = emptyPlan<any>();
  const wanted = new Set(dates);
  const byDate = new Map<string, any>();
  for (const r of existing) {
    if (!sameStaff(r, leave)) continue;
    const d = day(r.date);
    if (wanted.has(d) && !byDate.has(d)) byDate.set(d, r);
  }
  const remarks = `Approved Leave: ${leave.leaveType || 'CASUAL'}${leave.reason ? ` (${leave.reason})` : ''}`;
  for (const date of Array.from(new Set(dates)).sort()) {
    const cur = byDate.get(date);
    if (cur && STAFF_KEEP_STATUSES.has(String(cur.status))) {
      plan.skipped.push({ date, status: String(cur.status) });
      continue;
    }
    if (cur) {
      plan.records.push({
        ...cur,
        status: 'LEAVE',
        remarks,
        markedBy: decidedBy,
        leaveId: leave.id,
        previousStatus: String(cur.status),
        previousRemarks: cur.remarks || '',
      });
      plan.converted++;
    } else {
      plan.records.push({
        id: newId(),
        date,
        staffId: leave.staffId,
        staffName: leave.staffName,
        employeeId: leave.employeeId,
        department: input.department || 'ACADEMICS',
        status: 'LEAVE',
        remarks,
        markedBy: decidedBy,
        academicSession,
        leaveId: leave.id,
      });
      plan.created++;
    }
  }
  return plan;
}

export interface StaffLeaveReversalPlan {
  /** Rows that had a mark before the leave: put that mark back. */
  restore: any[];
  /** Ids of rows the leave itself created: removed (nothing else is touched). */
  remove: string[];
}

/**
 * An approved staff leave is rejected / reopened later: undo ONLY the rows this leave wrote
 * (the ones tagged with its id and still LEAVE). Rows marked by anyone since are left alone.
 */
export function planStaffLeaveReversal(leaveId: string, existing: any[]): StaffLeaveReversalPlan {
  const plan: StaffLeaveReversalPlan = { restore: [], remove: [] };
  for (const r of existing) {
    if (!r || r.leaveId !== leaveId || String(r.status) !== 'LEAVE') continue;
    if (r.previousStatus) {
      const { leaveId: _l, previousStatus, previousRemarks, ...rest } = r;
      plan.restore.push({ ...rest, status: previousStatus, remarks: previousRemarks || '' });
    } else {
      plan.remove.push(r.id);
    }
  }
  return plan;
}
