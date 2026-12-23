/**
 * Regression test: GET /api/parent/notices must only accept a studentId that belongs to the signed-in parent.
 *
 * Runs the real server.ts from a temporary copy of the backend with generated fixtures (random ids and phones), so
 * the repository's data/ folder is never read or written.
 *
 *   npm run verify:parent-notices                                             # JSON / in-memory mode
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run verify:parent-notices  # MongoDB mode (throw-away server only)
 *
 * MongoDB mode refuses a non-local server and a database that already holds students. It never drops anything.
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
const rnd = () => crypto.randomBytes(5).toString('hex');
const phone = () => `9${crypto.randomInt(100000000, 999999999)}`;

const phoneA = phone();
const phoneB = phone();
const student = (tag, parentPhone, cls, section, dob) => ({
  id: `st-${tag}-${rnd()}`, admissionNumber: `ADM-${tag}-${rnd()}`, registrationNumber: `REG-${rnd()}`, rollNumber: '1',
  name: `Test ${tag}`, firstName: 'Test', lastName: tag, dob, parentPhone, fatherMobile: parentPhone, mobile: parentPhone,
  parentName: `Parent of ${tag}`, classId: `cls-${cls}`, className: `Class ${cls}`, section, academicSession: '2026-2027',
  status: 'ACTIVE', ...(MONGO ? { parentLoginPhones: [parentPhone] } : {}),
});
const a1 = student('a1', phoneA, '3', 'A', '2015-03-04');
const a2 = student('a2', phoneA, '5', 'B', '2013-07-08');
const b1 = student('b1', phoneB, '7', 'A', '2012-01-02');
const adminId = `admin-${rnd()}`;

const notice = (key, extra) => ({
  id: `ntc-${key}-${rnd()}`, title: key, content: key, status: 'PUBLISHED', publishDate: '2026-01-01', publishedDate: '2026-01-01',
  date: '2026-01-01', ...extra,
});
const forClass = (s) => ({ targetAudience: 'CLASS', targetClass: s.className, targetClassId: s.classId, targetSection: s.section });
const forStudent = (s) => ({ targetAudience: 'INDIVIDUAL', targetStudentIds: [s.id] });
const notices = [
  notice('all', { targetAudience: 'ALL' }),
  notice('parents', { targetAudience: 'PARENTS' }),
  notice('staff', { targetAudience: 'STAFF' }),
  notice('class-a1', forClass(a1)), notice('class-a2', forClass(a2)), notice('class-b1', forClass(b1)),
  notice('one-a1', forStudent(a1)), notice('one-a2', forStudent(a2)), notice('one-b1', forStudent(b1)),
];
const OWN_A = ['all', 'class-a1', 'class-a2', 'one-a1', 'one-a2', 'parents'];
const classes = [a1, a2, b1].map((s) => ({ id: s.classId, name: s.className, sections: [s.section] }));

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}: ${name}${ok || !detail ? '' : ` (${detail})`}`);
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notices-test-'));
for (const f of ['server.ts', 'server', 'src', 'package.json', 'tsconfig.json']) fs.cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
fs.mkdirSync(path.join(tmp, 'data'));
const write = (f, v) => fs.writeFileSync(path.join(tmp, 'data', f), JSON.stringify(v));
write('students.json', [a1, a2, b1]);
write('notices.json', notices);
write('classes.json', classes);

const freePort = () => new Promise((res) => {
  const s = net.createServer();
  s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); });
});

let server;
let client;
let db;
let log = '';
try {
  if (MONGO) {
    client = await MongoClient.connect(MONGO);
    db = client.db('pds_school_erp');
    if (await db.collection('students').countDocuments()) throw new Error('The test database already holds students. Use an empty throw-away server.');
    await db.collection('students').insertMany([a1, a2, b1].map((x) => ({ ...x })));
    await db.collection('notices').insertMany(notices.map((x) => ({ ...x })));
    await db.collection('classes').insertMany(classes.map((x) => ({ ...x })));
  }
  // The server's own dev port is fixed at 3000; production mode honours PORT.
  const port = await freePort();
  const BASE = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'server.ts'], {
    cwd: tmp,
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, NODE_ENV: 'production', PORT: String(port), JWT_SECRET: SECRET, ID_CARD_QR_SECRET: SECRET, MONGODB_URI: MONGO },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => { log += d; });
  server.stderr.on('data', (d) => { log += d; });

  let ready = false;
  for (let i = 0; i < 300 && !ready && server.exitCode === null; i++) {
    try { ready = (await (await fetch(`${BASE}/api/health`)).json()).ready === true; } catch { /* not up yet */ }
    if (!ready) await new Promise((r) => setTimeout(r, 500));
  }
  if (!ready) throw new Error('Server did not become ready');

  const call = async (p, token, body) => {
    const r = await fetch(`${BASE}${p}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const sign = (payload) => jwt.sign(payload, SECRET, { expiresIn: '15m' });
  const titles = (r) => (Array.isArray(r.json) ? r.json.map((n) => n.title).sort() : null);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const N = '/api/parent/notices';
  const ask = (id, token) => call(`${N}?studentId=${encodeURIComponent(id)}`, token);

  let tokenA;
  if (MONGO) {
    const login = await call('/api/auth/login', null, { loginType: 'PARENT', identifier: phoneA, dob: '04-03-2015' });
    check('Parent login works and returns both children', login.status === 200 && login.json?.children?.length === 2, `${login.status}`);
    tokenA = login.json?.token;
  } else {
    tokenA = sign({ userId: `parent-${phoneA}`, role: 'PARENT', studentId: a1.id, activeStudentId: a1.id, linkedStudentIds: [a1.id, a2.id] });
  }

  let r = await call(N, tokenA);
  check('No studentId: notices of the linked children only, as an array', r.status === 200 && same(titles(r), OWN_A), `${r.status} ${titles(r)}`);
  const baseline = r.json;
  r = await call(`${N}?studentId=`, tokenA);
  check('Empty studentId behaves like omitted', r.status === 200 && same(r.json, baseline), `${r.status}`);
  for (const [label, id] of [['first child (id)', a1.id], ['second child (id)', a2.id], ['child by admission number', a2.admissionNumber]]) {
    r = await ask(id, tokenA);
    check(`Own ${label}: same response as without studentId`, r.status === 200 && same(r.json, baseline), `${r.status}`);
  }
  for (const [label, id] of [['id', b1.id], ['admission number', b1.admissionNumber], ['unknown id', `st-${rnd()}`]]) {
    r = await ask(id, tokenA);
    check(`Another family's student (${label}) is refused with 403 and no notices`, r.status === 403 && !Array.isArray(r.json), `${r.status} ${titles(r)}`);
  }
  r = await call(`${N}?studentId=${a1.id}&studentId=${b1.id}`, tokenA);
  check('Repeated studentId parameter is refused', r.status === 403, `${r.status}`);

  // A correctly signed token that lists the other child (for example an outdated link) must not be enough.
  const stale = sign({ userId: `parent-${phoneA}`, role: 'PARENT', studentId: a1.id, activeStudentId: a1.id, linkedStudentIds: [a1.id, b1.id] });
  r = await ask(b1.id, stale);
  check('A link that exists only in the token is refused', r.status === 403, `${r.status}`);

  const admin = sign({ userId: adminId, role: 'SUPER_ADMIN' });
  r = await ask(b1.id, admin);
  check('Office role can still preview any student', r.status === 200 && titles(r)?.includes('one-b1'), `${r.status}`);
  r = await call(N, sign({ userId: `t-${rnd()}`, role: 'TEACHER' }));
  check('Teacher is still refused', r.status === 403, `${r.status}`);
  r = await call(N);
  check('Signed-out request is still refused', r.status === 401, `${r.status}`);

  if (MONGO) {
    r = await call('/api/auth/switch-child', tokenA, { studentId: a2.id });
    check('Switching to the second child still works', r.status === 200, `${r.status}`);
    r = await ask(a2.id, tokenA);
    check('Notices still work after switching', r.status === 200 && same(titles(r), OWN_A), `${r.status}`);
    r = await call('/api/auth/switch-child', tokenA, { studentId: b1.id });
    check("Switching to another family's child is still refused", r.status === 403, `${r.status}`);

    const late = student('late', phoneA, '3', 'A', '2016-05-05');
    await db.collection('students').insertOne({ ...late });
    r = await ask(late.id, tokenA);
    check('A child linked in the database after sign-in is accepted', r.status === 200, `${r.status}`);

    const listed = student('listed', phone(), '3', 'A', '2016-06-06');
    await db.collection('students').insertOne({ ...listed });
    r = await ask(listed.id, tokenA);
    check('Before the account lists the child it is refused', r.status === 403, `${r.status}`);
    await db.collection('users').updateOne({ userType: 'PARENT', phone: phoneA }, { $addToSet: { linkedStudentIds: listed.id } });
    r = await ask(listed.id, tokenA);
    check('A child listed on the parent account is accepted', r.status === 200, `${r.status}`);

    const gone = { parentPhone: phoneB, fatherMobile: phoneB, mobile: phoneB, parentLoginPhones: [phoneB] };
    await db.collection('students').updateOne({ id: late.id }, { $set: gone });
    r = await ask(late.id, tokenA);
    check('A child unlinked in the database is refused', r.status === 403, `${r.status}`);
  }
} catch (e) {
  failed++;
  console.error(e.message);
  console.error(log.slice(-3000));
} finally {
  if (server && server.exitCode === null) {
    const exited = new Promise((res) => server.once('exit', res));
    server.kill();
    await exited;
  }
  await client?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${MONGO ? 'MongoDB' : 'JSON'} mode: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
