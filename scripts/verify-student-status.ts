/**
 * Student status management checks (no database or running server needed).
 *
 * Part 1 tests the shared rules (src/utils/studentStatus.ts).
 * Part 2 mounts the real routes (server/routes/studentStatusRoutes.ts) on a small Express app with
 * in-memory data and calls them over HTTP: validation, approval, history, enrollments, re-admission,
 * suspension expiry, RBAC and "nothing is ever deleted".
 *
 * Run: npm run verify:student-status
 */
import express from 'express';
import type { AddressInfo } from 'node:net';
import {
  ALLOWED_TRANSITIONS,
  LIFECYCLE_STATUSES,
  canStudentDo,
  countByStatus,
  isTransitionAllowed,
  releasesHostelAndTransport,
  shouldAutoReactivate,
  suspensionDue,
  validateStatusChange,
} from '../src/utils/studentStatus.ts';
import { buildStatusActor, registerStudentStatusRoutes } from '../server/routes/studentStatusRoutes.ts';
import { DEFAULT_ROLE_PERMISSIONS } from '../src/utils/rbac.ts';

let failures = 0;
const check = (name: string, ok: boolean, info = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !info ? '' : `  (${info})`}`);
};

const TODAY = '2026-12-05';
const YESTERDAY = '2026-12-04';

// ------------------------------------------------------------------------------------------------
// Part 1: rules
// ------------------------------------------------------------------------------------------------
check('six lifecycle statuses', LIFECYCLE_STATUSES.join() === 'ACTIVE,SUSPENDED,WITHDRAWN,INACTIVE,GRADUATED,TRANSFERRED');
check('ACTIVE can do everything', (['attendance', 'feeGeneration', 'academics', 'promotion', 'newAllocation', 'operationalLists', 'classStrength'] as const).every((o) => canStudentDo('ACTIVE', o)));
check('SUSPENDED: no attendance, still billed, not in class strength', !canStudentDo('SUSPENDED', 'attendance') && canStudentDo('SUSPENDED', 'feeGeneration') && !canStudentDo('SUSPENDED', 'classStrength'));
for (const st of ['WITHDRAWN', 'INACTIVE', 'GRADUATED', 'TRANSFERRED'] as const) {
  check(`${st}: no attendance, no fee generation, not in operational lists`, !canStudentDo(st, 'attendance') && !canStudentDo(st, 'feeGeneration') && !canStudentDo(st, 'operationalLists'));
}
check('a record with no status behaves as ACTIVE', canStudentDo({}, 'attendance') && canStudentDo({ status: 'bogus' }, 'feeGeneration'));
check('closed enrollments cannot be changed directly (only re-admission)', ['WITHDRAWN', 'GRADUATED', 'TRANSFERRED'].every((s) => ALLOWED_TRANSITIONS[s as 'WITHDRAWN'].length === 0));
check('ACTIVE → SUSPENDED allowed, SUSPENDED → ACTIVE allowed, INACTIVE → GRADUATED not', isTransitionAllowed('ACTIVE', 'SUSPENDED') && isTransitionAllowed('SUSPENDED', 'ACTIVE') && !isTransitionAllowed('INACTIVE', 'GRADUATED'));
check('suspended students keep the hostel bed; others who left release it', !releasesHostelAndTransport('SUSPENDED') && ['WITHDRAWN', 'TRANSFERRED', 'INACTIVE', 'GRADUATED'].every((x) => releasesHostelAndTransport(x as any)));

const base = { status: 'WITHDRAWN', reason: 'Family moved', effectiveDate: TODAY };
check('reason is required', !validateStatusChange('ACTIVE', { ...base, reason: ' ' }, { today: TODAY }).ok);
check('effective date is required and cannot be in the future', !validateStatusChange('ACTIVE', { ...base, effectiveDate: '' }, { today: TODAY }).ok && !validateStatusChange('ACTIVE', { ...base, effectiveDate: '2026-12-06' }, { today: TODAY }).ok);
check('a valid withdrawal passes', validateStatusChange('ACTIVE', base, { today: TODAY }).ok);
check('suspension needs end date and approving authority', !validateStatusChange('ACTIVE', { ...base, status: 'SUSPENDED' }, { today: TODAY }).ok);
check('suspension end date cannot be before the start', !validateStatusChange('ACTIVE', { ...base, status: 'SUSPENDED', suspensionEndDate: '2026-12-01', approvingAuthority: 'Principal' }, { today: TODAY }).ok);
check('a complete suspension passes', validateStatusChange('ACTIVE', { ...base, status: 'SUSPENDED', suspensionEndDate: '2026-12-20', approvingAuthority: 'Principal' }, { today: TODAY }).ok);
check('transfer needs the destination school', !validateStatusChange('ACTIVE', { ...base, status: 'TRANSFERRED' }, { today: TODAY }).ok && validateStatusChange('ACTIVE', { ...base, status: 'TRANSFERRED', destinationSchool: 'DAV Patna' }, { today: TODAY }).ok);
check('graduation only from the highest class', !validateStatusChange('ACTIVE', { ...base, status: 'GRADUATED' }, { today: TODAY, isHighestClass: false }).ok && validateStatusChange('ACTIVE', { ...base, status: 'GRADUATED' }, { today: TODAY, isHighestClass: true }).ok);
check('unknown status is rejected', !validateStatusChange('ACTIVE', { ...base, status: 'BANANA' }, { today: TODAY }).ok);
check('same status is rejected', !validateStatusChange('ACTIVE', { ...base, status: 'ACTIVE' }, { today: TODAY }).ok);
check('withdrawn → active is refused with a re-admit hint', /re-admit/i.test(validateStatusChange('WITHDRAWN', { ...base, status: 'ACTIVE' }, { today: TODAY }).errors.join(' ')));

const susp = { status: 'SUSPENDED', suspension: { endDate: YESTERDAY, autoReactivate: true } };
check('suspension is due after its end date', suspensionDue(susp, TODAY) && !suspensionDue({ ...susp, suspension: { endDate: TODAY } }, TODAY));
check('auto-reactivate honours the autoReactivate flag', shouldAutoReactivate(susp, TODAY) && !shouldAutoReactivate({ ...susp, suspension: { endDate: YESTERDAY, autoReactivate: false } }, TODAY));
const cnt = countByStatus([{ status: 'ACTIVE' }, { status: 'ACTIVE' }, susp, { status: 'WITHDRAWN' }, { status: 'GRADUATED' }, { status: 'TRANSFERRED' }, { status: 'INACTIVE' }, {}], TODAY);
check('counts per status, enrolled = active + suspended', cnt.ACTIVE === 3 && cnt.SUSPENDED === 1 && cnt.WITHDRAWN === 1 && cnt.GRADUATED === 1 && cnt.TRANSFERRED === 1 && cnt.INACTIVE === 1 && cnt.enrolled === 4 && cnt.total === 8 && cnt.suspensionReviewDue === 1);

// RBAC
const principal = buildStatusActor({ id: 'p', name: 'Principal', role: 'PRINCIPAL', permissions: DEFAULT_ROLE_PERMISSIONS.PRINCIPAL });
const vp = buildStatusActor({ id: 'v', name: 'Vice', role: 'VICE_PRINCIPAL', permissions: DEFAULT_ROLE_PERMISSIONS.VICE_PRINCIPAL });
const teacher = buildStatusActor({ id: 't', name: 'Teacher', role: 'TEACHER', permissions: DEFAULT_ROLE_PERMISSIONS.TEACHER });
const accountant = buildStatusActor({ id: 'a', name: 'Accountant', role: 'ACCOUNTANT', permissions: DEFAULT_ROLE_PERMISSIONS.ACCOUNTANT });
const parent = buildStatusActor({ id: 'pa', name: 'Parent', role: 'PARENT', permissions: DEFAULT_ROLE_PERMISSIONS.PARENT });
check('Principal can approve and change', !!principal?.canApprove && !!principal?.canChange);
check('Vice Principal can request but not approve', !!vp?.canChange && !vp?.canApprove);
check('Teacher, Accountant and Parent cannot change status', !teacher?.canChange && !accountant?.canChange && !parent?.canChange);
check('Teacher and Parent cannot read status histories', !teacher?.canView && !parent?.canView && !!accountant?.canView);
check('a Principal saved with an old permission list still approves', !!buildStatusActor({ id: 'p2', name: 'P', role: 'PRINCIPAL', permissions: ['students.view', 'students.edit'] })?.canApprove);
check('explicitly denying the permission removes it', !buildStatusActor({ id: 'p3', name: 'P', role: 'PRINCIPAL', permissions: DEFAULT_ROLE_PERMISSIONS.PRINCIPAL, deniedPermissions: ['students.status.approve'] })?.canApprove);

// ------------------------------------------------------------------------------------------------
// Part 2: routes over HTTP
// ------------------------------------------------------------------------------------------------
const people: Record<string, any> = {
  principal: { id: 'u-principal', name: 'Mrs. Principal', role: 'PRINCIPAL', permissions: DEFAULT_ROLE_PERMISSIONS.PRINCIPAL },
  admin: { id: 'u-admin', name: 'School Admin', role: 'SCHOOL_ADMIN', permissions: DEFAULT_ROLE_PERMISSIONS.SCHOOL_ADMIN },
  vp: { id: 'u-vp', name: 'Mr. Vice', role: 'VICE_PRINCIPAL', permissions: DEFAULT_ROLE_PERMISSIONS.VICE_PRINCIPAL },
  teacher: { id: 'u-teacher', name: 'Ms. Teacher', role: 'TEACHER', permissions: DEFAULT_ROLE_PERMISSIONS.TEACHER },
  accountant: { id: 'u-acc', name: 'Mr. Accountant', role: 'ACCOUNTANT', permissions: DEFAULT_ROLE_PERMISSIONS.ACCOUNTANT },
};

const mkStudent = (id: string, cls: string, order: number, extra: any = {}) => ({
  id,
  admissionNumber: `ADM-${id}`,
  name: `Student ${id}`,
  classId: cls,
  className: cls === 'c12' ? 'Class 12' : 'Class 5',
  section: 'A',
  rollNumber: '1',
  academicSession: '2026-2027',
  admissionDate: '2025-04-05',
  status: 'ACTIVE',
  ...extra,
});

const classes = [
  { id: 'c5', name: 'Class 5', numericOrder: 5, sections: ['A', 'B'], status: 'ACTIVE' },
  { id: 'c12', name: 'Class 12', numericOrder: 12, sections: ['A'], status: 'ACTIVE' },
];
const students: any[] = [
  mkStudent('s1', 'c5', 5),
  mkStudent('s2', 'c5', 5, { rollNumber: '2' }),
  mkStudent('s3', 'c12', 12),
  mkStudent('s4', 'c5', 5, { rollNumber: '3' }),
  mkStudent('s5', 'c5', 5, { rollNumber: '4', academicHistory: [{ session: '2025-2026', className: 'Class 4', section: 'A', rollNumber: '9', result: 'PASS' }] }),
  mkStudent('s6', 'c5', 5, { rollNumber: '5' }),
];
// Records that must survive every status change.
const attendance = [{ id: 'att1', studentId: 's1', date: '2026-11-01', status: 'PRESENT' }];
const feeLedgers = [
  { id: 'fl1', studentId: 's1', status: 'PENDING', pendingAmount: 1200, createdAt: '2026-11-01' },
  { id: 'fl2', studentId: 's1', status: 'PENDING', pendingAmount: 1200, createdAt: '2026-12-10' },
  { id: 'fl3', studentId: 's1', status: 'PAID', pendingAmount: 0, createdAt: '2026-10-01' },
];
const snapshot = () => JSON.stringify({ attendance, feeLedgers });
const before = snapshot();
const audit: string[] = [];
let released = 0;

const app = express();
app.use(express.json());
registerStudentStatusRoutes(app, {
  requireAuth: (req: any, res: any, next: any) => {
    const who = people[String(req.headers['x-user'] || '')];
    if (!who) return res.status(401).json({ success: false, error: 'Unauthorized' });
    req.currentUser = who;
    next();
  },
  getActor: (req: any) => buildStatusActor(req.currentUser),
  getStudents: () => students,
  getClasses: () => classes,
  getFeeLedgers: () => feeLedgers,
  today: () => TODAY,
  updateStudentInDb: async () => true,
  isDbConnected: () => false,
  persistStudents: () => {},
  stripSecrets: (s: any) => s,
  releaseHostelAndTransport: () => {
    released++;
  },
  logAudit: (n, r, a, e, id, d) => audit.push(`${a}|${n}|${id}|${d}`),
  broadcast: () => {},
});

const server = app.listen(0);
const BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
async function call(method: string, path: string, who: string | null, body?: any) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who ? { 'x-user': who } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}
const find = (id: string) => students.find((s) => s.id === id);

async function main() {
  // --- access
  check('not signed in → 401', (await call('GET', '/api/students/status-summary', null)).status === 401);
  check('teacher cannot read the status summary (403)', (await call('GET', '/api/students/status-summary', 'teacher')).status === 403);
  check('teacher cannot change status (403)', (await call('POST', '/api/students/s1/status-change', 'teacher', { status: 'INACTIVE', reason: 'x' })).status === 403);
  check('accountant cannot change status (403)', (await call('POST', '/api/students/s1/status-change', 'accountant', { status: 'INACTIVE', reason: 'x' })).status === 403);
  check('accountant can read the history', (await call('GET', '/api/students/s1/status-history', 'accountant')).status === 200);
  check('unknown student → 404', (await call('POST', '/api/students/nope/status-change', 'principal', { status: 'INACTIVE', reason: 'x', effectiveDate: TODAY })).status === 404);

  // --- validation
  let r = await call('POST', '/api/students/s1/status-change', 'principal', { status: 'SUSPENDED', effectiveDate: TODAY });
  check('missing reason is rejected (400)', r.status === 400 && /reason/i.test(r.json?.error), r.json?.error);
  r = await call('POST', '/api/students/s1/status-change', 'principal', { status: 'SUSPENDED', reason: 'Fight', effectiveDate: TODAY });
  check('suspension without end date / authority is rejected', r.status === 400 && find('s1').status === 'ACTIVE');
  r = await call('POST', '/api/students/s1/status-change', 'principal', { status: 'GRADUATED', reason: 'Done', effectiveDate: TODAY });
  check('Class 5 student cannot graduate', r.status === 400 && /highest class/i.test(r.json?.error), r.json?.error);

  // --- suspension by a Principal (applied at once)
  r = await call('POST', '/api/students/s1/status-change', 'principal', {
    status: 'SUSPENDED', reason: 'Misconduct', effectiveDate: TODAY, remarks: 'Third warning',
    suspensionEndDate: '2026-12-20', approvingAuthority: 'Principal',
  });
  check('Principal suspends a student: applied at once', r.status === 200 && r.json?.applied === true && find('s1').status === 'SUSPENDED', JSON.stringify(r.json));
  check('suspension details are stored (reason, dates, authority)', find('s1').suspension?.endDate === '2026-12-20' && find('s1').suspension?.approvingAuthority === 'Principal' && find('s1').suspension?.startDate === TODAY);
  check('suspended student keeps the hostel bed (no release)', released === 0);
  check('suspended student: attendance blocked, fee generation continues', !canStudentDo(find('s1'), 'attendance') && canStudentDo(find('s1'), 'feeGeneration'));
  const h1 = (await call('GET', '/api/students/s1/status-history', 'principal')).json;
  const row = h1.history[0];
  check('history row: old, new, changed by, approved by, timestamp, reason, effective date',
    row.oldStatus === 'ACTIVE' && row.newStatus === 'SUSPENDED' && row.changedBy === 'Mrs. Principal' && row.approvedBy === 'Mrs. Principal' && !!row.timestamp && row.reason === 'Misconduct' && row.effectiveDate === TODAY && row.remarks === 'Third warning', JSON.stringify(row));
  check('audit log written for the change', audit.some((a) => a.startsWith('STUDENT_STATUS_CHANGE|') && a.includes('Active → Suspended')));
  check('the student still has exactly one open enrollment', h1.enrollments.filter((e: any) => e.status === 'OPEN').length === 1);

  r = await call('POST', '/api/students/s1/status-change', 'principal', { status: 'ACTIVE', reason: 'Again', effectiveDate: TODAY });
  check('suspended student can be reactivated manually, suspension cleared', r.status === 200 && find('s1').status === 'ACTIVE' && !find('s1').suspension);
  const h1b = (await call('GET', '/api/students/s1/status-history', 'principal')).json;
  check('history keeps both changes (newest first) and the ended suspension details', h1b.history.length === 2 && h1b.history[0].newStatus === 'ACTIVE' && !!h1b.history[0].details?.endedSuspension);

  // --- approval workflow
  r = await call('POST', '/api/students/s2/status-change', 'vp', { status: 'INACTIVE', reason: 'Long absence', effectiveDate: TODAY });
  check('Vice Principal request waits for approval (202), status unchanged', r.status === 202 && r.json?.pendingApproval === true && find('s2').status === 'ACTIVE', JSON.stringify(r.json));
  const reqId = r.json?.request?.id;
  r = await call('POST', '/api/students/s2/status-change', 'principal', { status: 'WITHDRAWN', reason: 'Other', effectiveDate: TODAY });
  check('second change while a request is pending is refused (409)', r.status === 409);
  check('Vice Principal cannot approve (403)', (await call('POST', `/api/student-status/requests/${reqId}/approve`, 'vp', {})).status === 403);
  check('Vice Principal sees own pending request, Principal sees all', (await call('GET', '/api/student-status/requests?state=PENDING', 'vp')).json?.requests?.length === 1 && (await call('GET', '/api/student-status/requests?state=PENDING', 'principal')).json?.requests?.length === 1);
  r = await call('POST', `/api/student-status/requests/${reqId}/approve`, 'principal', { remarks: 'ok' });
  check('Principal approves: status applied', r.status === 200 && find('s2').status === 'INACTIVE', JSON.stringify(r.json));
  const h2 = (await call('GET', '/api/students/s2/status-history', 'principal')).json.history[0];
  check('history shows requester as changed-by and Principal as approved-by', h2.changedBy === 'Mr. Vice' && h2.approvedBy === 'Mrs. Principal' && h2.source === 'REQUEST_APPROVAL', JSON.stringify(h2));
  check('approving twice is refused', (await call('POST', `/api/student-status/requests/${reqId}/approve`, 'principal', {})).status === 409);
  check('INACTIVE releases hostel/transport seats', released === 1);

  r = await call('POST', '/api/students/s4/status-change', 'vp', { status: 'WITHDRAWN', reason: 'Wrong request', effectiveDate: TODAY });
  const rej = r.json?.request?.id;
  check('rejecting needs a reason (400)', (await call('POST', `/api/student-status/requests/${rej}/reject`, 'principal', {})).status === 400);
  check('Principal rejects: student unchanged', (await call('POST', `/api/student-status/requests/${rej}/reject`, 'principal', { remarks: 'Not valid' })).status === 200 && find('s4').status === 'ACTIVE');
  r = await call('POST', '/api/students/s4/status-change', 'vp', { status: 'WITHDRAWN', reason: 'Raised again', effectiveDate: TODAY });
  check('requester can cancel own request', (await call('POST', `/api/student-status/requests/${r.json?.request?.id}/cancel`, 'vp')).status === 200);
  // stale request: the student changed after the request was raised
  r = await call('POST', '/api/students/s6/status-change', 'vp', { status: 'INACTIVE', reason: 'Stale', effectiveDate: TODAY });
  find('s6').status = 'SUSPENDED';
  check('approving a stale request is refused (409)', (await call('POST', `/api/student-status/requests/${r.json?.request?.id}/approve`, 'principal', {})).status === 409);
  find('s6').status = 'ACTIVE';
  await call('POST', `/api/student-status/requests/${r.json?.request?.id}/reject`, 'principal', { remarks: 'stale' });

  // --- withdrawal closes the enrollment, keeps every record
  r = await call('POST', '/api/students/s1/status-change', 'admin', { status: 'WITHDRAWN', reason: 'Left town', effectiveDate: TODAY });
  check('withdrawal applied by School Admin', r.status === 200 && find('s1').status === 'WITHDRAWN');
  check('withdrawal reports unpaid dues and bills dated after the effective date', r.json?.fees?.unpaidBills === 2 && r.json?.fees?.unpaidAmount === 2400 && r.json?.fees?.billsDatedAfterEffectiveDate === 1, JSON.stringify(r.json?.fees));
  const e1 = (await call('GET', '/api/students/s1/enrollments', 'principal')).json.enrollments;
  check('enrollment closed with outcome WITHDRAWN and end date', e1.length === 1 && e1[0].status === 'CLOSED' && e1[0].outcome === 'WITHDRAWN' && e1[0].endDate === TODAY, JSON.stringify(e1));
  check('withdrawn: no attendance, no fee generation', !canStudentDo(find('s1'), 'attendance') && !canStudentDo(find('s1'), 'feeGeneration'));
  r = await call('POST', '/api/students/s1/status-change', 'principal', { status: 'ACTIVE', reason: 'Back', effectiveDate: TODAY });
  check('withdrawn → active through the normal form is refused', r.status === 400 && /re-admit/i.test(r.json?.error), r.json?.error);

  // --- re-admission opens a NEW enrollment and keeps the old one
  r = await call('POST', '/api/students/s1/readmit', 'principal', { reason: 'Returned', effectiveDate: TODAY });
  check('re-admission needs class, section and session', r.status === 400);
  r = await call('POST', '/api/students/s1/readmit', 'principal', { reason: 'Returned to town', effectiveDate: TODAY, classId: 'c5', section: 'B', academicSession: '2026-2027' });
  check('re-admission applied: status ACTIVE in the new section', r.status === 200 && find('s1').status === 'ACTIVE' && find('s1').section === 'B', JSON.stringify(r.json));
  const e1b = (await call('GET', '/api/students/s1/enrollments', 'principal')).json.enrollments;
  check('two enrollments: the old one is untouched and closed, the new one is open',
    e1b.length === 2 && e1b[0].status === 'CLOSED' && e1b[0].outcome === 'WITHDRAWN' && e1b[0].section === 'A' && e1b[1].status === 'OPEN' && e1b[1].section === 'B' && e1b[1].admissionSequence === 2, JSON.stringify(e1b));
  check('re-admission restarts fees from the re-admission date', find('s1').feeStartDate === TODAY && find('s1').enrollmentDate === TODAY);
  const h1c = (await call('GET', '/api/students/s1/status-history', 'principal')).json.history;
  check('history keeps suspension, reactivation, withdrawal and re-admission', h1c.length === 4 && h1c[0].source === 'READMISSION' && h1c[0].oldStatus === 'WITHDRAWN' && h1c[0].newStatus === 'ACTIVE');
  check('active student cannot be re-admitted', (await call('POST', '/api/students/s1/readmit', 'principal', { reason: 'x', effectiveDate: TODAY, classId: 'c5', section: 'A', academicSession: '2026-2027' })).status === 400);
  r = await call('POST', '/api/students/s2/readmit', 'vp', { reason: 'Returned', effectiveDate: TODAY, classId: 'c5', section: 'A', academicSession: '2026-2027' });
  check('re-admission by a Vice Principal waits for approval', r.status === 202 && find('s2').status === 'INACTIVE');
  r = await call('POST', `/api/student-status/requests/${r.json?.request?.id}/approve`, 'principal', {});
  check('approved re-admission activates the student with a new enrollment', r.status === 200 && find('s2').status === 'ACTIVE' && (await call('GET', '/api/students/s2/enrollments', 'principal')).json.enrollments.some((e: any) => e.status === 'OPEN' && e.admissionSequence === 2));

  // --- transfer and graduation
  r = await call('POST', '/api/students/s4/status-change', 'principal', { status: 'TRANSFERRED', reason: 'Parent transfer', effectiveDate: TODAY });
  check('transfer without destination school is refused', r.status === 400);
  r = await call('POST', '/api/students/s4/status-change', 'principal', { status: 'TRANSFERRED', reason: 'Parent transfer', effectiveDate: TODAY, destinationSchool: 'DAV Public School, Patna', tcNumber: 'TC-2026-17', tcIssueDate: TODAY });
  const e4 = (await call('GET', '/api/students/s4/enrollments', 'principal')).json.enrollments[0];
  check('transfer keeps TC details on the profile and the closed enrollment', r.status === 200 && find('s4').transferDetails?.tcNumber === 'TC-2026-17' && e4.status === 'CLOSED' && e4.outcome === 'TRANSFERRED' && e4.transfer?.destinationSchool === 'DAV Public School, Patna', JSON.stringify(e4));
  r = await call('POST', '/api/students/s3/status-change', 'principal', { status: 'GRADUATED', reason: 'Passed Class 12', effectiveDate: TODAY });
  const e3 = (await call('GET', '/api/students/s3/enrollments', 'principal')).json.enrollments[0];
  check('Class 12 student graduates; enrollment closed as GRADUATED', r.status === 200 && find('s3').status === 'GRADUATED' && e3.outcome === 'GRADUATED');
  r = await call('POST', '/api/students/s3/readmit', 'principal', { reason: 'Repeat year', effectiveDate: TODAY, classId: 'c12', section: 'A', academicSession: '2027-2028' });
  check('a graduated student can be re-admitted into a new session', r.status === 200 && find('s3').academicSession === '2027-2028');

  // --- enrollment history for older records (backfilled from academic history)
  const e5 = (await call('GET', '/api/students/s5/enrollments', 'principal')).json.enrollments;
  check('a student with no enrollment rows gets an OPEN enrollment from the profile', e5.some((e: any) => e.status === 'OPEN' && e.academicSession === '2026-2027'));

  // --- suspension expiry
  find('s6').status = 'SUSPENDED';
  find('s6').suspension = { startDate: '2026-11-25', endDate: YESTERDAY, autoReactivate: true, approvedBy: 'Principal', approvingAuthority: 'Principal' };
  students.push(mkStudent('s7', 'c5', 5, { rollNumber: '7', status: 'SUSPENDED', suspension: { startDate: '2026-11-25', endDate: YESTERDAY, autoReactivate: false, approvingAuthority: 'Principal' } }));
  // Reading the summary also runs the expiry check, so an ended suspension never shows as suspended for long.
  const sum1 = (await call('GET', '/api/students/status-summary', 'principal')).json;
  check('the status summary itself reactivates a student whose suspension ended', find('s6').status === 'ACTIVE' && !find('s6').suspension && sum1.counts.SUSPENDED === 1, JSON.stringify(sum1.counts));
  r = await call('POST', '/api/student-status/process-expiry', 'principal');
  check('expiry run flags a "review only" suspension and leaves the student suspended', r.status === 200 && find('s7').status === 'SUSPENDED' && r.json.reviewDue.includes('s7'), JSON.stringify(r.json));
  const hs = (await call('GET', '/api/students/s6/status-history', 'principal')).json.history[0];
  check('auto-reactivation is logged as SYSTEM with the original approver', hs.source === 'SYSTEM' && hs.changedBy === 'System' && hs.approvedBy === 'Principal' && hs.newStatus === 'ACTIVE', JSON.stringify(hs));
  check('vice principal cannot trigger the expiry run (403)', (await call('POST', '/api/student-status/process-expiry', 'vp')).status === 403);

  // --- counts and school-wide log
  const sum = (await call('GET', '/api/students/status-summary', 'principal')).json.counts;
  check('summary counts match the data', sum.total === students.length && sum.TRANSFERRED === 1 && sum.SUSPENDED === 1 && sum.suspensionReviewDue === 1 && sum.GRADUATED === 0, JSON.stringify(sum));
  const log = (await call('GET', '/api/student-status/history?status=WITHDRAWN', 'principal')).json;
  check('school-wide log can be filtered by status', log.total === 1 && log.history[0].studentId === 's1');
  const dateLog = (await call('GET', `/api/student-status/history?from=${TODAY}&to=${TODAY}`, 'principal')).json;
  check('school-wide log can be filtered by date', dateLog.total > 5);

  // --- nothing is deleted
  check('no student was removed', students.length === 7 && ['s1', 's2', 's3', 's4', 's5', 's6'].every((id) => !!find(id)));
  check('attendance and fee records are untouched by status changes', snapshot() === before);

  server.close();
  console.log(failures ? `\n${failures} failed` : '\nAll student status checks passed.');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  server.close();
  process.exit(1);
});
