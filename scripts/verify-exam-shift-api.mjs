/**
 * Saves examination shifts through the real server.ts and reads them back, also after a restart. Runs from a temporary
 * copy with generated records: the repository's data/ folder is never read or written.
 *
 *   npm run verify:exam-shift-api                                             # JSON / in-memory mode
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run verify:exam-shift-api  # empty throw-away server only
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import { MongoClient } from 'mongodb';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MONGO = process.env.MONGODB_TEST_URI || '';
if (MONGO && !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?(\?.*)?$/.test(MONGO)) {
  console.error('Refusing to run: MONGODB_TEST_URI must be a local server with no database name.');
  process.exit(2);
}
const SECRET = crypto.randomBytes(32).toString('hex');
const students = [{ id: 'st-1', admissionNumber: 'ADM-1', rollNumber: '1', name: 'Test 1', classId: 'cls-1', className: 'Class 1', section: 'A', academicSession: '2026-2027', status: 'ACTIVE', dob: '2015-01-01', parentPhone: '9000000001' }];
const classes = [{ id: 'cls-1', name: 'Class 1', sections: ['A'] }];
const admin = { id: 'admin-test', username: 'admin-test', name: 'Test Admin', role: 'SUPER_ADMIN', status: 'ACTIVE', email: 'admin@example.test' };
const paper = (n, extra = {}) => ({ id: `p${n}`, classId: 'cls-1', className: 'Class 1', section: 'ALL', subjectId: `sub-${n}`, subjectName: `Subject ${n}`, date: `2027-03-0${n}`, startTime: '09:15 AM', endTime: '11:45 AM', maxMarks: 100, passMarks: 33, roomNumber: 'R1', ...extra });
// An exam exactly as saved before shifts existed.
const oldExam = { id: 'ex-old', name: 'Old Exam', title: 'Old Exam', examType: 'Unit Test', academicSession: '2026-2027', startDate: '2027-03-01', endDate: '2027-03-09', classIds: ['cls-1'], section: 'ALL', status: 'PUBLISHED', admitCardStatus: 'PUBLISHED', resultsStatus: 'DRAFT', isApprovedByPrincipal: false, schedule: [paper(1)] };

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  → ${detail}`}`); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-shift-'));
for (const f of ['server.ts', 'server', 'src', 'package.json', 'tsconfig.json']) fs.cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
fs.mkdirSync(path.join(tmp, 'data'));
const write = (f, v) => fs.writeFileSync(path.join(tmp, 'data', f), JSON.stringify(v));
write('students.json', students);
write('classes.json', classes);
write('adminAccounts.json', [admin]);
write('exams.json', [oldExam]);

const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const BASE = `http://127.0.0.1:${port}`;
let server, client, db;
async function start() {
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'server.ts'], {
    cwd: tmp,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', PORT: String(port), JWT_SECRET: SECRET, ID_CARD_QR_SECRET: SECRET, MONGODB_URI: MONGO },
    stdio: 'ignore',
  });
  for (let i = 0; i < 240 && server.exitCode === null; i++) {
    try { if ((await (await fetch(`${BASE}/api/health`)).json()).ready === true) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server did not become ready');
}
const stop = () => new Promise((res) => { if (server.exitCode !== null) return res(); server.once('exit', res); server.kill(); });

try {
  if (MONGO) {
    client = await MongoClient.connect(MONGO);
    db = client.db('pds_school_erp');
    if (await db.collection('students').countDocuments()) throw new Error('The test database already holds students. Use an empty throw-away server.');
    await db.collection('students').insertMany(students.map((x) => ({ ...x })));
    await db.collection('classes').insertMany(classes.map((x) => ({ ...x })));
    await db.collection('users').insertOne({ ...admin });
    await db.collection('exams').insertOne({ ...oldExam });
  }
  await start();
  const token = jwt.sign({ userId: admin.id, role: admin.role }, SECRET, { expiresIn: '15m' });
  const call = async (method, p, body) => {
    const r = await fetch(`${BASE}${p}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { s: r.status, j: await r.json().catch(() => null) };
  };
  const find = async (id) => (await call('GET', '/api/exams')).j.find((e) => e.id === id);
  const timing = (e) => (e?.schedule || []).map((p) => `${p.shift || '-'}|${p.startTime}|${p.endTime}`).join(' ; ');

  const before = await find('ex-old');
  check('older exam loads with its timing and no shift', timing(before) === '-|09:15 AM|11:45 AM', timing(before));
  let r = await call('PUT', '/api/exams/ex-old', { instructions: 'Edited' });
  check('editing an older exam adds no shift', r.s === 200 && timing(await find('ex-old')) === '-|09:15 AM|11:45 AM', `${r.s} ${JSON.stringify(r.j)}`);

  const schedule = [
    paper(1, { shift: 'Morning', startTime: '09:00 AM', endTime: '12:00 PM' }),
    paper(2, { shift: 'Afternoon', startTime: '01:30 PM', endTime: '04:30 PM' }),
    paper(3, { shift: 'Evening Practical', startTime: '05:00 PM', endTime: '06:00 PM' }),
  ];
  r = await call('POST', '/api/exams', { name: 'Shift Exam', examType: 'Unit Test', academicSession: '2026-2027', startDate: '2027-03-01', endDate: '2027-03-09', classIds: ['cls-1'], section: 'ALL', status: 'PUBLISHED', schedule });
  check('exam with Morning, Afternoon and a custom shift is created', r.s === 201, `${r.s} ${JSON.stringify(r.j)}`);
  const id = r.j.id;
  const saved = 'Morning|09:00 AM|12:00 PM ; Afternoon|01:30 PM|04:30 PM ; Evening Practical|05:00 PM|06:00 PM';
  check('retrieval returns each paper’s shift and timing', timing(await find(id)) === saved, timing(await find(id)));

  const changed = schedule.map((p) => (p.shift === 'Afternoon' ? { ...p, startTime: '02:00 PM' } : p));
  r = await call('PUT', `/api/exams/${id}`, { schedule: changed });
  const updated = saved.replace('01:30 PM', '02:00 PM');
  check('a changed shift timing is saved', r.s === 200 && timing(await find(id)) === updated, `${r.s} ${timing(await find(id))}`);
  r = await call('PUT', `/api/exams/${id}`, { schedule: [paper(1, { shift: 'x'.repeat(41) })] });
  check('invalid shift is refused and nothing changes', r.s === 400 && timing(await find(id)) === updated, `${r.s}`);

  // Wait for the write to reach storage, then restart.
  for (let i = 0; i < 60; i++) {
    const text = MONGO ? JSON.stringify(await db.collection('exams').findOne({ id })) : fs.readFileSync(path.join(tmp, 'data', 'exams.json'), 'utf8');
    if (text.includes('02:00 PM')) break;
    await new Promise((res) => setTimeout(res, 500));
  }
  await stop();
  await start();
  check('shift and timing survive a server restart', timing(await find(id)) === updated, timing(await find(id)));
  check('older exam is still unchanged', timing(await find('ex-old')) === '-|09:15 AM|11:45 AM');
} catch (err) {
  check('test run completed', false, err.message);
} finally {
  if (server) await stop();
  if (db && failed === 0) await db.dropDatabase();
  await client?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed (${MONGO ? 'MongoDB' : 'in-memory'} mode)`);
process.exit(failed ? 1 : 0);
