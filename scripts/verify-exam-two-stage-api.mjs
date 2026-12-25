/**
 * End-to-end test of the two-stage and the old examination workflows against the real server.ts, run from a temporary
 * copy with generated fixtures (the repository's data/ folder is never read or written).
 *
 *   npm run verify:exam-two-stage-api                                             # JSON / in-memory mode
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run verify:exam-two-stage-api  # empty throw-away server only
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
const student = (n, extra = {}) => ({
  id: `st-${n}`, admissionNumber: `ADM-${n}`, rollNumber: String(n), name: `Test ${n}`, classId: 'cls-1', className: 'Class 1',
  section: 'A', academicSession: '2026-2027', status: 'ACTIVE', dob: '2015-01-01', parentPhone: `900000000${n}`, ...extra,
});
const students = [
  student(1), student(2),
  student(3, { feeProfile: { feeHeads: [{ head: 'Exam Fee', category: 'EXAMINATION', frequency: 'Yearly', selected: false, amount: 0 }] } }),
  student(4, { status: 'INACTIVE' }),
];
const classes = [{ id: 'cls-1', name: 'Class 1', sections: ['A'] }];
const admin = { id: 'admin-test', username: 'admin-test', name: 'Test Admin', role: 'SUPER_ADMIN', status: 'ACTIVE', email: 'admin@example.test' };

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  → ${detail}`}`); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-two-stage-'));
for (const f of ['server.ts', 'server', 'src', 'package.json', 'tsconfig.json']) fs.cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
fs.mkdirSync(path.join(tmp, 'data'));
const write = (f, v) => fs.writeFileSync(path.join(tmp, 'data', f), JSON.stringify(v));
write('students.json', students);
write('classes.json', classes);
write('adminAccounts.json', [admin]);

const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
let server, client, db, log = '';
try {
  if (MONGO) {
    client = await MongoClient.connect(MONGO);
    db = client.db('pds_school_erp');
    if (await db.collection('students').countDocuments()) throw new Error('The test database already holds students. Use an empty throw-away server.');
    await db.collection('students').insertMany(students.map((x) => ({ ...x })));
    await db.collection('classes').insertMany(classes.map((x) => ({ ...x })));
    await db.collection('users').insertOne({ ...admin });
  }
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'server.ts'], {
    cwd: tmp,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', PORT: String(port), JWT_SECRET: SECRET, ID_CARD_QR_SECRET: SECRET, MONGODB_URI: MONGO },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => { log += d; });
  server.stderr.on('data', (d) => { log += d; });
  const BASE = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 240 && !ready && server.exitCode === null; i++) {
    try { ready = (await (await fetch(`${BASE}/api/health`)).json()).ready === true; } catch { /* not up yet */ }
    if (!ready) await new Promise((r) => setTimeout(r, 500));
  }
  if (!ready) throw new Error('Server did not become ready');

  const token = jwt.sign({ userId: admin.id, role: admin.role }, SECRET, { expiresIn: '15m' });
  const call = async (method, p, body) => {
    const r = await fetch(`${BASE}${p}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { s: r.status, j: await r.json().catch(() => null) };
  };
  const examBills = async (examId) => (await call('GET', '/api/fee-ledgers')).j;
  const billsFor = async (examId) => { const j = await examBills(); return (Array.isArray(j) ? j : j.ledgers || j.data || []).filter((l) => l.examId === examId); };
  const paper = { id: 'p1', classId: 'cls-1', className: 'Class 1', section: 'ALL', subjectId: 'sub-1', subjectName: 'Maths', date: '2027-03-02', startTime: '10:00 AM', endTime: '01:00 PM', maxMarks: 100, passMarks: 33, roomNumber: 'R1' };

  // ---- two-stage ----
  let r = await call('POST', '/api/exams/announcements', { name: 'Unit Test 3', examType: 'Unit Test', academicSession: '2026-2027', classIds: ['cls-1'], section: 'ALL', examFee: 150 });
  check('draft saved without dates', r.s === 201 && r.j.status === 'DRAFT' && r.j.startDate === '', `${r.s} ${JSON.stringify(r.j)}`);
  const id = r.j.id;
  check('saving a draft charges nothing', (await billsFor(id)).length === 0);
  check('old publish route cannot skip the preview', (await call('PUT', `/api/exams/${id}`, { status: 'PUBLISHED' })).s === 409);
  r = await call('GET', `/api/exams/${id}/announcement-preview`);
  check('preview: 2 eligible, 1 exempt, total 300', r.s === 200 && r.j.eligible.length === 2 && r.j.exempt.length === 1 && r.j.totalAmount === 300, JSON.stringify(r.j));
  check('stale preview is refused', (await call('POST', `/api/exams/${id}/announce`, { expectedCount: 5, expectedTotal: 750 })).s === 409 && (await billsFor(id)).length === 0);
  const confirm = { expectedCount: 2, expectedTotal: 300 };
  const both = await Promise.all([call('POST', `/api/exams/${id}/announce`, confirm), call('POST', `/api/exams/${id}/announce`, confirm)]);
  check('double click bills once', both.filter((x) => x.s === 200).length === 1 && (await billsFor(id)).length === 2, both.map((x) => x.s).join());
  r = await call('GET', `/api/exams/${id}/announcement-preview`);
  check('existing bills shown on re-preview', r.j.existing.length === 2 && r.j.eligible.length === 0);
  r = await call('POST', `/api/exams/${id}/announce`, { expectedCount: 0, expectedTotal: 0 });
  check('running again adds nothing', r.s === 200 && r.j.billed === 0 && (await billsFor(id)).length === 2);
  check('admit cards blocked without a schedule', (await call('PUT', `/api/exams/${id}`, { admitCardStatus: 'PUBLISHED' })).s === 409);
  check('admit card route blocked too', (await call('POST', `/api/exams/${id}/publish-admit-card`, {})).s === 409);
  r = await call('PUT', `/api/exams/${id}`, { schedule: [paper] });
  check('schedule added to the same record', r.s === 200 && r.j.id === id && r.j.startDate === '2027-03-02', JSON.stringify(r.j));
  r = await call('PUT', `/api/exams/${id}`, { schedule: [{ ...paper, date: '2027-03-05' }] });
  check('schedule edit moves the dates', r.s === 200 && r.j.endDate === '2027-03-05');
  check('schedule edits add no fee', (await billsFor(id)).length === 2);
  check('fee cannot change after announcing', (await call('PUT', `/api/exams/${id}`, { examFee: 999 })).s === 409);
  check('admit cards publish once complete', (await call('PUT', `/api/exams/${id}`, { admitCardStatus: 'PUBLISHED' })).s === 200);
  check('billed exam cannot be deleted', (await call('DELETE', `/api/exams/${id}`)).s === 409);
  r = await call('GET', '/api/exams');
  check('still exactly one exam record', r.j.filter((e) => e.name === 'Unit Test 3').length === 1);

  // A unit-test fee must not stop the yearly fee of an old-style Annual Examination.
  r = await call('POST', '/api/exams', { name: 'Annual 2027', examType: 'Annual Examination', academicSession: '2026-2027', classIds: ['cls-1'], status: 'DRAFT', startDate: '2027-03-01', endDate: '2027-03-09', schedule: [] });
  check('old create still works', r.s === 201, r.s);
  const annual = r.j.id;
  write('feeConfigurations.json', []);
  r = await call('PUT', `/api/exams/${annual}`, { status: 'PUBLISHED' });
  check('old publish still works and does not count the unit-test fee', r.s === 200 && r.j.examFeeBilling?.skipped === 0, JSON.stringify(r.j.examFeeBilling));
  check('old schedule + admit cards unchanged', (await call('PUT', `/api/exams/${annual}`, { schedule: [paper], admitCardStatus: 'PUBLISHED' })).s === 200);
  check('old delete still works', (await call('DELETE', `/api/exams/${annual}`)).s === 200);

  // Annual announcement, then an old-style annual exam: one yearly fee only.
  r = await call('POST', '/api/exams/announcements', { name: 'Final', examType: 'Annual Examination', academicSession: '2026-2027', classIds: ['cls-1'], examFee: 400 });
  const final = r.j.id;
  r = await call('POST', `/api/exams/${final}/announce`, { expectedCount: 2, expectedTotal: 800 });
  check('annual announcement bills the entered fee', r.s === 200 && r.j.billed === 2, JSON.stringify(r.j));
  r = await call('POST', '/api/exams', { name: 'Annual again', examType: 'Annual Examination', academicSession: '2026-2027', classIds: ['cls-1'], status: 'PUBLISHED', startDate: '2027-03-01', endDate: '2027-03-09' });
  check('old annual billing skips students already charged', r.j.examFeeBilling?.billed === 0 && r.j.examFeeBilling?.skipped === 3 - 1, JSON.stringify(r.j.examFeeBilling));

  if (MONGO) {
    await new Promise((res) => setTimeout(res, 800));
    check('MongoDB holds one bill per student', (await db.collection('fee_ledgers').countDocuments({ examId: id })) === 2);
    const doc = await db.collection('exams').findOne({ id });
    check('MongoDB keeps the new fields', doc?.workflow === 'TWO_STAGE' && doc?.examFee === 150 && !!doc?.announcedAt);
    await db.collection('fee_ledgers').updateOne({ id: `fl-exam-${id}-st-1` }, { $set: { status: 'PAID', paidAmount: 150 } });
    await call('POST', `/api/exams/${id}/announce`, { expectedCount: 0, expectedTotal: 0 });
    check('a paid bill is never overwritten', (await db.collection('fee_ledgers').findOne({ id: `fl-exam-${id}-st-1` }))?.paidAmount === 150);
  }
} catch (err) {
  failed++;
  console.log(`FAIL  ${err.message}\n${log.slice(-3000)}`);
} finally {
  server?.kill();
  if (db && failed === 0) await db.dropDatabase();
  await client?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed (${MONGO ? 'MongoDB' : 'in-memory'} mode)`);
process.exit(failed ? 1 : 0);
