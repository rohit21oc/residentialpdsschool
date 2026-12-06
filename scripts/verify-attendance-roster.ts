/**
 * Roster rules for the teacher attendance screen (server/services/attendanceRoster.ts). No server or database.
 * Run: npx tsx scripts/verify-attendance-roster.ts
 */
import { IdempotencyStore, buildClassRoster, cleanRequestId, resolveClass, rosterRevision } from '../server/services/attendanceRoster.ts';
import { canStudentDo } from '../src/utils/studentStatus.ts';

let failures = 0;
const check = (name: string, ok: boolean, info = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !info ? '' : `  (${info})`}`);
};

const classes = [{ id: 'c-2', name: 'Class 2' }, { id: 'c-1', name: 'Class 1' }];
const mk = (i: number, o: any = {}) => ({ id: `st-${i}`, name: `Student ${i}`, rollNumber: String(i), admissionNumber: `A${i}`, classId: 'c-2', className: 'Class 2', section: 'B', status: 'ACTIVE', ...o });
const eligible = (s: any) => canStudentDo(s, 'attendance');

check('class resolves by id and by name (any case)', resolveClass(classes, 'c-2')?.id === 'c-2' && resolveClass(classes, 'class 2')?.id === 'c-2' && resolveClass(classes, 'zzz') === null);

const students = [
  mk(10), mk(2), mk(1), mk(3, { section: 'A' }), mk(4, { classId: 'c-1', className: 'Class 1' }),
  mk(5, { status: 'SUSPENDED' }), mk(6, { status: 'WITHDRAWN' }), mk(7, { status: 'INACTIVE' }), mk(8, { status: 'TRANSFERRED' }), mk(9, { status: 'GRADUATED' }),
  mk(11, { section: undefined }), mk(12, { section: 'b' }),
];
const att = [
  { studentId: 'st-1', status: 'PRESENT', date: '2026-12-01', checkInTime: '08:00 AM' },
  { studentId: 'st-2', status: 'ABSENT', date: '2026-12-01' },
  { studentId: 'st-2', status: 'PRESENT', date: '2026-12-01' }, // duplicate row: first one wins, never two
  { studentId: 'st-1', status: 'ABSENT', date: '2026-11-30' }, // another day
  { studentId: 'st-3', status: 'PRESENT', date: '2026-12-01' }, // another section
  { studentId: 'st-5', status: 'PRESENT', date: '2026-12-01' }, // suspended: not on the register
];
const r = buildClassRoster({ students, attendance: att, classes, classId: 'Class 2', section: 'b', date: '2026-12-01', isEligible: eligible });
check('only ACTIVE students of the class AND section (case-insensitive) are listed', r.students.map((s) => s.id).join() === 'st-1,st-2,st-10,st-12', r.students.map((s) => s.id).join());
check('Suspended / Withdrawn / Inactive / Transferred / Graduated are not listed', !r.students.some((s) => ['st-5', 'st-6', 'st-7', 'st-8', 'st-9'].includes(s.id)));
check('a student with no section counts as section A, not B', !r.students.some((s) => s.id === 'st-11'));
check('ordered by roll number as a number (2 before 10)', r.students.findIndex((s) => s.id === 'st-2') < r.students.findIndex((s) => s.id === 'st-10'));
check('only that day\'s marks of listed students, one per student', r.attendance.length === 2 && r.attendance.find((a) => a.studentId === 'st-2')?.status === 'ABSENT' && !r.attendance.some((a) => a.studentId === 'st-5' || a.studentId === 'st-3'));
check('class given by name is returned as its id', r.classId === 'c-2' && r.className === 'Class 2' && r.section === 'B');
check('lean student rows (no photo / parent / fee fields)', Object.keys(r.students[0]).sort().join() === 'admissionNumber,id,name,rollNumber');

const r2 = buildClassRoster({ students, attendance: att, classes, classId: 'c-2', section: 'B', date: '2026-12-01', isEligible: eligible });
check('same data -> same revision', r2.rev === r.rev);
const r3 = buildClassRoster({ students, attendance: [...att, { studentId: 'st-10', status: 'LATE', date: '2026-12-01' }], classes, classId: 'c-2', section: 'B', date: '2026-12-01', isEligible: eligible });
check('a new mark changes the revision', r3.rev !== r.rev);
check('a renamed student changes the revision', rosterRevision([{ id: 'a', name: 'X' }], []) !== rosterRevision([{ id: 'a', name: 'Y' }], []));

// size: 35 / 50 / 100 students out of a 1500-student school and a year of attendance
for (const n of [35, 50, 100]) {
  const big: any[] = [];
  for (let i = 0; i < 1500; i++) big.push(mk(i + 1, { id: `b-${i}`, classId: i < n ? 'c-2' : 'c-1', className: i < n ? 'Class 2' : 'Class 1', section: 'B' }));
  const hist: any[] = [];
  for (let d = 0; d < 200; d++) for (let i = 0; i < 300; i++) hist.push({ studentId: `b-${i}`, status: 'PRESENT', date: `2026-${String(1 + (d % 12)).padStart(2, '0')}-${String(1 + (d % 27)).padStart(2, '0')}` });
  const t0 = performance.now();
  const out = buildClassRoster({ students: big, attendance: hist, classes, classId: 'c-2', section: 'B', date: '2026-12-01', isEligible: eligible });
  const ms = performance.now() - t0;
  check(`${n} students (1500-student school, ${hist.length} attendance rows): all ${n} listed`, out.students.length === n, `${out.students.length}`);
  console.log(`      built in ${ms.toFixed(1)} ms`);
}

// idempotency
let clock = 0;
const store = new IdempotencyStore<string>(1000, 3, () => clock);
store.set('a', '1'); clock = 500;
check('idempotency: remembered inside the time limit', store.get('a') === '1');
clock = 1600;
check('idempotency: forgotten after the time limit', store.get('a') === undefined);
clock = 2000; store.set('b', '1'); store.set('c', '2'); store.set('d', '3'); store.set('e', '4');
check('idempotency: keeps only the newest entries (memory stays small)', store.get('b') === undefined && store.get('e') === '4');
check('requestId cleaning', cleanRequestId('att-abc12345-xyz') === 'att-abc12345-xyz' && cleanRequestId('short') === '' && cleanRequestId('has space here') === '' && cleanRequestId(undefined) === '' && cleanRequestId('x'.repeat(81)) === '');

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
