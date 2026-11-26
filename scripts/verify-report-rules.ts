/**
 * Offline checks for the report formulas (server/services/reportRules.ts).
 * Usage: npx tsx scripts/verify-report-rules.ts
 */
import * as R from '../server/services/reportRules.ts';
import { buildDues, buildFeeScope, ledgerFigures, ledgerInScope, scopedOutstanding } from '../src/utils/feeOutstanding.ts';
import { ledgerDue, ledgerStatus } from '../src/components/fees/feeFormat.ts';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

const sessions = [{ name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31' }];
check('Saved session dates are used', JSON.stringify(R.sessionRange('2026-2027', sessions)) === JSON.stringify({ start: '2026-04-01', end: '2027-03-31' }));
check('"2026-27" matches the saved "2026-2027"', R.sessionRange('2026-27', sessions).start === '2026-04-01');
check('Unknown session falls back to 1 Apr – 31 Mar', JSON.stringify(R.sessionRange('2030-2031', [])) === JSON.stringify({ start: '2030-04-01', end: '2031-03-31' }));
check('Date filter narrows the period', JSON.stringify(R.reportPeriod({ start: '2026-04-01', end: '2027-03-31' }, '2026-10-01', '2026-10-31')) === JSON.stringify({ from: '2026-10-01', to: '2026-10-31' }));
check('Date filter outside the session is clamped', R.reportPeriod({ start: '2026-04-01', end: '2027-03-31' }, '2025-01-01', '2028-01-01').from === '2026-04-01');

check('Inactive class excluded', !R.isActiveClass({ status: 'INACTIVE' }) && R.isActiveClass({}) && !R.isActiveClass({ status: 'ACTIVE', isActive: false }));
check('Inactive section excluded', JSON.stringify(R.activeSectionsOf({ detailedSections: [{ name: 'A', status: 'ACTIVE' }, { name: 'B', status: 'INACTIVE' }] })) === '["A"]');

const f = R.ledgerFigures({ totalAmount: 1000, paidAmount: 400, pendingAmount: 600 });
check('Ledger: billed = paid + pending', f.billed === 1000 && f.paid === 400 && f.pending === 600);
check('Waived bill counts as zero', R.ledgerFigures({ status: 'WAIVED', totalAmount: 900, pendingAmount: 900 }).billed === 0);
check('Pending derived when missing', R.ledgerFigures({ total: 500, paidAmount: 200 }).pending === 300);
const over = R.ledgerFigures({ totalAmount: 850, paidAmount: 900, pendingAmount: 0 });
check('Paid over bill shows as excess', over.excess === 50 && over.billed + over.excess === over.paid + over.pending);
check('Normal bill has no excess', f.excess === 0);

// Dashboard "Outstanding Fees" and Reports fee section share this one rule.
const sess = (x?: string) => !x || R.sameSession(x, '2026-2027');
const led = [
  { studentId: 'a', academicSession: '2026-2027', totalAmount: 1000, paidAmount: 400, pendingAmount: 600 },
  { studentId: 'a', academicSession: '2026-27', totalAmount: 500, paidAmount: 0, pendingAmount: 500 },
  { studentId: 'b', status: 'WAIVED', academicSession: '2026-2027', totalAmount: 900, pendingAmount: 900 },
  { studentId: 'c', academicSession: '2025-2026', totalAmount: 700, pendingAmount: 700 },
  { studentId: 'x', academicSession: '2026-2027', totalAmount: 800, pendingAmount: 800 },
];
const o = R.outstandingFees(led, new Set(['a', 'b', 'c']), sess);
check('Outstanding: counts current-session bills of active students only', o.totalPending === 1100 && o.studentsWithDues === 1, `total=${o.totalPending}`);
check('Outstanding: waived, old-session and inactive-student bills ignored', !o.perStudent.has('b') && !o.perStudent.has('c') && !o.perStudent.has('x'));

// ---- Outstanding fees: Dashboard, Reports and every Fees & Accounts tab must show the same figure ----
{
  const session = '2026-2027';
  const students: any[] = [
    { id: 'a', status: 'ACTIVE', academicSession: '2026-27' },
    { id: 'b', status: 'ACTIVE' },                                   // no session = current
    { id: 'w', status: 'WITHDRAWN', academicSession: '2026-2027' }, // inactive
    { id: 'o', status: 'ACTIVE', academicSession: '2025-2026' },    // other session
    { id: 'z', status: 'ACTIVE', academicSession: '2026-2027' },    // fully paid
  ];
  const ledgers: any[] = [
    { id: '1', studentId: 'a', academicSession: '2026-2027', totalAmount: 1000, paidAmount: 400, pendingAmount: 600, status: 'PARTIAL', dueDate: '2026-01-01' },
    { id: '2', studentId: 'a', academicSession: '2026-27', total: 500, paidAmount: 0, status: 'PENDING', dueDate: '2099-01-01' },        // no pendingAmount: billed - paid
    { id: '3', studentId: 'a', academicSession: '2026-2027', total: 900, paidAmount: 0, pendingAmount: 900, status: 'WAIVED' },        // waived: not counted
    { id: '4', studentId: 'b', total: 300, paidAmount: 0, pendingAmount: 300, status: 'PENDING' },                                     // undated bill counts
    { id: '5', studentId: 'b', academicSession: '2026-2027', total: 700, paidAmount: 0, pendingAmount: 700, status: 'CANCELLED' },    // cancelled: not counted
    { id: '6', studentId: 'b', academicSession: '2026-2027', total: 200, paidAmount: 0, pendingAmount: 200, status: 'VOID' },         // void: not counted
    { id: '7', studentId: 'w', academicSession: '2026-2027', total: 800, paidAmount: 0, pendingAmount: 800, status: 'PENDING' },       // inactive student
    { id: '8', studentId: 'o', academicSession: '2025-2026', total: 400, paidAmount: 0, pendingAmount: 400, status: 'PENDING' },       // other-session student
    { id: '9', studentId: 'a', academicSession: '2025-2026', total: 250, paidAmount: 0, pendingAmount: 250, status: 'PENDING' },       // old-session bill of an active student
    { id: '10', studentId: 'z', academicSession: '2026-2027', total: 100, paidAmount: 100, pendingAmount: 0, status: 'PAID' },
  ];
  const scope = buildFeeScope(students, session);
  // What the Dashboard computes (server.ts): reportRules.outstandingFees with the same active set and session test.
  const activeIds = new Set(students.filter((s) => s.status === 'ACTIVE' && (!s.academicSession || R.sameSession(s.academicSession, session))).map((s) => s.id));
  const dash = R.outstandingFees(ledgers, activeIds, (x) => !x || R.sameSession(x, session));
  const expected = 600 + 500 + 300; // bills 1, 2, 4

  check('Outstanding: Dashboard rule gives the expected figure', Math.round(dash.totalPending) === expected, `got ${dash.totalPending}`);
  const sc = scopedOutstanding(ledgers, scope);
  check('Outstanding: Fees → Students card = Dashboard (total and students with dues)', sc.total === expected && sc.studentsWithDues === dash.studentsWithDues, `card=${sc.total}/${sc.studentsWithDues} dash=${Math.round(dash.totalPending)}/${dash.studentsWithDues}`);
  const dues = buildDues(ledgers, scope, '2026-06-01');
  check('Outstanding: Fees → Dues total = Dashboard', dues.total === expected && dues.rows.length === dash.studentsWithDues, `dues=${dues.total}`);
  check('Outstanding: Dues rows add up to the total', dues.rows.reduce((t, r) => t + r.due, 0) === dues.total);
  check('Outstanding: Dues never silently hides bills (outside is reported)', dues.outside.due === 800 + 400 + 250 && dues.outside.bills === 3, JSON.stringify(dues.outside));
  const all = buildDues(ledgers, scope, '2026-06-01', true);
  check('Outstanding: "Show them" adds exactly the bills outside the rule', all.total === expected + dues.outside.due, `all=${all.total}`);
  const invoiceTabPending = ledgers.filter((l) => ledgerInScope(l, scope)).reduce((t, l) => t + ledgerDue(l), 0);
  check('Outstanding: Fees → Invoices summary (default) = Dashboard', Math.round(invoiceTabPending) === expected, `invoices=${invoiceTabPending}`);
  const profileA = ledgers.filter((l) => l.studentId === 'a' && l.academicSession !== '2025-2026').reduce((t, l) => t + ledgerFigures(l).pending, 0);
  check("Outstanding: a student's own total follows the same per-bill rule", profileA === 1100, `profile=${profileA}`);
  check('Outstanding: waived / cancelled / void bills show no due', ['WAIVED', 'CANCELLED', 'VOID'].every((st) => ledgerDue({ total: 100, paidAmount: 0, pendingAmount: 100, status: st } as any) === 0));
  check('Outstanding: cancelled bill is labelled Cancelled, not Paid', ledgerStatus({ total: 100, paidAmount: 0, pendingAmount: 100, status: 'CANCELLED' } as any).label === 'Cancelled');
  check('Outstanding: totalAmount is honoured when total is missing', ledgerDue({ totalAmount: 800, paidAmount: 300, status: 'PARTIAL' } as any) === 500);
  check('Outstanding: before the student list loads nothing is hidden', buildDues(ledgers, buildFeeScope([], session), '2026-06-01').total === dues.total + dues.outside.due);
}

check('No attendance marked → null, not 100%', R.attendancePct(0, 0) === null && R.attendanceBand(null) === 'No records');
check('Attendance bands', R.attendanceBand(80) === 'Good' && R.attendanceBand(70) === 'Warning' && R.attendanceBand(55) === 'Critical' && R.attendanceBand(40) === 'Severe');
check('Age uses the real date (birthday not yet reached)', R.ageOn('2016-12-27', '2026-10-22') === 9 && R.ageOn('2016-01-02', '2026-10-22') === 10);
check('Invalid DOB → null', R.ageOn('not-a-date', '2026-10-22') === null);
check('Percent rounding', R.pct(1, 3) === 33.3 && R.pct(5, 0) === 0);

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll report rule checks passed.');
process.exit(failures ? 1 : 0);
