/**
 * Parent Messages: which teachers a parent sees, per class + section.
 * Starts the REAL server (no MongoDB) in a temporary folder with its own fixture data, then calls
 * GET /api/parent-chat/contacts as parents. The repository's data/ folder is never touched.
 *
 * Usage: npx tsx scripts/verify-parent-section-teachers.ts
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parent-teachers-'));
fs.mkdirSync(path.join(dir, 'data'));
const write = (name: string, value: unknown) => fs.writeFileSync(path.join(dir, 'data', `${name}.json`), JSON.stringify(value));

const SESSION = '2026-2027';
const sections = (names: string[], incharge: Record<string, string> = {}) =>
  names.map((n) => ({ id: `sec-${n}`, name: n, maxCapacity: 40, status: 'ACTIVE', classTeacherId: incharge[n] }));
const cls = (id: string, name: string, names: string[], extra: any = {}) =>
  ({ id, name, numericOrder: 1, sections: names, status: 'ACTIVE', academicSession: SESSION, ...extra });

const classes = [
  cls('c-8', 'Class 8', ['A', 'B'], { detailedSections: sections(['A', 'B'], { A: 't-ct8a' }) }),
  cls('c-9', 'Class 9', ['A'], { detailedSections: sections(['A']) }),
  cls('c-pre', 'Pre-Nursery', ['A', 'B'], { detailedSections: sections(['A', 'B']) }),
  cls('c-7', 'Class 7', ['A'], { detailedSections: sections(['A'], { A: 't-gone' }) }),
  // Older class record: plain section list, only a class-level incharge id.
  cls('c-6', 'Class 6', ['A', 'B'], { classTeacherId: 't-ct6a' }),
];
const subjects = [['s-math', 'Mathematics'], ['s-sci', 'Science'], ['s-eng', 'English'], ['s-hin', 'Hindi']].map(([id, name]) => ({
  id, name, code: id, type: 'CORE', status: 'ACTIVE', classIds: classes.map((c) => c.id),
}));

const staffMember = (id: string, name: string, extra: any = {}) => ({
  id, employeeId: `E-${id}`, name, role: 'TEACHER', systemRole: 'TEACHER', designation: 'Teacher', status: 'ACTIVE',
  accountStatus: 'ACTIVE', phone: '', assignedClasses: [], assignedSubjects: [], subjectExpertise: [], ...extra,
});
/** "Classes Qualified to Teach" as the staff form saves it, with the sections picked for each class. */
const picked = (chosen: Record<string, string[]>, subject: string) => ({
  qualifiedClasses: Object.keys(chosen),
  qualifiedClassSections: Object.entries(chosen).map(([className, s]) => ({ className, sections: s })),
  subjectExpertise: [subject],
});

const staff = [
  staffMember('t-ct8a', 'Incharge EightA', { classTeacherOf: 'Class 8-A', assignedClasses: ['Class 8-A'] }),
  staffMember('t-math', 'Maths Picked', picked({ 'Class 8': ['A'], 'Class 9': ['A'] }, 'Mathematics')),
  staffMember('t-eng', 'English Picked', picked({ 'Class 8': ['A', 'B'] }, 'English')),
  staffMember('t-hin', 'Hindi PickedB', picked({ 'Class 8': ['B'], 'Class 9': ['A'] }, 'Hindi')),
  staffMember('t-sci', 'Science Timetable'),
  staffMember('t-legacy', 'Legacy Qualified', { qualifiedClasses: ['Class 8', 'Class 7'], subjectExpertise: ['Science'] }),
  staffMember('t-off', 'Resigned Picked', { ...picked({ 'Class 8': ['A'] }, 'Science'), status: 'RESIGNED' }),
  staffMember('t-gone', 'Resigned Incharge', { status: 'INACTIVE', classTeacherOf: 'Class 7-A' }),
  staffMember('t-pre', 'PreNursery Incharge', { classTeacherOf: 'Pre-Nursery-A', assignedClasses: ['Pre-Nursery-A'] }),
  staffMember('t-preb', 'PreNursery SubjectB', { assignedClasses: ['Pre-Nursery-B'] }),
  staffMember('t-ct6a', 'Incharge SixA', { classTeacherOf: 'Class 6-A', assignedClasses: ['Class 6-A'] }),
  staffMember('t-six', 'Six Both', picked({ 'Class 6': ['A', 'B'] }, 'Hindi')),
  staffMember('t-vp', 'Vice Principal Teaches', { role: 'VICE_PRINCIPAL', systemRole: 'VICE_PRINCIPAL', designation: 'Vice Principal' }),
  staffMember('t-old', 'Last Session Only'),
  staffMember('t-noemp', 'No Employee Id', { employeeId: undefined }),
];
const slot = (id: string, classId: string, section: string, teacherId: string, subject: string, session = SESSION) => ({
  id, classId, className: classes.find((c) => c.id === classId)!.name, section, teacherId, teacherName: teacherId,
  subjectId: subject, subjectName: subjects.find((s) => s.id === subject)!.name, dayOfWeek: 'Monday', periodNumber: 1,
  startTime: '08:00', endTime: '08:40', academicSession: session,
});
const timetable = [
  slot('tt1', 'c-8', 'A', 't-sci', 's-sci'),
  slot('tt2', 'c-8', 'A', 't-math', 's-math'), // same teacher through two sources: must appear once
  slot('tt3', 'c-8', 'B', 't-vp', 's-sci'),
  slot('tt4', 'c-8', 'A', 't-old', 's-hin', '2025-2026'),
];
const student = (id: string, classId: string, section: string, phone: string) => ({
  id, name: id, admissionNumber: `ADM-${id}`, rollNumber: '1', classId, className: classes.find((c) => c.id === classId)!.name,
  section, status: 'ACTIVE', academicSession: SESSION, parentName: `${id} parent`, parentPhone: phone, fatherMobile: phone,
});
const students = [
  student('p8a1', 'c-8', 'A', '9000000001'), student('p8a2', 'c-8', 'A', '9000000002'), student('p8b', 'c-8', 'B', '9000000003'),
  student('p9a', 'c-9', 'A', '9000000004'), student('ppra', 'c-pre', 'A', '9000000005'), student('pprb', 'c-pre', 'B', '9000000006'),
  student('p7a', 'c-7', 'A', '9000000007'), student('p6a', 'c-6', 'A', '9000000008'), student('p6b', 'c-6', 'B', '9000000009'),
];
write('classes', classes);
write('subjects', subjects);
write('staff', staff);
write('timetable', timetable);
write('students', students);
write('schoolSettings', { schoolName: 'Test School', currentAcademicSession: SESSION });

const port = await new Promise<number>((resolve) => {
  const s = net.createServer().listen(0, () => {
    const p = (s.address() as net.AddressInfo).port;
    s.close(() => resolve(p));
  });
});
const secret = 'parent-section-teachers-test-secret-0123456789';
let log = '';
const server = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), path.join(repo, 'server.ts')], {
  cwd: dir,
  env: { ...process.env, NODE_ENV: 'production', PORT: String(port), JWT_SECRET: secret, MONGODB_URI: '' },
});
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  → ${detail}`}`);
};

const teachersOf = async (studentId: string) => {
  const s = students.find((x) => x.id === studentId)!;
  const token = jwt.sign({ userId: `parent-${s.parentPhone}`, role: 'PARENT', linkedStudentIds: [s.id] }, secret, { expiresIn: '1h' });
  const r = await fetch(`http://127.0.0.1:${port}/api/parent-chat/contacts?studentId=${s.id}`, { headers: { Authorization: `Bearer ${token}` } });
  const body: any = await r.json();
  if (!r.ok) throw new Error(`${studentId}: HTTP ${r.status} ${body.error}`);
  return body.data.filter((c: any) => c.group === 'TEACHER') as Array<{ staffId: string; title: string }>;
};
const expectTeachers = async (label: string, studentId: string, expected: string[]) => {
  const got = (await teachersOf(studentId)).map((c) => c.staffId).sort();
  check(label, got.join() === [...expected].sort().join(), `got [${got}]`);
};

try {
  const deadline = Date.now() + 90_000;
  while (!log.includes('Persistent storage ready')) {
    if (server.exitCode !== null || Date.now() > deadline) throw new Error(`Server did not start:\n${log}`);
    await new Promise((r) => setTimeout(r, 100));
  }

  await expectTeachers('8-A: incharge, picked-section and timetable teachers', 'p8a1', ['t-ct8a', 't-math', 't-eng', 't-sci']);
  await expectTeachers('8-A: a second parent sees the same teachers', 'p8a2', ['t-ct8a', 't-math', 't-eng', 't-sci']);
  await expectTeachers('8-B: only 8-B teachers, incl. a Vice Principal on the timetable', 'p8b', ['t-eng', 't-hin', 't-vp']);
  await expectTeachers('9-A: class with only picked sections', 'p9a', ['t-math', 't-hin']);
  await expectTeachers('Pre-Nursery-A: hyphenated class name', 'ppra', ['t-pre']);
  await expectTeachers('Pre-Nursery-B: hyphenated class name', 'pprb', ['t-preb']);
  await expectTeachers('7-A: resigned incharge does not block the older qualified teacher', 'p7a', ['t-legacy']);
  await expectTeachers('6-A: class-level incharge', 'p6a', ['t-ct6a', 't-six']);
  await expectTeachers('6-B: the 6-A incharge is not listed', 'p6b', ['t-six']);

  const eightA = await teachersOf('p8a1');
  check('No duplicate profiles', new Set(eightA.map((c) => c.staffId)).size === eightA.length);
  check('Class teacher is listed first', eightA[0]?.staffId === 't-ct8a' && eightA[0]?.title === 'Class teacher', JSON.stringify(eightA[0]));
  check('Subject teacher is titled by subject', eightA.find((c) => c.staffId === 't-eng')?.title === 'English teacher', JSON.stringify(eightA));
} catch (e: any) {
  check('test run', false, e?.message || String(e));
} finally {
  server.kill('SIGKILL');
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll parent section-teacher checks passed.');
process.exit(failures ? 1 : 0);
