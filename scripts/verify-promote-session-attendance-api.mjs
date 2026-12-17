/**
 * Promote Class session validation + session-aware attendance, against a RUNNING LOCAL server
 * (default http://localhost:3000). Refuses to run against anything but localhost.
 *
 *  - POST /api/students/promote refuses a session that is not created in Academics (and an empty one).
 *  - A promoted student leaves the current session's register: GET /api/attendance/roster, save and summary.
 *  - The student's attendance history is untouched.
 *
 * It creates its own test student (Class 1 / Section B) and leaves it in the next session; use a throwaway
 * local database / data folder (`git checkout data` resets the JSON files).
 *
 * Usage (repo root):
 *   JWT_SECRET=... NODE_ENV=development npx tsx server.ts &      # in another terminal
 *   JWT_SECRET=... node scripts/verify-promote-session-attendance-api.mjs
 */
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.BASE_URL || 'http://localhost:3000')) {
  console.error('Refusing to run: BASE_URL must be localhost.');
  process.exit(2);
}
import jwt from 'jsonwebtoken';
const B = process.env.BASE_URL || 'http://localhost:3000';
const sign = (p) => jwt.sign({ iat: Math.floor(Date.now() / 1000), ...p }, process.env.JWT_SECRET || 'residential_pds_sheohar_jwt_production_secret_key_2026', { expiresIn: '1h' });
const ADMIN = { Authorization: `Bearer ${sign({ userId: 'ui-setup', role: 'SUPER_ADMIN' })}`, 'Content-Type': 'application/json' };
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? '  — ' + d : ''}`); };
const api = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(B + path, { method, headers: ADMIN, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { status: r.status, data };
};

const FROM = { id: 'c-1', name: 'Class 1' };
const TO = { id: 'c-2', name: 'Class 2' };
const SECTION = 'B';

// ---- sessions that exist in Academics (nothing is assumed: the next one is created if the school has none)
let sessions = (await api('/api/academic-sessions')).data;
const settings = (await api('/api/settings')).data;
const current = settings.currentAcademicSession || sessions.find((s) => s.status === 'ACTIVE')?.name;
check('an active session exists', !!current, JSON.stringify(current));
const startYear = (n) => Number(String(n).match(/(\d{4})/)?.[1]);
let next = sessions.find((s) => startYear(s.name) === startYear(current) + 1);
if (!next) {
  const y = startYear(current) + 1;
  const made = await api('/api/academic-sessions', { method: 'POST', body: { name: `${y}-${y + 1}`, startDate: `${y}-04-01`, endDate: `${y + 1}-03-31`, status: 'INACTIVE' } });
  check('test setup: next session created through Academics', made.status === 200, JSON.stringify(made.data));
  next = made.data;
}
const NEXT = next.name;

// ---- a test student in the current session
const stamp = Date.now();
const created = await api('/api/students', {
  method: 'POST',
  body: { name: `Promo Check ${stamp}`, firstName: 'Promo', lastName: `Check ${stamp}`, classId: FROM.id, className: FROM.name, section: SECTION, rollNumber: String(800 + (stamp % 99)), dob: '2018-01-01', gender: 'Male', fatherName: 'Promo Father', fatherMobile: '9000000002', parentName: 'Promo Father', parentPhone: '9000000002', admissionNumber: `PROMO-${stamp}`, status: 'ACTIVE' },
});
const sid = created.data?.student?.id || created.data?.id || created.data?.data?.id;
check('test student created in the current session', created.status < 300 && !!sid, `${created.status} ${JSON.stringify(created.data).slice(0, 160)}`);
if (!sid) process.exit(1);

// ---- a school day to mark (not a holiday, not in the future)
let date = null;
for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-11-30']) {
  const r = await api(`/api/attendance/roster?classId=${FROM.id}&section=${SECTION}&date=${d}`);
  if (r.status === 200 && !r.data.holiday) { date = d; break; }
}
check('a non-holiday test date exists', !!date);

const rosterIds = async (cls, q = '') => {
  const r = await api(`/api/attendance/roster?classId=${cls.id}&section=${SECTION}&date=${date}${q}`);
  return { r, ids: (r.data.students || []).map((s) => s.id) };
};

try {
  // ---- before promotion: the student is on Class 1-B's register and has a saved mark (history)
  let reg = await rosterIds(FROM);
  check('before promotion: student is on the Class 1-B register', reg.ids.includes(sid));
  check('roster reports the active session and counts', reg.r.data.academicSession === current && reg.r.data.counts?.total === reg.ids.length, JSON.stringify(reg.r.data.counts));
  const mark = await api('/api/attendance', { method: 'POST', body: { date, classId: FROM.id, section: SECTION, records: [{ studentId: sid, status: 'PRESENT' }] } });
  check('attendance saved before promotion', mark.status === 200 && mark.data.success !== false, `${mark.status} ${JSON.stringify(mark.data).slice(0, 160)}`);

  // ---- promote: the session must come from Academics
  const promote = (targetSession) => api('/api/students/promote', { method: 'POST', body: { studentIds: [sid], toClassId: TO.id, toSection: 'SAME', targetSession, chargeBooksFee: false } });
  let p = await promote('2099-2100');
  check('promote: a session not created in Academics is refused (400)', p.status === 400 && p.data.code === 'INVALID_SESSION', `${p.status} ${JSON.stringify(p.data).slice(0, 160)}`);
  p = await promote('');
  check('promote: an empty session is refused (400)', p.status === 400, String(p.status));
  p = await promote(`${startYear(current) - 1}-${startYear(current)}`);
  check('promote: a past session is refused (400)', p.status === 400, `${p.status} ${JSON.stringify(p.data).slice(0, 120)}`);
  reg = await rosterIds(FROM);
  check('refused promotions changed nothing (student still on Class 1-B)', reg.ids.includes(sid));

  p = await promote(NEXT);
  check(`promote into ${NEXT} (created in Academics) succeeds`, p.status === 200 && p.data.promoted?.length === 1 && p.data.session === NEXT, `${p.status} ${JSON.stringify(p.data).slice(0, 200)}`);

  // ---- after promotion: not on the current session's register, anywhere
  reg = await rosterIds(TO);
  check('after promotion: NOT on the Class 2-B register of the current session', !reg.ids.includes(sid));
  check('after promotion: roster counts match the list', reg.r.data.counts.total === reg.ids.length);
  reg = await rosterIds(FROM);
  check('after promotion: NOT on the Class 1-B register either', !reg.ids.includes(sid));
  reg = await rosterIds(TO, `&academicSession=${encodeURIComponent(NEXT)}`);
  check(`after promotion: listed on the ${NEXT} register`, reg.ids.includes(sid));
  const bad = await api(`/api/attendance/roster?classId=${TO.id}&section=${SECTION}&date=${date}&academicSession=2099-2100`);
  check('roster: unknown session -> 400', bad.status === 400);

  const blocked = await api('/api/attendance', { method: 'POST', body: { date, classId: TO.id, section: SECTION, records: [{ studentId: sid, status: 'PRESENT' }] } });
  check('save: attendance for a student enrolled in a later session is refused (400)', blocked.status === 400, `${blocked.status} ${JSON.stringify(blocked.data).slice(0, 160)}`);

  // ---- history preserved
  const hist = await api(`/api/attendance?studentId=${sid}&date=${date}`);
  const rows = Array.isArray(hist.data) ? hist.data : hist.data.data || [];
  check('history: the mark saved before promotion is still returned', hist.status === 200 && rows.some((a) => a.studentId === sid && a.status === 'PRESENT' && a.date === date), JSON.stringify(hist.data).slice(0, 160));
  const sum = await api(`/api/attendance/summary?from=${date}&to=${date}`);
  check('summary: still counts the pre-promotion mark (class attended)', sum.status === 200 && sum.data.perStudent?.[sid]?.present === 1, JSON.stringify(sum.data.perStudent?.[sid]));
  check('summary: reports its session', sum.data.academicSession === current);
  const sumBad = await api('/api/attendance/summary?academicSession=2099-2100');
  check('summary: unknown session -> 400', sumBad.status === 400);
} catch (e) {
  fail++;
  console.error('Test error:', e);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
