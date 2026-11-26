/**
 * ONE rule for "outstanding fees", shared by the server (Dashboard card, Reports) and the website
 * (Fees & Accounts: Students, Invoices and Dues tabs). No browser imports, so the server can use it too.
 * Checked by scripts/verify-report-rules.ts.
 *
 * What counts as outstanding:
 *  - the pending part of a bill: waived / cancelled / void bills are zero (see ledgerFigures);
 *  - only bills of ACTIVE students of the current session (inCurrentSession);
 *  - only bills of the current session (bills without a session count).
 */
import { inCurrentSession, sameSession } from './academicSession';

/** Ledger money: billed (after discount), paid, pending and excess. Waived / cancelled bills count as zero. */
export function ledgerFigures(l: any): { billed: number; paid: number; pending: number; excess: number } {
  const st = String(l?.status || '').toUpperCase();
  if (st === 'WAIVED' || st === 'CANCELLED' || st === 'VOID') return { billed: 0, paid: 0, pending: 0, excess: 0 };
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const billed = n(l?.totalAmount ?? l?.total ?? l?.amount);
  const paid = Math.max(0, n(l?.paidAmount));
  const pending = l?.pendingAmount !== undefined && l?.pendingAmount !== null ? Math.max(0, n(l.pendingAmount)) : Math.max(0, billed - paid);
  // Anything received or still due beyond the bill amount, so billed + excess = paid + pending.
  const excess = Math.max(0, paid + pending - billed);
  return { billed, paid, pending, excess };
}

/** Sum of the pending part of bills of the given students, for bills of the given session(s). */
export function outstandingFees(
  ledgers: any[],
  studentIds: Set<string>,
  inSession: (session?: string) => boolean,
): { totalPending: number; studentsWithDues: number; perStudent: Map<string, number> } {
  const perStudent = new Map<string, number>();
  for (const l of ledgers) {
    if (!studentIds.has(l?.studentId) || !inSession(l?.academicSession)) continue;
    const pending = ledgerFigures(l).pending;
    if (pending > 0) perStudent.set(l.studentId, (perStudent.get(l.studentId) || 0) + pending);
  }
  let totalPending = 0;
  perStudent.forEach((v) => { totalPending += v; });
  return { totalPending, studentsWithDues: perStudent.size, perStudent };
}

/** Which students and which session the school-wide totals cover. */
export interface FeeScope {
  currentSession: string;
  activeStudentIds: Set<string>;
  /** False until the student list has loaded; the scope is not applied before that (nothing would match). */
  ready: boolean;
}

export function buildFeeScope(
  students: Array<{ id: string; status?: string; academicSession?: string | null }>,
  currentSession: string,
): FeeScope {
  const activeStudentIds = new Set<string>();
  for (const s of students) {
    if (s && s.status === 'ACTIVE' && inCurrentSession(s, currentSession)) activeStudentIds.add(s.id);
  }
  return { currentSession, activeStudentIds, ready: students.length > 0 };
}

export const ledgerInCurrentSession = (session: string | undefined, currentSession: string): boolean =>
  !session || sameSession(session, currentSession);

/** Is this bill part of the school-wide outstanding figure? (Same test as the Dashboard and Reports.) */
export function ledgerInScope(l: any, scope: FeeScope): boolean {
  if (!scope.ready) return true;
  return scope.activeStudentIds.has(l?.studentId) && ledgerInCurrentSession(l?.academicSession, scope.currentSession);
}

/** Outstanding of the whole school under the shared rule (rounded to whole rupees like the Dashboard and Reports). */
export function scopedOutstanding(ledgers: any[], scope: FeeScope): { total: number; studentsWithDues: number; perStudent: Map<string, number> } {
  const ids = scope.ready ? scope.activeStudentIds : new Set<string>(ledgers.map((l) => l?.studentId).filter(Boolean));
  const out = outstandingFees(ledgers, ids, (s) => ledgerInCurrentSession(s, scope.currentSession));
  return { total: Math.round(out.totalPending), studentsWithDues: out.studentsWithDues, perStudent: out.perStudent };
}

export interface DueRow { studentId: string; due: number; overdue: number; bills: number }

/**
 * Dues list (Fees → Dues). With includeOthers = false the total equals the Dashboard / Reports figure exactly;
 * bills outside the rule (inactive students, other sessions) are reported in `outside` so nothing is hidden silently.
 */
export function buildDues(
  ledgers: any[],
  scope: FeeScope,
  today: string,
  includeOthers = false,
): { rows: DueRow[]; total: number; outside: { due: number; students: number; bills: number } } {
  const map = new Map<string, DueRow>();
  const outsideStudents = new Set<string>();
  let outsideDue = 0;
  let outsideBills = 0;
  for (const l of ledgers) {
    const due = ledgerFigures(l).pending;
    if (due <= 0 || !l?.studentId) continue;
    if (!ledgerInScope(l, scope)) {
      outsideDue += due;
      outsideBills += 1;
      outsideStudents.add(l.studentId);
      if (!includeOthers) continue;
    }
    const row = map.get(l.studentId) || { studentId: l.studentId, due: 0, overdue: 0, bills: 0 };
    row.due += due;
    row.bills += 1;
    if (l.dueDate && String(l.dueDate).substring(0, 10) < today) row.overdue += due;
    map.set(l.studentId, row);
  }
  const rows = Array.from(map.values()).sort((a, b) => b.due - a.due);
  let total = 0;
  rows.forEach((r) => { total += r.due; });
  return { rows, total: Math.round(total), outside: { due: Math.round(outsideDue), students: outsideStudents.size, bills: outsideBills } };
}
