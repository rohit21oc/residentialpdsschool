/**
 * Regression test: fee invoices (old, automatic and manual "Add bill") must never disappear, and monthly fees
 * start from each student's "Fees From" date. Runs the real server.ts against a throw-away MongoDB from a
 * temporary copy (the repository's data/ folder is never read or written).
 *
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run verify:missing-fees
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

const tuition = { id: 'head-t', head: 'Monthly Tuition Fee', category: 'MONTHLY', frequency: 'Monthly', selected: true, amount: 1000 };
const student = (n, feeStartDate) => ({
  id: `st-${n}`, admissionNumber: `ADM-${n}`, registrationNumber: `REG-${n}`, rollNumber: String(n), name: `Test ${n}`,
  classId: 'cls-1', className: 'Class 1', section: 'A', academicSession: '2026-2027', status: 'ACTIVE', dob: '2015-01-01',
  parentPhone: `900000000${n}`, enrollmentDate: feeStartDate, admissionDate: feeStartDate, feeStartDate,
  feeProfile: { totalMonthlyFee: 1000, feeHeads: [tuition] },
});
const students = [student(1, '2026-04-01'), student(2, '2026-10-15'), student(3, '2026-04-01')];
const bill = (id, sid, month, extra = {}) => ({
  id, invoiceNumber: `INV-${id}`, studentId: `st-${sid}`, admissionNumber: `ADM-${sid}`, studentName: `Test ${sid}`,
  academicSession: '2026-2027', feeType: `Monthly School Fee (${month})`, feeMonth: month, monthYear: month, billingPeriod: month,
  amount: 1000, total: 1000, totalAmount: 1000, discount: 0, fine: 0, paidAmount: 0, pendingAmount: 1000, status: 'PENDING',
  dueDate: '2027-03-10', breakdown: [{ head: 'Monthly Tuition Fee', amount: 1000 }], createdAt: '2026-05-01T00:00:00.000Z', ...extra,
});
const manual = (id, sid, month, amount) => bill(id, sid, month, {
  billKind: 'EXTRA', billingPeriod: 'MONTHLY', feeType: 'Coaching Charge', amount, total: amount, totalAmount: amount, pendingAmount: amount,
  breakdown: [{ head: 'Coaching Charge', amount }],
});
const seeded = [
  // Manual bills that share their month with the regular monthly bill (stored order: oldest first).
  bill('may', 1, 'May 2026'), manual('manual-a', 1, 'May 2026', 200), manual('manual-b', 1, 'May 2026', 300),
  bill('jun-paid', 1, 'June 2026', { paidAmount: 1000, pendingAmount: 0, status: 'PAID' }),
  // A real due from before the (later edited) Fees From date.
  bill('old-due', 2, 'August 2026'),
  // Student 3 paid the first month inside the admission invoice.
  bill('adm', 3, 'Admission 2026', { feeType: 'Admission & One-Time Charges', invoiceNumber: 'INV-ADM-ADM-3' }),
];
const classes = [{ id: 'cls-1', name: 'Class 1', sections: ['A'] }];
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  → ${detail}`}`); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'missing-fees-'));
for (const f of ['server.ts', 'server', 'src', 'scripts', 'package.json', 'tsconfig.json']) fs.cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
fs.mkdirSync(path.join(tmp, 'data'));
const tsx = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const env = { PATH: process.env.PATH, NODE_ENV: 'production', PORT: String(port), JWT_SECRET: SECRET, ID_CARD_QR_SECRET: SECRET, MONGODB_URI: MONGO, INITIAL_ADMIN_PASSWORD: PASSWORD };
const BASE = `http://127.0.0.1:${port}`;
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


const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bills = async (sid) => (await call('GET', `/api/fee-ledgers/student/${sid}`)).j || [];
const has = (list, id) => list.some((l) => l.id === id);
const inMonth = (list, month) => list.filter((l) => l.billKind !== 'EXTRA' && l.feeMonth === month);

try {
  client = await MongoClient.connect(MONGO);
  const db = client.db('pds_school_erp');
  if (await db.collection('students').countDocuments()) throw new Error('The test database already holds students. Use an empty throw-away server.');
  await db.collection('students').insertMany(students.map((x) => ({ ...x })));
  await db.collection('classes').insertMany(classes.map((x) => ({ ...x })));
  await db.collection('school_settings').insertOne({ singleSchool: true, currentAcademicSession: '2026-2027' });
  await db.collection('fee_ledgers').insertMany(seeded.map((x) => ({ ...x })));

  await start();
  await sleep(11000); // the startup fee engine + audit run 8 s after start
  await login();

  let one = await bills('st-1');
  for (const id of ['may', 'manual-a', 'manual-b', 'jun-paid']) check(`existing invoice ${id} is listed`, has(one, id));
  check('Fees From month (April) is billed once', inMonth(one, 'April 2026').length === 1, String(inMonth(one, 'April 2026').length));
  check('no bill before Fees From', inMonth(one, 'March 2026').length === 0);
  check('paid invoice keeps its payment', one.find((l) => l.id === 'jun-paid')?.paidAmount === 1000);

  const two = await bills('st-2');
  check('old due before a later Fees From is still listed', has(two, 'old-due'));
  check('Fees From month (October) is billed once', inMonth(two, 'October 2026').length === 1);
  check('no new bill for September', inMonth(two, 'September 2026').length === 0);
  check('first month already on the admission invoice is not billed again', inMonth(await bills('st-3'), 'April 2026').length === 0);

  const added = [];
  for (const amount of [111, 222]) {
    const r = await call('POST', '/api/fee-ledgers/bill', { studentId: 'st-1', billKind: 'EXTRA', feeType: 'Lab Charge', amount, frequency: 'MONTHLY', applicableMonth: 'July 2026' });
    check(`Add Bill ${amount} succeeds`, r.s === 200, `${r.s} ${r.j?.error || ''}`);
    added.push(r.j?.ledger?.id);
  }
  await sleep(5000); // the audit re-runs shortly after every ledger write
  one = await bills('st-1');
  check('both new manual bills are still listed', added.every((id) => has(one, id)));
  check('July has exactly one monthly bill', inMonth(one, 'July 2026').length === 1, String(inMonth(one, 'July 2026').length));
  const billed = one.reduce((t, l) => t + l.totalAmount, 0);
  const paid = one.reduce((t, l) => t + l.paidAmount, 0);
  const due = one.reduce((t, l) => t + l.pendingAmount, 0);
  check('billed = paid + due', billed === paid + due, `${billed} ${paid} ${due}`);

  const count = await db.collection('fee_ledgers').countDocuments();
  await call('POST', '/api/fee-ledgers/generate-monthly', {});
  await stop();
  await start();
  await sleep(11000);
  await login();
  const after = await bills('st-1');
  check('same invoices after restart', after.map((l) => l.id).sort().join() === one.map((l) => l.id).sort().join(), `${one.length} -> ${after.length}`);
  check('no duplicates after repeat generation and restart', (await db.collection('fee_ledgers').countDocuments()) === count);
} catch (e) {
  check('test run', false, `${e.stack}\n${log.slice(-2000)}`);
} finally {
  await stop();
  await client?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
