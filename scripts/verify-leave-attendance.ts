/**
 * Offline regression checks for "approved leave marks attendance" (students and staff).
 *  1. server/services/leaveAttendance.ts: the pure rules (no duplicates, history kept, idempotent, reversible).
 *  2. The REAL student-leave routes (server/routes/engagementRoutes.ts) driven with a fake Express app and
 *     in-memory data: approving a leave writes attendance without any manual marking.
 * No server, no database, nothing is written to disk.
 *
 * Usage: npx tsx scripts/verify-leave-attendance.ts
 */
import { planStaffLeaveAttendance, planStaffLeaveReversal, planStudentLeaveAttendance } from '../server/services/leaveAttendance.ts';
import { leaveWorkingDates } from '../server/services/engagementRules.ts';
import { registerEngagementRoutes } from '../server/routes/engagementRoutes.ts';

let pass = 0;
let fail = 0;
const check = (n: string, ok: boolean, d = '') => {
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`);
};

let seq = 0;
const newId = () => `new-${++seq}`;
const NOW = '2026-12-18T10:00:00.000Z';
// 2026-12-21 (Mon) .. 2026-12-24 (Thu)
const DATES = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];

// ============================== 1. pure rules: students ==============================
const stu = { id: 'st-1', name: 'Aman', classId: 'c-4', className: 'Class 4', section: 'b', rollNumber: '7', admissionNumber: 'A-7' };
const leave = { id: 'stl-1', leaveType: 'SICK' };
const base = { leave, student: stu, dates: DATES, academicSession: '2026-2027', decidedBy: 'Principal', nowIso: NOW, newId };

let plan = planStudentLeaveAttendance({ ...base, existing: [] });
check('student: every working day gets exactly one LEAVE row', plan.records.length === 4 && plan.created === 4 && plan.records.every((r) => r.status === 'LEAVE'));
check('student: new rows carry class, upper-case section, roll number, session, leave id', plan.records.every((r) => r.classId === 'c-4' && r.section === 'B' && r.rollNumber === '7' && r.academicSession === '2026-2027' && r.leaveId === 'stl-1' && r.studentId === 'st-1'));
check('student: ids are unique (no duplicate rows)', new Set(plan.records.map((r) => r.id)).size === 4 && new Set(plan.records.map((r) => r.date)).size === 4);

const existing = [
  { id: 'a1', studentId: 'st-1', date: '2026-12-21', status: 'PRESENT', remarks: 'came late bus', classId: 'c-4', section: 'B' },
  { id: 'a2', studentId: 'st-1', date: '2026-12-22', status: 'ABSENT', remarks: 'no info', classId: 'c-4', section: 'B', rollNumber: '7' },
  { id: 'a3', studentId: 'st-1', date: '2026-12-23', status: 'EXCUSED', classId: 'c-4', section: 'B' },
  { id: 'x1', studentId: 'st-OTHER', date: '2026-12-24', status: 'ABSENT', classId: 'c-4', section: 'B' },
  { id: 'a5', studentId: 'st-1', date: '2026-12-30', status: 'ABSENT' }, // outside the leave
];
plan = planStudentLeaveAttendance({ ...base, existing });
const byDate = Object.fromEntries(plan.records.map((r) => [r.date, r]));
check('student: a PRESENT day is left exactly as it is', !byDate['2026-12-21'] && plan.skipped.some((s) => s.date === '2026-12-21' && s.status === 'PRESENT'));
check('student: an EXCUSED day is left exactly as it is', !byDate['2026-12-23'] && plan.skipped.some((s) => s.date === '2026-12-23'));
check('student: an ABSENT day is updated IN PLACE (same id) to LEAVE', byDate['2026-12-22']?.id === 'a2' && byDate['2026-12-22'].status === 'LEAVE' && plan.converted === 1);
check('student: the old status and remarks are kept on the row (history preserved)', byDate['2026-12-22'].previousStatus === 'ABSENT' && byDate['2026-12-22'].previousRemarks === 'no info' && byDate['2026-12-22'].leaveId === 'stl-1');
check('student: another student\'s row on the same date is ignored (a new row is made for this student)', byDate['2026-12-24']?.studentId === 'st-1' && byDate['2026-12-24'].id !== 'x1' && plan.created === 1);
check('student: a row outside the leave dates is never touched', !plan.records.some((r) => r.id === 'a5'));
check('student: the input rows are not mutated', existing[1].status === 'ABSENT' && !('leaveId' in existing[1]));

// idempotent: apply the plan, run again
const applied = existing.map((e) => plan.records.find((r) => r.id === e.id) || e).concat(plan.records.filter((r) => !existing.some((e) => e.id === r.id)));
const again = planStudentLeaveAttendance({ ...base, existing: applied });
check('student: approving again changes nothing and creates no duplicates', again.records.length === 0 && again.created === 0 && again.converted === 0);
check('student: legacy duplicate rows for one day produce ONE update', planStudentLeaveAttendance({ ...base, dates: ['2026-12-22'], existing: [{ id: 'd1', studentId: 'st-1', date: '2026-12-22', status: 'ABSENT' }, { id: 'd2', studentId: 'st-1', date: '2026-12-22T00:00:00.000Z', status: 'ABSENT' }] }).records.length === 1);
check('student: a row missing its roll number gets it from the student record', planStudentLeaveAttendance({ ...base, dates: ['2026-12-22'], existing: [{ id: 'd1', studentId: 'st-1', date: '2026-12-22', status: 'ABSENT' }] }).records[0].rollNumber === '7');
check('student: repeated dates in the input make one row', planStudentLeaveAttendance({ ...base, dates: ['2026-12-21', '2026-12-21'], existing: [] }).records.length === 1);

// ============================== 2. pure rules: staff ==============================
const sl = { id: 'sl-1', staffId: 'stf-1', employeeId: 'EMP001', staffName: 'Anita', leaveType: 'CASUAL', reason: 'Family function' };
const sbase = { leave: sl, department: 'ACADEMICS', dates: DATES, academicSession: '2026-2027', decidedBy: 'Principal', nowIso: NOW, newId };
const sExisting = [
  { id: 's1', staffId: 'stf-1', employeeId: 'EMP001', date: '2026-12-21', status: 'PRESENT', checkInTime: '08:10' },
  { id: 's2', staffId: 'stf-1', employeeId: 'EMP001', date: '2026-12-22', status: 'ABSENT', remarks: 'not informed' },
  { id: 's3', staffId: 'stf-1', employeeId: 'EMP001', date: '2026-12-23', status: 'HALF_DAY' },
  { id: 's4', staffId: 'stf-2', employeeId: 'EMP002', date: '2026-12-24', status: 'ABSENT' },
];
const sPlan = planStaffLeaveAttendance({ ...sbase, existing: sExisting });
const sBy = Object.fromEntries(sPlan.records.map((r) => [r.date, r]));
check('staff: PRESENT and HALF_DAY days are kept', !sBy['2026-12-21'] && !sBy['2026-12-23'] && sPlan.skipped.length === 2);
check('staff: ABSENT day becomes LEAVE in place, old mark remembered', sBy['2026-12-22']?.id === 's2' && sBy['2026-12-22'].status === 'LEAVE' && sBy['2026-12-22'].previousStatus === 'ABSENT' && sBy['2026-12-22'].previousRemarks === 'not informed');
check('staff: a day with no row gets one new LEAVE row (not another staff member\'s row)', sBy['2026-12-24']?.staffId === 'stf-1' && sBy['2026-12-24'].id !== 's4' && sBy['2026-12-24'].department === 'ACADEMICS' && sPlan.created === 1);
check('staff: matches a row by employee id too', planStaffLeaveAttendance({ ...sbase, dates: ['2026-12-22'], existing: [{ id: 'e1', staffId: 'OLD-ID', employeeId: 'EMP001', date: '2026-12-22', status: 'ABSENT' }] }).records[0].id === 'e1');
const sApplied = sExisting.map((e) => sPlan.records.find((r) => r.id === e.id) || e).concat(sPlan.records.filter((r) => !sExisting.some((e) => e.id === r.id)));
check('staff: approving again changes nothing', planStaffLeaveAttendance({ ...sbase, existing: sApplied }).records.length === 0);
check('staff: WEEK_OFF / ON_LEAVE / existing LEAVE are kept', planStaffLeaveAttendance({ ...sbase, dates: ['2026-12-21', '2026-12-22', '2026-12-23'], existing: ['WEEK_OFF', 'ON_LEAVE', 'LEAVE'].map((st, i) => ({ id: `k${i}`, staffId: 'stf-1', employeeId: 'EMP001', date: DATES[i], status: st })) }).records.length === 0);

// reversal
const rev = planStaffLeaveReversal('sl-1', sApplied);
check('reversal: the converted ABSENT day gets its old status and remarks back', rev.restore.length === 1 && rev.restore[0].id === 's2' && rev.restore[0].status === 'ABSENT' && rev.restore[0].remarks === 'not informed' && !('leaveId' in rev.restore[0]) && !('previousStatus' in rev.restore[0]));
check('reversal: only rows the leave created are removed', rev.remove.length === 1 && sApplied.find((r) => r.id === rev.remove[0])?.date === '2026-12-24');
check('reversal: PRESENT / HALF_DAY / other people\'s rows are never touched', !rev.restore.concat(rev.remove.map((id) => ({ id }) as any)).some((r) => ['s1', 's3', 's4'].includes(r.id)));
check('reversal: a row someone re-marked after approval is left alone', planStaffLeaveReversal('sl-1', sApplied.map((r) => (r.id === 's2' ? { ...r, status: 'PRESENT' } : r))).restore.length === 0);
check('reversal: another leave\'s rows are left alone', planStaffLeaveReversal('sl-OTHER', sApplied).restore.length === 0 && planStaffLeaveReversal('sl-OTHER', sApplied).remove.length === 0);

// ============================== 3. real student-leave routes ==============================
type Handler = (req: any, res: any) => any;
const routes = new Map<string, Handler>();
const fakeApp: any = {};
for (const m of ['get', 'post', 'put', 'delete', 'patch']) {
  fakeApp[m] = (path: string | string[], ...hs: Handler[]) => {
    for (const p of Array.isArray(path) ? path : [path]) routes.set(`${m.toUpperCase()} ${p}`, hs[hs.length - 1]);
  };
}

const students: any[] = [
  { id: 'st-1', name: 'Aman', admissionNumber: 'A-7', classId: 'c-4', className: 'Class 4', section: 'B', rollNumber: '7', status: 'ACTIVE' },
  { id: 'st-2', name: 'Riya', admissionNumber: 'A-8', classId: 'c-4', className: 'Class 4', section: 'B', rollNumber: '8', status: 'ACTIVE' },
];
let attendance: any[] = [
  { id: 'att-p', studentId: 'st-1', date: '2026-12-21', classId: 'c-4', section: 'B', studentName: 'Aman', rollNumber: '7', status: 'PRESENT', checkInTime: '08:05 AM' },
  { id: 'att-a', studentId: 'st-1', date: '2026-12-22', classId: 'c-4', section: 'B', studentName: 'Aman', rollNumber: '7', status: 'ABSENT', remarks: 'not informed' },
  { id: 'att-o', studentId: 'st-2', date: '2026-12-23', classId: 'c-4', section: 'B', studentName: 'Riya', rollNumber: '8', status: 'ABSENT' },
];
const saved: any[][] = [];
const events: string[] = [];
const holidays = [
  { id: 'h1', date: '2026-12-24', name: 'School function', academicSession: '2026-2027' },
  { id: 'h2', date: '2026-12-22', name: 'A holiday of another session', academicSession: '2025-2026' },
];
const principal = { user: { id: 'u-p', name: 'Principal', role: 'PRINCIPAL' }, session: { role: 'PRINCIPAL' } };
const parentOf1 = { user: { id: 'u-par', name: 'Parent', role: 'PARENT', linkedStudentIds: ['st-1'] }, session: { role: 'PARENT', linkedStudentIds: ['st-1'] } };
let current: any = principal;
const deps: any = {
  getAuthContext: () => current,
  isStaffAdminTier: (r?: string) => ['PRINCIPAL', 'SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN'].includes(String(r)),
  findStaffForUser: () => null,
  isClassAndSectionAssignedToTeacher: () => false,
  normalizePhone: (p?: string) => String(p || '').replace(/\D/g, ''),
  getStudents: () => students,
  getFeeLedgers: () => [],
  getHolidays: () => holidays,
  getAttendance: () => attendance,
  setAttendance: (r: any[]) => { attendance = r; },
  saveAttendance: async (r: any[]) => { saved.push(r); },
  getWorkingDays: () => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  broadcastAttendance: (_r: any[], d: string) => events.push(d),
  getEvents: () => [],
  saveEvents: async () => {},
  getSchoolName: () => 'PDS',
  getAcademicSession: () => '2026-2027',
  logAudit: () => {},
  sms: { isConfigured: () => false, isValidIndianMobile: () => false, sendBatchSms: async () => ({ sent: 0, failed: 0 }) },
  getParentContact: () => ({ phone: '', name: '' }),
  getStaff: () => [],
  teachersForStudent: () => [],
};
registerEngagementRoutes(fakeApp, deps);

const call = async (key: string, body: any = {}, params: any = {}, query: any = {}) => {
  const h = routes.get(key);
  if (!h) throw new Error(`route ${key} not registered`);
  let status = 200;
  let out: any;
  const res: any = { status(c: number) { status = c; return res; }, json(b: any) { out = b; return res; }, setHeader() {}, end() { return res; } };
  await h({ body, params, query, headers: {} }, res);
  return { status, body: out };
};

// a parent applies for Mon 21 .. Fri 25 Dec (24th is a school holiday of THIS session; 22nd's holiday is another session's)
current = parentOf1;
const applied1 = await call('POST /api/student-leaves', { studentId: 'st-1', startDate: '2026-12-21', endDate: '2026-12-25', leaveType: 'SICK', reason: 'Fever' });
check('parent can apply; leave is PENDING and attendance is NOT touched yet', applied1.status === 201 && applied1.body.leave.status === 'PENDING' && attendance.length === 3 && saved.length === 0);
check('days counted use this session\'s holidays only (21,22,23,25 = 4 days)', applied1.body.leave.daysCount === 4, String(applied1.body.leave.daysCount));
const lid = applied1.body.leave.id;

const denied = await call('PUT /api/student-leaves/:id/status', { status: 'APPROVED' }, { id: lid });
check('a parent cannot approve', denied.status === 403 && attendance.length === 3);

current = principal;
const ok = await call('PUT /api/student-leaves/:id/status', { status: 'APPROVED', remarks: 'Get well soon' }, { id: lid });
check('principal approval succeeds', ok.status === 200 && ok.body.leave.status === 'APPROVED');
const mine = attendance.filter((a) => a.studentId === 'st-1');
const day = (d: string) => mine.filter((a) => a.date === d);
check('21 Dec (already PRESENT) is untouched', day('2026-12-21').length === 1 && day('2026-12-21')[0].status === 'PRESENT' && day('2026-12-21')[0].checkInTime === '08:05 AM');
check('22 Dec (ABSENT) is now LEAVE, same row, old mark remembered', day('2026-12-22').length === 1 && day('2026-12-22')[0].id === 'att-a' && day('2026-12-22')[0].status === 'LEAVE' && day('2026-12-22')[0].previousStatus === 'ABSENT');
check('23 Dec (no mark) got a LEAVE row without anyone marking it', day('2026-12-23').length === 1 && day('2026-12-23')[0].status === 'LEAVE' && day('2026-12-23')[0].rollNumber === '7' && day('2026-12-23')[0].classId === 'c-4' && day('2026-12-23')[0].section === 'B');
check('24 Dec (school holiday) gets no leave row', day('2026-12-24').length === 0);
check('25 Dec got a LEAVE row', day('2026-12-25').length === 1 && day('2026-12-25')[0].status === 'LEAVE');
check('another student\'s attendance is untouched', attendance.find((a) => a.id === 'att-o')?.status === 'ABSENT' && attendance.filter((a) => a.studentId === 'st-2').length === 1);
check('no student has two rows for one day', new Set(attendance.map((a) => `${a.studentId}|${a.date}`)).size === attendance.length);
check('only changed rows were written to storage, once', saved.length === 1 && saved[0].length === 3, JSON.stringify(saved.map((s) => s.length)));
check('open screens are told attendance changed', events.length === 1);

const twice = await call('PUT /api/student-leaves/:id/status', { status: 'APPROVED' }, { id: lid });
check('approving an already approved leave is refused (no second write)', twice.status === 400 && saved.length === 1 && attendance.length === 5);

// admin records an already-approved leave directly; a day the teacher marked LATE is kept
attendance.push({ id: 'att-l', studentId: 'st-2', date: '2027-01-04', classId: 'c-4', section: 'B', studentName: 'Riya', rollNumber: '8', status: 'LATE' });
const direct = await call('POST /api/student-leaves', { studentId: 'st-2', startDate: '2027-01-04', endDate: '2027-01-05', reason: 'Wedding', status: 'APPROVED' });
check('admin-recorded approved leave marks attendance at once', direct.status === 201 && attendance.some((a) => a.studentId === 'st-2' && a.date === '2027-01-05' && a.status === 'LEAVE'));
check('...and keeps the LATE mark on the other day', attendance.find((a) => a.studentId === 'st-2' && a.date === '2027-01-04')?.status === 'LATE');
const overlap = await call('POST /api/student-leaves', { studentId: 'st-2', startDate: '2027-01-05', endDate: '2027-01-06', reason: 'again' });
check('an overlapping second leave is refused', overlap.status === 409);

// validation
check('leave over only a Sunday is rejected', (await call('POST /api/student-leaves', { studentId: 'st-1', startDate: '2026-12-27', endDate: '2026-12-27', reason: 'x' })).status === 400);
check('leave without a reason is rejected', (await call('POST /api/student-leaves', { studentId: 'st-1', startDate: '2027-02-02', endDate: '2027-02-02', reason: ' ' })).status === 400);
check('unknown student is refused', (await call('POST /api/student-leaves', { studentId: 'nobody', startDate: '2027-02-02', endDate: '2027-02-02', reason: 'x' })).status === 404);

// the Working-Days setting is honoured (Saturday off => 26 Dec is not a leave day)
deps.getWorkingDays = () => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const sat = await call('POST /api/student-leaves', { studentId: 'st-1', startDate: '2027-03-05', endDate: '2027-03-08', reason: 'trip' }); // Fri..Mon
check('School Working Days setting is used (Fri + Mon only, not Sat/Sun)', sat.status === 201 && sat.body.leave.daysCount === 2, String(sat.body.leave?.daysCount));
check('leaveWorkingDates helper agrees', leaveWorkingDates('2027-03-05', '2027-03-08', [], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']).length === 2);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
