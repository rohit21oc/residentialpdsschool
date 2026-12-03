/**
 * End-to-end check of the website's data loading (Part 2) against a LIVE server, using the real `api` service.
 *
 *   BASE_URL=http://127.0.0.1:3000 ADMIN_USER=... ADMIN_PASS=... npx tsx scripts/verify-web-login-sync.ts
 *
 * Needs a server on seeded data (see scripts/load-audit.mjs). Browser globals are minimal in-memory shims.
 */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';

// ---- browser shims (must exist before the api module is loaded)
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
(globalThis as any).localStorage = mem();
(globalThis as any).sessionStorage = mem();
(globalThis as any).window = Object.assign(globalThis, { addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, location: { origin: BASE, hostname: '127.0.0.1', protocol: 'http:', href: BASE, host: '127.0.0.1:3000', search: '', pathname: '/' } });
(globalThis as any).document = { addEventListener() {}, removeEventListener() {}, cookie: '', visibilityState: 'visible' };

// ---- record every request the service makes
const realFetch = globalThis.fetch;
const requests: string[] = [];
globalThis.fetch = ((input: any, init?: any) => {
  let url = typeof input === 'string' ? input : input.url;
  if (url.startsWith('/')) url = BASE + url;
  requests.push(url.replace(BASE, ''));
  return realFetch(url, init);
}) as any;

let fail = 0;
const check = (n: string, ok: boolean, got?: unknown) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  -> ' + JSON.stringify(got)}`); };
const jfetch = async (path: string, token: string, init: any = {}) => { const r = await realFetch(BASE + path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers || {}) } }); return { status: r.status, json: await r.json().catch(() => null) }; };

const login = await realFetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: process.env.ADMIN_USER || 'auditadmin', password: process.env.ADMIN_PASS || 'Audit#Pass12345', loginType: 'STAFF' }) }).then((r) => r.json());
const token: string = login.token;
if (!token) { console.error('login failed', login); process.exit(2); }
localStorage.setItem('pradnya_auth_token', token);
localStorage.setItem('pradnya_auth_user', JSON.stringify(login.user));

const { api } = await import('../src/services/api.ts');
const cache = () => (api as any).cache;
const heavy = () => (api as any).heavy;

// full counts straight from the server, for comparison
const truth = {
  attendance: (await jfetch('/api/attendance', token)).json.length,
  payments: (await jfetch('/api/fees/payments', token)).json.length,
  ledgers: (await jfetch('/api/fee-ledgers', token)).json.length,
  marks: (await jfetch('/api/marks', token)).json.length,
};

// ---- 1. login sync is light for staff
requests.length = 0;
await api.syncWithServer({ force: true });
const loginReqs = [...requests];
check('login sync asks for attendance with from=, never the whole table', loginReqs.some((u) => u.startsWith('/api/attendance?from=')) && !loginReqs.includes('/api/attendance'), loginReqs.filter((u) => u.includes('attendance')));
check('login sync does not ask for payments, bills or marks', !loginReqs.some((u) => /\/api\/(fees\/payments|fee-ledgers|marks)/.test(u)), loginReqs.filter((u) => /payments|ledgers|marks/.test(u)));
check('login attendance is only the last days (a small fraction of the table)', cache().attendance.length < truth.attendance / 20, `${cache().attendance.length} of ${truth.attendance}`);
check('payments / bills / marks are empty after login', cache().feePayments.length === 0 && cache().feeLedgers.length === 0 && (cache().examMarks || []).length === 0);
console.log(`      login requests: ${loginReqs.length}; attendance in browser: ${cache().attendance.length} of ${truth.attendance}`);

// ---- 2. pages load what they need when they open
requests.length = 0;
await api.ensureFeeData();
check('Fees page: all payments and bills load', cache().feePayments.length === truth.payments && cache().feeLedgers.length === truth.ledgers, `${cache().feePayments.length}/${truth.payments} ${cache().feeLedgers.length}/${truth.ledgers}`);
requests.length = 0;
await api.ensureFeeData();
check('Fees page opened again: asks only for changes (updatedSince), not everything', requests.length === 2 && requests.every((u) => u.includes('updatedSince=')), requests);
check('...and the lists are unchanged', cache().feePayments.length === truth.payments && cache().feeLedgers.length === truth.ledgers);

await api.ensureMarks();
check('Exams page: all marks load', cache().examMarks.length === truth.marks, `${cache().examMarks.length}/${truth.marks}`);
requests.length = 0;
await api.ensureMarks();
check('Exams page opened again: delta only', requests.length === 1 && requests[0].includes('updatedSince='), requests);

const sample = cache().students.find((s: any) => s.classId && s.section) || cache().students[0];
requests.length = 0;
const loaded = await api.ensureClassAttendance(sample.classId, sample.section, '2026-06-01');
const classRecords = cache().attendance.filter((a: any) => a.classId === sample.classId && String(a.section).toUpperCase() === String(sample.section).toUpperCase() && a.date >= '2026-06-01');
const expectedClass = (await jfetch(`/api/attendance?classId=${encodeURIComponent(sample.classId)}&section=${encodeURIComponent(sample.section)}&from=2026-06-01`, token)).json.length;
check('Attendance register: the class month loads (and only that class)', loaded && classRecords.length === expectedClass && cache().attendance.length < truth.attendance / 3, `${classRecords.length}/${expectedClass}, cache ${cache().attendance.length}`);

const stu = cache().students[5];
await api.ensureStudentData(stu.id);
const expStu = (await jfetch(`/api/attendance?studentId=${stu.id}`, token)).json.length;
check('Student profile: that student\'s own attendance is loaded', cache().attendance.filter((a: any) => a.studentId === stu.id).length === expStu, `${cache().attendance.filter((a: any) => a.studentId === stu.id).length}/${expStu}`);

// ---- 3. realtime events refresh as deltas
requests.length = 0;
await api.syncAttendance();
check('realtime attendance refresh uses updatedSince (not the whole table)', requests.length === 1 && requests[0].includes('updatedSince='), requests);
requests.length = 0;
await api.syncFees();
check('realtime fee refresh uses updatedSince for payments and bills', requests.some((u) => u.startsWith('/api/fees/payments') && u.includes('updatedSince=')) && requests.some((u) => u.startsWith('/api/fee-ledgers') && u.includes('updatedSince=')), requests);

// ---- 4. a re-saved register replaces records and the old ids are removed from the browser
const day = '2026-07-25';
const dayRecords = cache().attendance.filter((a: any) => a.date === day && a.classId === sample.classId && String(a.section).toUpperCase() === String(sample.section).toUpperCase());
const classStudents = cache().students.filter((s: any) => s.classId === sample.classId && String(s.section).toUpperCase() === String(sample.section).toUpperCase() && (s.status || 'ACTIVE') === 'ACTIVE');
const before = (await jfetch(`/api/attendance?classId=${encodeURIComponent(sample.classId)}&section=${encodeURIComponent(sample.section)}&date=${day}`, token)).json;
const post = await jfetch('/api/attendance', token, { method: 'POST', body: JSON.stringify({ date: day, classId: sample.classId, section: sample.section, records: classStudents.map((s: any) => ({ studentId: s.id, status: 'ABSENT' })) }) });
check('POST /api/attendance accepted (setup for the deletion check)', post.status === 200, post);
await new Promise((r) => setTimeout(r, 1200));
await api.syncAttendance();
const afterRecords = cache().attendance.filter((a: any) => a.date === day && a.classId === sample.classId && String(a.section).toUpperCase() === String(sample.section).toUpperCase());
const oldIds = new Set(before.map((r: any) => r.id));
check('after the delta, none of the replaced records is left in the browser (tombstones)', afterRecords.length > 0 && !afterRecords.some((r: any) => oldIds.has(r.id)), `${afterRecords.length} records, ${afterRecords.filter((r: any) => oldIds.has(r.id)).length} stale`);
check('...and the register shows the new status', afterRecords.every((r: any) => r.status === 'ABSENT'), afterRecords.slice(0, 2));
void dayRecords;

console.log(fail === 0 ? '\nALL WEB LOGIN-SYNC CHECKS PASSED' : `\n${fail} CHECK(S) FAILED`);
process.exit(fail ? 1 : 0);
