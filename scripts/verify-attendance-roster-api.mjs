/**
 * Teacher attendance loading + saving, against a RUNNING LOCAL server (default http://localhost:3000).
 *
 *  - GET /api/attendance/roster: one request, only eligible (ACTIVE) students, teacher scope, 304-style "unchanged".
 *  - Compared with the old way (all students + attendance = 2+ requests) for 35, 50 and 100 students.
 *  - POST /api/attendance (bulk): duplicate prevention with requestId, concurrent saves, no duplicate rows.
 *
 * It creates its own test students in Class 2 / Section B (the Class Incharge section of the seeded teacher) and
 * sets them Inactive at the end (a student who has attendance cannot be deleted, by design), so they leave every
 * roster. Use a throwaway local database / data folder (`git checkout data` resets the JSON files).
 * Refuses to run against anything but localhost.
 *
 * Usage (repo root):
 *   JWT_SECRET=... NODE_ENV=development npx tsx server.ts &      # in another terminal
 *   JWT_SECRET=... node scripts/verify-attendance-roster-api.mjs
 */
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.BASE_URL || 'http://localhost:3000')) {
  console.error('Refusing to run: BASE_URL must be localhost.');
  process.exit(2);
}
import jwt from 'jsonwebtoken';
const B = process.env.BASE_URL || 'http://localhost:3000';
const sign = (p) => jwt.sign({ iat: Math.floor(Date.now() / 1000), ...p }, process.env.JWT_SECRET, { expiresIn: '1h' });
const ADMIN = { Authorization: `Bearer ${sign({ userId: 'ui-setup', role: 'SUPER_ADMIN' })}`, 'Content-Type': 'application/json' };
const j = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return { raw: t.slice(0, 200) }; } };
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); };
const api = async (path, { method = 'GET', body, headers = ADMIN } = {}) => {
  const t0 = performance.now();
  const r = await fetch(B + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { status: r.status, data, ms: performance.now() - t0, bytes: Buffer.byteLength(text) };
};
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

const CLASS_ID = 'c-2', SECTION = 'B';
// The seeded Class Incharge of Class 2 - B.
const staffList = (await api('/api/staff?limit=500')).data;
const teacherRow = (staffList.data || staffList.staff || staffList).find((s) => /class 2-b/i.test(String(s.classTeacherOf || '')) && s.status === 'ACTIVE');
if (!teacherRow) { console.error('No seeded Class Incharge of Class 2 - B found; cannot run.'); process.exit(2); }
const TEACHER = { Authorization: `Bearer ${sign({ userId: teacherRow.id, employeeId: teacherRow.employeeId, role: 'TEACHER' })}`, 'Content-Type': 'application/json' };
const PARENT = { Authorization: `Bearer ${sign({ userId: 'p-x', role: 'PARENT', linkedStudentIds: [] })}`, 'Content-Type': 'application/json' };

// A weekday that is not a holiday.
let date = null;
for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) {
  const r = await api(`/api/attendance/roster?classId=${CLASS_ID}&section=${SECTION}&date=${d}`);
  if (r.status === 200 && !r.data.holiday) { date = d; break; }
}
check('a non-holiday test date exists', !!date);

const created = [];
const addStudents = async (n) => {
  for (let i = 0; i < n; i++) {
    const k = created.length + 1;
    const r = await api('/api/students', { method: 'POST', body: { name: `Perf Student ${String(k).padStart(3, '0')}`, firstName: 'Perf', lastName: `Student ${k}`, classId: CLASS_ID, className: 'Class 2', section: SECTION, rollNumber: String(900 + k), dob: '2016-01-01', gender: 'Male', fatherName: 'Perf Father', fatherMobile: '9000000001', parentName: 'Perf Father', parentPhone: '9000000001', admissionNumber: `PERF-${Date.now()}-${k}`, status: 'ACTIVE' } });
    const id = r.data?.student?.id || r.data?.id || r.data?.data?.id;
    if (r.status >= 300 || !id) throw new Error(`could not create test student: ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
    created.push(id);
  }
};
const rosterUrl = `/api/attendance/roster?classId=${CLASS_ID}&section=${SECTION}&date=${date}`;
const legacy = async () => {
  // What the app did before: every ACTIVE student of the class (paged) + the attendance records.
  const t0 = performance.now(); let bytes = 0, reqs = 0;
  const [a, b] = await Promise.all([
    api(`/api/students?classId=${CLASS_ID}&status=ACTIVE&page=1&limit=100`, { headers: TEACHER }),
    api(`/api/attendance?classId=${CLASS_ID}&section=${SECTION}&date=${date}`, { headers: TEACHER }),
  ]);
  reqs = 2; bytes = a.bytes + b.bytes;
  return { ms: performance.now() - t0, bytes, reqs, ok: a.status === 200 && b.status === 200 };
};

try {
  // ---- access rules
  let r = await fetch(B + rosterUrl); check('roster: no token -> 401', r.status === 401);
  r = await api(rosterUrl, { headers: PARENT }); check('roster: a parent is refused (403)', r.status === 403, String(r.status));
  r = await api('/api/attendance/roster?classId=c-1&section=A&date=' + date, { headers: TEACHER });
  check('roster: a teacher gets 403 for a class where she is not Class Incharge', r.status === 403, String(r.status));
  r = await api(`/api/attendance/roster?classId=${CLASS_ID}&date=${date}`); check('roster: section is required (400)', r.status === 400);
  r = await api(`/api/attendance/roster?classId=${CLASS_ID}&section=${SECTION}&date=12-01-2026`); check('roster: bad date -> 400', r.status === 400);
  r = await api(`/api/attendance/roster?classId=nope&section=A&date=${date}`); check('roster: unknown class -> 404', r.status === 404);

  const sizes = [35, 50, 100];
  const baseline = (await api(rosterUrl, { headers: TEACHER })).data.students?.length ?? 0;
  console.log(`\n(class 2 - B already has ${baseline} active students)\n`);
  const results = [];
  for (const target of sizes) {
    await addStudents(Math.max(0, target - baseline - created.length));
    const total = baseline + created.length;
    const newRuns = [], oldRuns = [];
    let first = null;
    for (let i = 0; i < 7; i++) {
      const a = await api(rosterUrl, { headers: TEACHER });
      first = first || a;
      newRuns.push(a.ms);
      const o = await legacy(); oldRuns.push(o.ms); first.old = first.old || o;
    }
    const ok = first.status === 200 && first.data.students.length === total;
    check(`${total} students: roster returns all ${total} in ONE request`, ok, `got ${first.data.students?.length}`);
    results.push({ total, newMs: median(newRuns), oldMs: median(oldRuns), newBytes: first.bytes, oldBytes: first.old.bytes });
  }
  console.log('\nsize | new roster (1 request) | old way (2 requests) | payload new / old');
  for (const x of results) console.log(`${String(x.total).padStart(4)} | ${x.newMs.toFixed(1).padStart(8)} ms          | ${x.oldMs.toFixed(1).padStart(8)} ms         | ${(x.newBytes / 1024).toFixed(1)} KB / ${(x.oldBytes / 1024).toFixed(1)} KB`);
  console.log('(local server, same machine: measures server work + payload, not mobile network latency)\n');

  // ---- eligibility: only active students
  const roster = (await api(rosterUrl, { headers: TEACHER })).data;
  const victim = created[0];
  const up = await api(`/api/students/${victim}/status-change`, { method: 'POST', body: { status: 'INACTIVE', reason: 'Roster test', effectiveDate: date } });
  const after = (await api(rosterUrl, { headers: TEACHER })).data;
  const gone = up.status < 300 ? !after.students.some((s) => s.id === victim) : null;
  if (gone === null) console.log(`SKIP  inactive student excluded (status change refused here: ${up.status} ${JSON.stringify(up.data).slice(0, 120)})`);
  else check('an Inactive student is not on the roster', gone && after.students.length === roster.students.length - 1);
  const live = after.students;

  // ---- unchanged revision
  const again = await api(`${rosterUrl}&rev=${after.rev}`, { headers: TEACHER });
  check('roster: same rev -> {unchanged:true} with no student list', again.data.unchanged === true && !again.data.students && again.bytes < 300, `${again.bytes} bytes`);

  // ---- bulk save + duplicate prevention
  const records = live.map((s, i) => ({ studentId: s.id, studentName: s.name, rollNumber: s.rollNumber, status: i % 9 === 0 ? 'ABSENT' : 'PRESENT', remarks: '' }));
  const body = (extra = {}) => ({ classId: CLASS_ID, section: SECTION, date, records, ...extra });
  const requestId = `perf-${Date.now()}-a`;
  const s1 = await api('/api/attendance', { method: 'POST', headers: TEACHER, body: body({ requestId }) });
  check(`bulk save of ${live.length} students in one request`, s1.status === 200 && s1.data.count === live.length, `${s1.status} ${s1.data.error || ''} ${s1.ms.toFixed(0)} ms`);
  const s2 = await api('/api/attendance', { method: 'POST', headers: TEACHER, body: body({ requestId }) });
  check('same requestId again -> answered from the first save (duplicate:true)', s2.status === 200 && s2.data.duplicate === true && s2.data.count === live.length);
  const rowsFor = async () => (await api(`/api/attendance?classId=${CLASS_ID}&section=${SECTION}&date=${date}`)).data;
  const listRows = (d) => (Array.isArray(d) ? d : d.records || d.data || d.attendance || []);
  let rows = listRows(await rowsFor());
  check('exactly one row per student after save + retry', rows.length === live.length && new Set(rows.map((x) => x.studentId)).size === live.length, `${rows.length} rows`);

  // 6 concurrent saves, each with its own requestId (e.g. a double tap + a slow retry from another request)
  const burst = await Promise.all(Array.from({ length: 6 }, (_, i) => api('/api/attendance', { method: 'POST', headers: TEACHER, body: body({ requestId: `perf-${Date.now()}-b${i}` }) })));
  check('6 concurrent saves all succeed', burst.every((x) => x.status === 200), burst.map((x) => x.status).join());
  rows = listRows(await rowsFor());
  check('still exactly one row per student after 6 concurrent saves (no duplicates)', rows.length === live.length && new Set(rows.map((x) => x.studentId)).size === live.length, `${rows.length} rows`);
  // 6 concurrent saves with the SAME requestId -> one real save
  const sameId = `perf-${Date.now()}-same`;
  const burst2 = await Promise.all(Array.from({ length: 6 }, () => api('/api/attendance', { method: 'POST', headers: TEACHER, body: body({ requestId: sameId }) })));
  check('6 concurrent saves with the same requestId: 1 real save, 5 duplicates', burst2.filter((x) => x.data.duplicate).length === 5, burst2.map((x) => (x.data.duplicate ? 'dup' : 'new')).join());

  // ---- roster shows the saved marks
  const done = (await api(rosterUrl, { headers: TEACHER })).data;
  check('roster returns today\'s saved status for every student', done.attendance.length === live.length && done.attendance.filter((x) => x.status === 'ABSENT').length === records.filter((x) => x.status === 'ABSENT').length);
  check('roster rev changes after a save', done.rev !== after.rev);

  // ---- a correction by the incharge teacher (her role has attendance.edit by default) keeps one row per student
  const changed = records.map((x, i) => (i === 1 ? { ...x, status: x.status === 'PRESENT' ? 'ABSENT' : 'PRESENT' } : x));
  const corr = await api('/api/attendance', { method: 'POST', headers: TEACHER, body: body({ records: changed }) });
  rows = listRows(await rowsFor());
  check('a correction is applied and still leaves one row per student', corr.status === 200 && corr.data.isCorrection === true && rows.length === live.length && rows.find((x) => x.studentId === live[1].id)?.status === changed[1].status, `${corr.status} ${rows.length} rows`);
  const other = await api('/api/attendance', { method: 'POST', headers: TEACHER, body: { classId: 'c-1', section: 'A', date, records: [{ studentId: 'x', status: 'PRESENT' }] } });
  check('RBAC unchanged: a teacher cannot save another class (403)', other.status === 403, String(other.status));
} catch (e) {
  fail++; console.log('FAIL  ' + (e?.stack || e));
} finally {
  // Test students go Inactive, so they are on no roster any more.
  for (const id of created) { try { await api(`/api/students/${id}/status-change`, { method: 'POST', body: { status: 'INACTIVE', reason: 'Roster test cleanup', effectiveDate: date || '2026-12-01' } }); } catch {} }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
