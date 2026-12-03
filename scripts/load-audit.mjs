/**
 * Load audit for the school ERP: fills a TEST MongoDB with school-sized data and measures what a login costs.
 * SAFE BY DESIGN: `seed` refuses any database that is not on localhost; `measure` refuses any server that is not on
 * localhost (it forges an admin token with JWT_SECRET, so use a test server and a throw-away secret).
 *
 *   1. start a local MongoDB, run the server once against it (MONGODB_URI=mongodb://127.0.0.1:27018) so it seeds the
 *      base data, stop it
 *   2. MONGODB_URI=mongodb://127.0.0.1:27018 node scripts/load-audit.mjs seed
 *   3. start the server again (same MONGODB_URI, JWT_SECRET=<test secret>)
 *   4. JWT_SECRET=<test secret> node scripts/load-audit.mjs measure [--idle]
 *
 * It measures: time and size of each login-sync endpoint, the whole login download, how long the LAST of 1 / 10 /
 * 30 people logging in at the same moment waits, and (with --idle) the freezes caused by the periodic fee engine
 * and attendance reload. Run it before and after a fix and compare the numbers.
 */
import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';

const mode = process.argv[2];
const idle = process.argv.includes('--idle');
const isLocal = (h) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(h);

if (mode === 'seed') {
  const { MongoClient } = await import('mongodb');
  const uri = process.env.MONGODB_URI || '';
  const host = (uri.match(/@?([^/@:,]+)(:\d+)?(\/|$|\?)/g) || [''])[0];
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(uri)) { console.error('Refusing to seed: MONGODB_URI must be mongodb://127.0.0.1 or localhost (a throw-away test database).'); process.exit(2); }
  const J = (f) => JSON.parse(fs.readFileSync(`data/${f}.json`, 'utf8'));
  const stT = J('students'), ledT = J('feeLedgers'), payT = J('feePayments'), attT = J('attendance'), markT = J('examMarks'), classes = J('classes'), exams = J('exams');
  const c = await MongoClient.connect(uri); const db = c.db('pds_school_erp');
  const clean = (o) => { const { _id, ...r } = o; return structuredClone(r); };
  const cls = classes.filter((x) => (x.sections || []).length);
  const students = Array.from({ length: 805 }, (_, k) => { const i = k + 1; const kl = cls[i % cls.length]; const sec = kl.sections[i % kl.sections.length]; const s = clean(stT[i % stT.length]);
    return Object.assign(s, { id: `bs-${i}`, admissionNumber: `BS${10000 + i}`, registrationNumber: `BSREG${i}`, rollNumber: String(i % 40 + 1), name: `Load Student ${i}`, classId: kl.id, className: kl.name, section: sec, status: 'ACTIVE', academicSession: '2026-2027' }); });
  const ledgers = [], payments = [], attendance = [], marks = [];
  students.forEach((s, i) => { for (let m = 0; m < 10; m++) { const paid = m < 6; const l = Object.assign(clean(ledT[(i + m) % ledT.length]), { id: `bl-${i}-${m}`, studentId: s.id, studentName: s.name, admissionNumber: s.admissionNumber, classId: s.classId, className: s.className, section: s.section, academicSession: '2026-2027', month: m + 4, status: paid ? 'PAID' : 'PENDING', paidAmount: paid ? 1500 : 0, pendingAmount: paid ? 0 : 1500, total: 1500, totalAmount: 1500 }); ledgers.push(l);
    if (paid) payments.push(Object.assign(clean(payT[0]), { id: `bp-${i}-${m}`, studentId: s.id, ledgerId: l.id, amount: 1500, studentName: s.name, admissionNumber: s.admissionNumber })); } });
  const days = []; for (let d = new Date('2026-04-01'); days.length < 100; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0) days.push(d.toISOString().slice(0, 10));
  students.forEach((s, i) => days.forEach((dt, d) => attendance.push(Object.assign(clean(attT[0]), { id: `ba-${i}-${d}`, studentId: s.id, classId: s.classId, className: s.className, section: s.section, date: dt, status: (i * 7 + d) % 10 === 0 ? 'ABSENT' : 'PRESENT' }))));
  students.forEach((s, i) => ['math', 'eng', 'sci', 'hin', 'sst'].forEach((sub) => exams.slice(0, 3).forEach((ex, e) => marks.push(Object.assign(clean(markT[0]), { id: `bm-${i}-${sub}-${e}`, studentId: s.id, examId: ex.id, subjectId: sub, subject: sub, marks: 40 + (i % 50), classId: s.classId, section: s.section })))));
  for (const [name, docs, prefix] of [['students', students, /^bs-/], ['fee_ledgers', ledgers, /^bl-/], ['fee_payments', payments, /^bp-/], ['attendance', attendance, /^ba-/], ['exam_marks', marks, /^bm-/]]) {
    await db.collection(name).deleteMany({ id: prefix });
    for (let i = 0; i < docs.length; i += 5000) await db.collection(name).insertMany(docs.slice(i, i + 5000), { ordered: false });
    console.log(name.padEnd(13), 'inserted', docs.length);
  }
  await c.close(); process.exit(0);
}

if (mode !== 'measure') { console.error('usage: node scripts/load-audit.mjs seed | measure [--idle]'); process.exit(1); }
const BASE = new URL(process.env.BASE || 'http://localhost:3000');
if (!isLocal(BASE.hostname)) { console.error('Refusing to measure: BASE must be a localhost test server.'); process.exit(2); }
const { default: jwt } = await import('jsonwebtoken');
const token = jwt.sign({ userId: 'ui-setup', role: 'SUPER_ADMIN', iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const get = (path, agent) => new Promise((resolve) => { const t0 = performance.now(); let wire = 0; const ch = [];
  http.get({ host: BASE.hostname, port: BASE.port || 80, path, agent, headers: { Authorization: `Bearer ${token}`, 'Accept-Encoding': 'gzip' } }, (res) => { res.on('data', (d) => { wire += d.length; ch.push(d); });
    res.on('end', () => { const b = Buffer.concat(ch); let raw = b; try { if (res.headers['content-encoding'] === 'gzip') raw = zlib.gunzipSync(b); } catch {} resolve({ path, status: res.statusCode, ms: performance.now() - t0, wire, raw: raw.length }); }); }).on('error', () => resolve({ path, status: 0, ms: performance.now() - t0, wire: 0, raw: 0 })); });
const SYNC = ['/api/settings','/api/students?limit=2000','/api/teachers','/api/classes','/api/subjects','/api/timetables','/api/timetables/periods','/api/attendance','/api/staff-attendance','/api/fees/structures','/api/fees/payments','/api/exams','/api/marks','/api/homework','/api/notices','/api/study-materials','/api/hostels','/api/transport','/api/fee-configurations','/api/transport-slabs','/api/fee-ledgers','/api/staff-leaves','/api/staff-payroll','/api/audit-logs?limit=500','/api/admin/accounts','/api/holidays'];
// --scoped = what the website's login sync asks for since Part 2 (staff): attendance from yesterday only, no fee
// payments / bills / marks (they load when the Fees and Exams pages open; the Dashboard uses the server summary).
// SCOPE_FROM overrides the date: set it to a seeded day to get a realistic "one day of attendance" payload.
const scoped = process.argv.includes('--scoped');
if (scoped) {
  const now = new Date();
  const from = process.env.SCOPE_FROM || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  for (let i = SYNC.length - 1; i >= 0; i--) {
    if (SYNC[i] === '/api/attendance') SYNC[i] = `/api/attendance?from=${from}`;
    else if (['/api/fees/payments', '/api/fee-ledgers', '/api/marks'].includes(SYNC[i])) SYNC.splice(i, 1);
  }
  console.log(`(scoped login sync: attendance from ${from}; no payments / bills / marks)`);
}
const PAGES = ['/api/dashboard/summary?academicSession=2026-2027', '/api/reports?academicSession=2026-2027'];
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const kb = (n) => (n / 1024).toFixed(0).padStart(8) + ' KB';
console.log('endpoint'.padEnd(46) + 'HTTP  median ms     raw JSON   gzip(wire)');
const rows = []; let seen;
for (const p of [...SYNC, ...PAGES]) { await get(p); const rs = []; for (let i = 0; i < 3; i++) rs.push(await get(p)); rows.push({ ...rs[0], ms: med(rs.map((r) => r.ms)) }); }
rows.sort((a, b) => b.ms - a.ms).slice(0, 10).forEach((r) => console.log(r.path.slice(0, 45).padEnd(46) + String(r.status).padEnd(6) + r.ms.toFixed(0).padStart(7) + kb(r.raw) + kb(r.wire)));
const tot = rows.filter((r) => SYNC.includes(r.path)).reduce((a, r) => ({ raw: a.raw + r.raw, wire: a.wire + r.wire }), { raw: 0, wire: 0 });
console.log(`LOGIN DOWNLOAD: raw JSON ${(tot.raw / 1048576).toFixed(1)} MB, gzip on the wire ${(tot.wire / 1048576).toFixed(1)} MB (the browser must parse the raw size)`);
const user = async () => { const ag = new http.Agent({ keepAlive: true, maxSockets: 6 }); const t0 = performance.now(); await Promise.all(SYNC.map((p) => get(p, ag))); ag.destroy(); return performance.now() - t0; };
await user();
for (const n of [1, 10, 30]) { const times = (await Promise.all(Array.from({ length: n }, user))).sort((a, b) => a - b); console.log(`${String(n).padStart(2)} people log in together: median ${(med(times) / 1000).toFixed(1)} s, LAST waits ${(times[n - 1] / 1000).toFixed(1)} s`); }
if (idle) {
  const withPing = async (label, path) => { const lat = []; let run = true; const pr = (async () => { while (run) { const t = performance.now(); await get('/api/health'); lat.push(performance.now() - t); await new Promise((r) => setTimeout(r, 40)); } })(); const r = await get(path); run = false; await pr; console.log(`${label.padEnd(54)} request ${r.ms.toFixed(0).padStart(5)} ms | everybody else frozen up to ${Math.max(...lat).toFixed(0)} ms`); };
  console.log('waiting 66 s for the 60 s / 15 s throttles to expire...'); await new Promise((r) => setTimeout(r, 66000));
  await withPing('first /api/fee-ledgers after idle (fee engine)', '/api/fee-ledgers');
  await withPing('first /api/attendance after idle (full reload)', '/api/attendance');
}
process.exit(0);
