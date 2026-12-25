/**
 * Enable-Exam-Fee script + exam announcement, end to end against the real server.ts and a throw-away MongoDB,
 * run from a temporary copy (the repository's data/ folder is never read or written).
 *
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run verify:exam-fee-enable
 */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MONGO = process.env.MONGODB_TEST_URI || '';
if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?(\?.*)?$/.test(MONGO)) {
  console.error('Set MONGODB_TEST_URI to an empty local throw-away server (no database name).');
  process.exit(2);
}
const SECRET = crypto.randomBytes(32).toString('hex');
const PASSWORD = `T!${crypto.randomBytes(9).toString('base64url')}9a`;
const head = (selected) => ({ id: 'head-exam', head: 'Exam Fee', category: 'EXAMINATION', frequency: 'Yearly', selected, amount: 1000 });
const student = (n, selected, extra = {}) => ({
  id: `st-${n}`, admissionNumber: `ADM-${n}`, registrationNumber: `REG-${n}`, rollNumber: String(n), name: `Test ${n}`,
  classId: 'cls-1', className: 'Class 1', section: 'A', academicSession: '2026-2027', status: 'ACTIVE', dob: '2015-01-01',
  parentPhone: `900000000${n}`, feeProfile: { totalYearlyFee: 0, totalApplicableFee: 500, feeHeads: [head(selected)] }, ...extra,
});
const students = [
  student(1, false), student(2, true), student(3, false, { section: 'B' }),
  student(4, false, { classId: 'cls-2', className: 'Class 2' }),
  student(5, false, { status: 'INACTIVE' }), student(6, false, { academicSession: '2025-2026' }),
];
const classes = [{ id: 'cls-1', name: 'Class 1', sections: ['A', 'B'] }, { id: 'cls-2', name: 'Class 2', sections: ['A'] }];
const oldBill = {
  id: 'fl-old', invoiceNumber: 'INV-OLD', studentId: 'st-1', academicSession: '2026-2027', feeType: 'Admission Fee',
  feeMonth: 'Admission', monthYear: 'Admission', total: 300, totalAmount: 300, amount: 300, paidAmount: 300, pendingAmount: 0, status: 'PAID',
};

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  → ${detail}`}`); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-fee-enable-'));
for (const f of ['server.ts', 'server', 'src', 'scripts', 'package.json', 'tsconfig.json']) fs.cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
fs.mkdirSync(path.join(tmp, 'data'));
const tsx = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const env = { PATH: process.env.PATH, NODE_ENV: 'production', PORT: String(port), JWT_SECRET: SECRET, ID_CARD_QR_SECRET: SECRET, MONGODB_URI: MONGO, INITIAL_ADMIN_PASSWORD: PASSWORD };
const BASE = `http://127.0.0.1:${port}`;
const script = (...a) => spawnSync(process.execPath, [tsx, 'scripts/enable-exam-fee.ts', ...a], { cwd: tmp, env, encoding: 'utf8' });

let server, client, log = '', token = '';
const start = async () => {
  server = spawn(process.execPath, [tsx, 'server.ts'], { cwd: tmp, env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (d) => { log += d; });
  server.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 240 && server.exitCode === null; i++) {
    try { if ((await (await fetch(`${BASE}/api/health`)).json()).ready === true) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server did not become ready');
};
const stop = () => new Promise((res) => { if (!server || server.exitCode !== null) return res(); server.once('exit', res); server.kill(); });
const call = async (method, p, body) => {
  const r = await fetch(`${BASE}${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const login = async () => {
  token = '';
  const r = await call('POST', '/api/auth/login', { identifier: 'residentialpdsschool', password: PASSWORD, loginType: 'STAFF' });
  token = r.j?.token || r.j?.accessToken || '';
  check('admin login', r.s === 200 && !!token, `${r.s} ${r.j?.error || ''}`);
};

try {
  client = await MongoClient.connect(MONGO);
  const db = client.db('pds_school_erp');
  if (await db.collection('students').countDocuments()) throw new Error('The test database already holds students. Use an empty throw-away server.');
  await db.collection('students').insertMany(students.map((x) => ({ ...x })));
  await db.collection('classes').insertMany(classes.map((x) => ({ ...x })));
  await db.collection('school_settings').insertOne({ singleSchool: true, currentAcademicSession: '2026-2027' });
  await db.collection('fee_ledgers').insertOne({ ...oldBill });
  await db.collection('fee_payments').insertOne({ id: 'pay-old', receiptNumber: 'REC-OLD', studentId: 'st-1', amountPaid: 300 });

  const dump = async (name) => JSON.stringify(await db.collection(name).find({}, { sort: { id: 1 } }).toArray());
  const selected = async () => Object.fromEntries((await db.collection('students').find().toArray()).map((s) => [s.id, s.feeProfile.feeHeads[0].selected]));
  const before = { students: await dump('students'), ledgers: await dump('fee_ledgers'), payments: await dump('fee_payments') };

  let r = script();
  check('dry run succeeds', r.status === 0 && /To enable: 3\./.test(r.stdout), r.stdout + r.stderr);
  check('dry run changes nothing', (await dump('students')) === before.students);
  r = script('--apply');
  check('apply succeeds', r.status === 0 && /Enabled Exam Fee for 3/.test(r.stdout), r.stdout + r.stderr);
  const on = await selected();
  check('off students are on, in every class and section', on['st-1'] && on['st-3'] && on['st-4'], JSON.stringify(on));
  check('inactive and other-session students stay off', !on['st-5'] && !on['st-6']);
  const two = await db.collection('students').findOne({ id: 'st-2' });
  check('already-on student untouched', !two.updatedAt && two.feeProfile.feeHeads.length === 1);
  check('apply leaves ledgers and payments untouched', (await dump('fee_ledgers')) === before.ledgers && (await dump('fee_payments')) === before.payments);
  r = script('--apply');
  check('second apply changes nobody', r.status === 0 && /To enable: 0\./.test(r.stdout), r.stdout);

  const stillOn = async (label) => {
    for (const id of ['st-1', 'st-3', 'st-4']) {
      const s = await call('GET', `/api/students/${id}`);
      const h = (s.j?.student || s.j?.data || s.j)?.feeProfile?.feeHeads?.[0];
      check(`${label}: ${id} is on`, h?.selected === true, `${s.s} ${JSON.stringify(h)}`);
    }
  };
  await start();
  await login();
  await stillOn('after server start');
  await call('POST', '/api/auth/logout');
  await login();
  await stillOn('after logout and login');
  await stop();
  await start();
  await login();
  await stillOn('after server restart');

  let a = await call('POST', '/api/exams/announcements', { name: 'Half Yearly', examType: 'Half-Yearly Examination', academicSession: '2026-2027', classIds: ['cls-1', 'cls-2'], section: 'ALL', examFee: 500 });
  check('announcement saved', a.s === 201, JSON.stringify(a.j));
  const id = a.j.id;
  // st-6 belongs to an earlier session and is switched off, so it is listed as exempt.
  const plan = (await call('GET', `/api/exams/${id}/announcement-preview`)).j;
  check('preview: 4 students at ₹500', plan.eligible.length === 4 && plan.totalAmount === 2000 && plan.eligible.every((x) => x.amount === 500), JSON.stringify(plan));
  a = await call('POST', `/api/exams/${id}/announce`, { expectedCount: 4, expectedTotal: 2000 });
  check('announce bills 4', a.s === 200 && a.j.billed === 4, JSON.stringify(a.j));
  await stop();
  await start();
  await login();
  a = await call('POST', `/api/exams/${id}/announce`, { expectedCount: 0, expectedTotal: 0 });
  check('repeat after restart bills nobody', a.s === 200 && a.j.billed === 0, JSON.stringify(a.j));
  const bills = await db.collection('fee_ledgers').find({ examId: id }).toArray();
  check('one bill per student, each exactly ₹500', bills.length === 4 && new Set(bills.map((b) => b.studentId)).size === 4 && bills.every((b) => b.total === 500 && b.amount === 500 && b.pendingAmount === 500), JSON.stringify(bills.map((b) => [b.studentId, b.total])));
  const old = await db.collection('fee_ledgers').findOne({ id: 'fl-old' });
  check('existing paid bill keeps its amounts', old.total === 300 && old.paidAmount === 300 && old.status === 'PAID');
  check('existing receipt unchanged', (await dump('fee_payments')) === before.payments);
} catch (err) {
  check('run completed', false, `${err.message}\n${log.slice(-3000)}`);
} finally {
  await stop();
  await client?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
