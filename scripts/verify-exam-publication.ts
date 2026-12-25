/**
 * Regression tests for Save Draft, section targeting and Unpublish safety. Runs the real server.ts from a temporary
 * copy with generated fixtures, and drives it with the real browser API client (src/services/api.ts).
 * The repository's data/ folder is never read or written.
 *
 *   npm run verify:exam-publication                                             # JSON / in-memory mode
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run verify:exam-publication  # empty throw-away server only
 */
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import { MongoClient, type Db } from 'mongodb';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MONGO = process.env.MONGODB_TEST_URI || '';
if (MONGO && !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?(\?.*)?$/.test(MONGO)) {
  console.error('Refusing to run: MONGODB_TEST_URI must be a local server with no database name.');
  process.exit(2);
}

const SESSION = '2026-2027';
const SECRET = crypto.randomBytes(32).toString('hex');
const student = (n: number, cls: number, section: string) => ({
  id: `st-${n}`, admissionNumber: `ADM-${n}`, rollNumber: String(n), name: `Test ${n}`, classId: `cls-${cls}`,
  className: `Class ${cls}`, section, academicSession: SESSION, status: 'ACTIVE', dob: '2015-01-01', parentPhone: `900000000${n}`,
});
const students = [student(1, 1, 'A'), student(2, 1, 'B'), student(3, 2, 'A'), student(4, 3, 'A')];
const classes = [
  { id: 'cls-1', name: 'Class 1', sections: ['A', 'B'], detailedSections: [{ id: 's-c', name: 'C', status: 'INACTIVE' }] },
  { id: 'cls-2', name: 'Class 2', sections: ['A'] },
  { id: 'cls-3', name: 'Class 3', sections: ['A'] },
].map((c, i) => ({ ...c, numericOrder: i + 1, status: 'ACTIVE' }));
const feeConfigurations = [{ id: 'fc-1', classId: 'cls-1', className: 'Class 1', academicSession: SESSION, section: 'ALL', examFee: 300 }];
const admin = { id: 'admin-test', username: 'admin-test', name: 'Test Admin', role: 'SUPER_ADMIN', status: 'ACTIVE', email: 'admin@example.test' };
const TOKEN = jwt.sign({ userId: admin.id, role: admin.role }, SECRET, { expiresIn: '30m' });

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : `  → ${JSON.stringify(detail).slice(0, 200)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-publication-'));
for (const f of ['server.ts', 'server', 'src', 'package.json', 'tsconfig.json']) fs.cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
fs.mkdirSync(path.join(tmp, 'data'));
const fixtures = { students, classes, feeConfigurations, adminAccounts: [admin] };
for (const [name, rows] of Object.entries(fixtures)) fs.writeFileSync(path.join(tmp, 'data', `${name}.json`), JSON.stringify(rows));

const port = await new Promise<number>((res) => {
  const s = net.createServer();
  s.listen(0, () => { const { port } = s.address() as net.AddressInfo; s.close(() => res(port)); });
});
const BASE = `http://127.0.0.1:${port}`;

let server: ChildProcess | undefined;
let log = '';
const stop = async () => {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((res) => server!.once('exit', res));
  server.kill();
  await exited;
};
const start = async () => {
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'server.ts'], {
    cwd: tmp,
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, NODE_ENV: 'production', PORT: String(port), JWT_SECRET: SECRET, ID_CARD_QR_SECRET: SECRET, MONGODB_URI: MONGO },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout!.on('data', (d) => { log += d; });
  server.stderr!.on('data', (d) => { log += d; });
  for (let i = 0; i < 300 && server.exitCode === null; i++) {
    try { if (((await (await realFetch(`${BASE}/api/health`)).json()) as any).ready) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server did not become ready');
};

// ---- a minimal browser for src/services/api.ts: storage, and relative URLs sent to the test server ----
const storage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 };
};
const realFetch = globalThis.fetch;
const calls: string[] = [];
let breakNextCall = false;
const g = globalThis as any;
g.localStorage = storage();
g.sessionStorage = storage();
g.window = { localStorage: g.localStorage, sessionStorage: g.sessionStorage, location: { origin: BASE, hostname: '127.0.0.1', port: String(port), protocol: 'http:', href: BASE }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, setTimeout, clearTimeout };
g.fetch = (input: string, init?: RequestInit) => {
  const url = String(input).startsWith('/') ? BASE + input : String(input);
  calls.push(`${init?.method || 'GET'} ${new URL(url).pathname}`);
  if (breakNextCall) { breakNextCall = false; return Promise.reject(new Error('network down')); }
  return realFetch(url, init);
};
g.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', cookie: '', createElement: () => ({}), body: {} };
g.localStorage.setItem('pradnya_auth_token', TOKEN);

const call = async (method: string, p: string, body?: unknown, token: string | null = TOKEN) => {
  const r = await realFetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const exam = async (id: string) => (await call('GET', '/api/exams')).json.find((e: any) => e.id === id);
const bills = async () => {
  const j = (await call('GET', '/api/fee-ledgers')).json;
  return (Array.isArray(j) ? j : j.data || j.ledgers || []) as any[];
};
const money = async () => ({
  bills: (await bills()).map((b) => [b.id, b.total, b.paidAmount, b.status]).sort(),
  payments: ((await call('GET', '/api/fees/payments')).json as any[]).map((p) => [p.receiptNumber, p.amount]).sort(),
});
const notice = async (id: string) => {
  const j = (await call('GET', '/api/notices')).json;
  return ((Array.isArray(j) ? j : j.notices || []) as any[]).find((n) => n.id === id);
};
const timetable = (e: any) => (e?.schedule || []).map((p: any) => [p.classId, p.section, p.subjectId, p.date, p.startTime, p.endTime]);
const paper = (classId: string, section = 'ALL') => ({ classId, className: `Class ${classId.slice(-1)}`, section, subjectId: 'sub-1', subjectName: 'Maths', date: '2027-03-01', startTime: '10:00 AM', endTime: '11:00 AM', maxMarks: 100, passMarks: 33, roomNumber: '1' });
const announcement = (extra: Record<string, unknown>) => ({ name: 'Half Yearly', examType: 'Half-Yearly Examination', academicSession: SESSION, classIds: ['cls-1'], section: 'ALL', examFee: 250, ...extra });
const legacy = (extra: Record<string, unknown>) => ({ academicSession: SESSION, examType: 'Unit Test', classIds: ['cls-1'], section: 'ALL', startDate: '2027-03-01', endDate: '2027-03-02', schedule: [paper('cls-1')], ...extra });

let client: MongoClient | undefined;
let db: Db | undefined;
try {
  if (MONGO) {
    client = await MongoClient.connect(MONGO);
    db = client.db('pds_school_erp');
    if (await db.collection('students').countDocuments()) throw new Error('The test database already holds students. Use an empty throw-away server.');
    await db.collection('students').insertMany(students.map((x) => ({ ...x })));
    await db.collection('classes').insertMany(classes.map((x) => ({ ...x })));
    await db.collection('fee_configurations').insertMany(feeConfigurations.map((x) => ({ ...x })));
    await db.collection('users').insertOne({ ...admin });
  }
  await start();
  const { api } = await import('../src/services/api');

  console.log('\n--- Save draft');
  const d = await api.saveExamAnnouncement(announcement({}) as any);
  check('Two-stage draft is saved as DRAFT', d.status === 'DRAFT' && !d.announcedAt, d);
  if (db) check('Draft is in MongoDB with Draft status', (await db.collection('exams').findOne({ id: d.id }))?.status === 'DRAFT');
  await api.syncExams();
  check('Draft stays in the client list after the list reloads', api.getExams().some((e) => e.id === d.id), api.getExams().map((e) => e.id));
  check('Signed-out visitors do not see the draft', !(await call('GET', '/api/exams', undefined, null)).json.some((e: any) => e.id === d.id));
  const edited = await api.saveExamAnnouncement(announcement({ name: 'Half Yearly (revised)' }) as any, d.id);
  check('Draft remains editable and keeps its id', edited.id === d.id && (await exam(d.id)).name === 'Half Yearly (revised)');
  check('Saving a draft bills nobody', (await bills()).length === 0);
  check('Saving a draft publishes no notice and no admit cards', !(await notice(`notice-exam-${d.id}`)) && !(await notice(`notice-admitcard-${d.id}`)) && (await exam(d.id)).admitCardStatus === 'DRAFT');
  const full = await api.createExam(legacy({ name: 'Draft full schedule', examType: 'Annual Examination', status: 'DRAFT', admitCardStatus: 'PUBLISHED' }) as any);
  check('Full-schedule draft never releases admit cards or fees', (await exam(full.id)).admitCardStatus === 'DRAFT' && (await bills()).length === 0);
  await new Promise((r) => setTimeout(r, 3000)); // JSON mode writes in the background
  await stop();
  await start();
  check('Draft survives a server restart', (await exam(d.id))?.status === 'DRAFT');

  console.log('\n--- Failed saves are reported');
  breakNextCall = true;
  const failedCreate = await api.createExam(legacy({ name: 'Never saved', id: 'ex-never' }) as any).then(() => false, () => true);
  check('A draft that did not reach the server is an error, not a fake success', failedCreate && !api.getExams().some((e) => e.id === 'ex-never'));
  breakNextCall = true;
  const failedDelete = await api.deleteExam(d.id).then(() => false, () => true);
  check('A failed delete keeps the exam in the list', failedDelete && api.getExams().some((e) => e.id === d.id));
  if (db) {
    await db.command({ collMod: 'exams', validator: { impossible: true } });
    const r = await call('POST', '/api/exams/announcements', announcement({ name: 'Rejected by MongoDB' }));
    const u = await call('PUT', `/api/exams/${full.id}`, { name: 'Changed' });
    await db.command({ collMod: 'exams', validator: {} });
    check('A MongoDB write failure returns 503 for a new draft', r.status === 503, r);
    check('A MongoDB write failure changes nothing', u.status === 503 && (await exam(full.id)).name === 'Draft full schedule' && !(await call('GET', '/api/exams')).json.some((e: any) => e.name === 'Rejected by MongoDB'), u);
  }

  console.log('\n--- Sections');
  let r = await call('POST', '/api/exams/announcements', announcement({ section: 'C' }));
  check('An inactive section is refused', r.status === 400, r);
  r = await call('POST', '/api/exams', legacy({ name: 'Bad section', section: 'D' }));
  check('A section no selected class has is refused', r.status === 400, r);
  const sec = await api.saveExamAnnouncement(announcement({ name: 'Section B test', classIds: ['cls-1', 'cls-2'], section: 'B' }) as any);
  const plan = await api.previewExamAnnouncement(sec.id);
  check('Fee preview lists only the chosen class-section students', same(plan.eligible.map((x) => x.studentId), ['st-2']), plan.eligible);
  await api.announceExam(sec.id, plan);
  check('Fees go only to the chosen class-section students', same((await bills()).filter((b) => b.examId === sec.id).map((b) => b.studentId), ['st-2']));
  r = await call('PUT', `/api/exams/${sec.id}`, { schedule: [paper('cls-1', 'B')] });
  r = await call('POST', `/api/exams/${sec.id}/publish-admit-card`, { status: 'PUBLISHED' });
  check('A class without the chosen section does not block admit cards', r.status === 200, r);

  console.log('\n--- Unpublish and revoke');
  const plain = await api.createExam(legacy({ name: 'No fee exam', status: 'PUBLISHED' }) as any);
  const annual = await api.createExam(legacy({ name: 'Annual', examType: 'Annual Examination', status: 'PUBLISHED' }) as any);
  const annualBills = (await bills()).filter((b) => b.examId === annual.id);
  check('Annual exam has assigned fees; the unit test has none', annualBills.length === 2 && !(await bills()).some((b) => b.examId === plain.id), annualBills);
  r = await call('POST', `/api/fee-ledgers/${annualBills[0].id}/collect`, { paidAmount: 100, paymentMethod: 'CASH' });
  check('A part payment is recorded', r.status === 200, r);

  for (const [label, id] of [['without fees', plain.id], ['with fees', annual.id]]) {
    await api.publishAdmitCards(id, 'PUBLISHED');
    await api.publishResults(id, 'PUBLISHED');
    const before = await exam(id);
    const funds = await money();
    calls.length = 0;
    await api.publishExam(id, 'DRAFT');
    check(`Unpublish (${label}) sends only the publish request, never DELETE`, same(calls, [`POST /api/exams/${id}/publish`]), calls);
    await api.syncExams();
    const after = await exam(id);
    check(`Unpublish (${label}) keeps the exam, its id and timetable`, after?.status === 'DRAFT' && same(timetable(after), timetable(before)) && api.getExams().some((e) => e.id === id), after);
    check(`Unpublish (${label}) leaves admit cards and results as they were`, after.admitCardStatus === 'PUBLISHED' && after.resultsStatus === 'PUBLISHED');
    check(`Unpublish (${label}) keeps fee bills, payments and receipts`, same(await money(), funds));
    check(`Unpublish (${label}) hides the announcement without deleting it`, (await notice(`notice-exam-${id}`))?.status === 'DRAFT');
    if (db) check(`Unpublish (${label}): exam and announcement are still in MongoDB`, !!(await db.collection('exams').findOne({ id })) && !!(await db.collection('notices').findOne({ id: `notice-exam-${id}` })));
    await api.publishExam(id, 'PUBLISHED');
    check(`Republish (${label}) restores the announcement with no duplicate bill`, (await notice(`notice-exam-${id}`))?.status === 'PUBLISHED' && same(await money(), funds));
    await api.publishAdmitCards(id, 'DRAFT');
    let e = await exam(id);
    check(`Revoke admit cards (${label}) changes only that status`, e.admitCardStatus === 'DRAFT' && e.status === 'PUBLISHED' && e.resultsStatus === 'PUBLISHED' && same(timetable(e), timetable(before)) && same(await money(), funds) && (await notice(`notice-admitcard-${id}`))?.status === 'DRAFT');
    await api.publishResults(id, 'DRAFT');
    e = await exam(id);
    check(`Hide results (${label}) changes only that status`, e.resultsStatus === 'DRAFT' && e.status === 'PUBLISHED' && same(await money(), funds) && (await notice(`notice-result-${id}`))?.status === 'DRAFT');
  }

  // A fee configured after publishing must not be billed by a revoke or hide.
  const late = await api.createExam(legacy({ name: 'Annual class 3', examType: 'Annual Examination', classIds: ['cls-3'], schedule: [paper('cls-3')], status: 'PUBLISHED' }) as any);
  await call('POST', '/api/fee-configurations', { classId: 'cls-3', className: 'Class 3', academicSession: SESSION, section: 'ALL', examFee: 400 });
  await api.publishAdmitCards(late.id, 'PUBLISHED');
  await api.publishAdmitCards(late.id, 'DRAFT');
  await api.publishResults(late.id, 'DRAFT');
  check('Admit card and result toggles never assign fees', !(await bills()).some((b) => b.examId === late.id));

  const announcedBefore = await exam(sec.id);
  const funds = await money();
  r = await call('POST', `/api/exams/${sec.id}/publish`, { status: 'DRAFT' });
  check('An announced two-stage exam with fees cannot be unpublished, and nothing changes', r.status === 409 && same(await exam(sec.id), announcedBefore) && same(await money(), funds), r);
  r = await call('POST', `/api/exams/${sec.id}/publish`, { status: 'DELETED' });
  check('An unknown status is refused', r.status === 400, r);

  console.log('\n--- Delete');
  check('Signed-out delete is refused', (await call('DELETE', `/api/exams/${d.id}`, undefined, null)).status === 401);
  check('A two-stage exam with assigned fees cannot be deleted', (await api.deleteExam(sec.id).then(() => false, () => true)) && !!(await exam(sec.id)));
  await api.deleteExam(d.id);
  check('The explicit delete removes a draft', !(await exam(d.id)) && !api.getExams().some((e) => e.id === d.id));
} catch (e: any) {
  failed++;
  console.error('Harness error:', e.message);
  console.error(log.slice(-3000));
} finally {
  await stop();
  await client?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${MONGO ? 'MongoDB' : 'JSON'} mode: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
