/**
 * Backend API benchmark + response-equivalence harness (local only, no database, no network).
 *
 * What it does
 *   1. copies ./data into a throw-away work directory and scales it up to a realistic school size by CLONING the
 *      repo's own records with new ids (students, attendance, fee bills, payments, homework). Nothing in ./data is
 *      modified and nothing here is read by the application in production (the generator only runs in this script).
 *   2. boots the given server bundle (dist/server.cjs) in that work directory, in the app's JSON mode (no MONGODB_URI),
 *      on a local port.
 *   3. calls the read APIs of Dashboard, Students, Attendance, Fees, Payments, Homework and Reports with real role
 *      tokens, and records median / p95 latency, response size (raw and gzip) and a hash of the normalised body.
 *   4. `--compare a.json b.json` prints a before/after table and states whether every response body is IDENTICAL.
 *
 * Usage
 *   node scripts/bench-backend-api.mjs run --server dist/server.cjs --label after --out /tmp/bench [--students 1200] [--runs 15] [--port 3199]
 *   node scripts/bench-backend-api.mjs compare /tmp/bench/before.json /tmp/bench/after.json
 *
 * Latency here is server CPU + serialisation on loopback. It does NOT include MongoDB or network time.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const mode = argv[0];
const opt = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : def; };

// ---------------------------------------------------------------------------------------------------------------------
// deterministic data scaling
// ---------------------------------------------------------------------------------------------------------------------
function rngFrom(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const readJson = (dir, f, def) => { try { const t = fs.readFileSync(path.join(dir, f), 'utf8'); return t.trim() ? JSON.parse(t) : def; } catch { return def; } };
const iso = (d) => d.toISOString().slice(0, 10);
const istToday = () => iso(new Date(Date.now() + 5.5 * 3600e3));
const addDays = (s, n) => iso(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400e3));
const MONTHS = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January'];

export function scaleData(dataDir, students = 1200, seed = 7) {
  const rnd = rngFrom(seed);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const classes = readJson(dataDir, 'classes.json', []).filter((c) => (c.status || 'ACTIVE') === 'ACTIVE');
  const tplStudents = readJson(dataDir, 'students.json', []);
  const tplLedger = readJson(dataDir, 'feeLedgers.json', []).find((l) => l.status === 'PENDING') || {};
  const tplPayment = readJson(dataDir, 'feePayments.json', [])[0] || {};
  const tplHw = readJson(dataDir, 'homework.json', [])[0] || {};
  const subjects = readJson(dataDir, 'subjects.json', []);
  const staff = readJson(dataDir, 'staff.json', []);
  const session = '2026-2027';
  const today = istToday();
  const out = { students: [], attendance: [], feeLedgers: [], feePayments: [], homework: [] };

  for (let i = 0; i < students; i++) {
    const t = tplStudents[i % tplStudents.length] || {};
    const cls = classes[i % classes.length];
    const secs = (cls.detailedSections?.length ? cls.detailedSections.map((d) => d.name) : cls.sections?.length ? cls.sections : ['A']);
    const sec = secs[i % secs.length];
    const { _id, ...rest } = t;
    const status = rnd() < 0.93 ? 'ACTIVE' : pick(['INACTIVE', 'WITHDRAWN', 'TRANSFERRED']);
    out.students.push({
      ...rest,
      id: `bench-st-${i}`,
      name: `${t.firstName || 'Student'} ${t.lastName || 'Name'} ${i}`,
      firstName: `${t.firstName || 'Student'}${i}`,
      admissionNumber: String(70000000 + i),
      registrationNumber: `PDS2026${String(cls.numericOrder ?? 0).padStart(2, '0')}${String(i).padStart(4, '0')}`,
      classId: cls.id, className: cls.name, section: sec,
      rollNumber: String((Math.floor(i / classes.length) % 45) + 1),
      status, academicSession: session,
      parentPhone: String(9100000000 + i), fatherMobile: String(9100000000 + i), mobile: String(9200000000 + i),
      hostelRequired: false, hostelId: '', hostelRoomId: null, hostelStatus: 'VACATED', updatedAt: `${addDays(today, -Math.floor(rnd() * 40))}T06:00:00.000Z`,
    });
  }
  const active = out.students.filter((s) => s.status === 'ACTIVE');

  // attendance: ~150 school days per active student (Sundays skipped)
  const days = [];
  for (let d = 0, n = 0; n < 150; d++) { const day = addDays(today, -d); if (new Date(`${day}T00:00:00Z`).getUTCDay() !== 0) { days.push(day); n++; } }
  for (const s of active) {
    for (const day of days) {
      const r = rnd();
      out.attendance.push({
        id: `bench-att-${s.id}-${day}`, date: day, classId: s.classId, section: s.section, studentId: s.id, studentName: s.name,
        rollNumber: s.rollNumber, status: r < 0.9 ? 'PRESENT' : r < 0.96 ? 'ABSENT' : r < 0.98 ? 'LATE' : 'LEAVE', academicSession: session,
        updatedAt: `${day}T08:30:00.000Z`,
      });
    }
  }
  // fee bills: 10 months per active student, ~70% paid, some partial, rest overdue/pending
  let receipt = 1000;
  for (const s of active) {
    for (let m = 0; m < 10; m++) {
      const amount = 2800 + (Number(s.rollNumber) % 5) * 100;
      const r = rnd();
      const status = r < 0.62 ? 'PAID' : r < 0.72 ? 'PARTIAL' : m < 7 ? 'OVERDUE' : 'PENDING';
      const paid = status === 'PAID' ? amount : status === 'PARTIAL' ? Math.floor(amount / 2) : 0;
      const dueDate = addDays(today, -(9 - m) * 30);
      const id = `bench-fl-${s.id}-${m}`;
      const led = {
        ...tplLedger, id, invoiceNumber: `INV-B${m}-${s.id.slice(9)}`, studentId: s.id, admissionNumber: s.admissionNumber, studentName: s.name,
        className: s.className, classId: s.classId, section: s.section, academicSession: session, feeMonth: `${MONTHS[m]} ${m < 9 ? 2026 : 2027}`,
        monthYear: `${MONTHS[m]} ${m < 9 ? 2026 : 2027}`, billingPeriod: `${MONTHS[m]} ${m < 9 ? 2026 : 2027}`, feeType: `Monthly School Fee (${MONTHS[m]})`,
        amount, total: amount, totalAmount: amount, paidAmount: paid, pendingAmount: amount - paid, status, dueDate, createdAt: `${dueDate}T00:00:00.000Z`,
        updatedAt: `${dueDate}T00:00:00.000Z`,
      };
      delete led._id;
      out.feeLedgers.push(led);
      if (paid > 0) {
        const payDate = status === 'PAID' && rnd() < 0.02 ? today : addDays(dueDate, Math.floor(rnd() * 10) - 5);
        out.feePayments.push({
          ...tplPayment, id: `bench-fp-${id}`, receiptNumber: `REC-2026-${receipt++}`, studentId: s.id, studentName: s.name, admissionNumber: s.admissionNumber,
          className: s.className, section: s.section, amount: paid, feeType: led.feeType, academicSession: session, paymentMethod: pick(['CASH', 'UPI', 'CHEQUE']),
          paymentDate: payDate, ledgerId: id, invoiceNumber: led.invoiceNumber, feeMonth: led.feeMonth, billingPeriod: led.feeMonth,
          balanceDue: amount - paid, totalBill: amount, baseDue: amount, createdAt: `${payDate}T09:00:00.000Z`,
        });
      }
    }
  }
  // homework: ~2500, spread over class / section / subject
  const teachers = staff.length ? staff : [{ id: 't', name: 'Teacher' }];
  for (let i = 0; i < 2500; i++) {
    const cls = classes[i % classes.length];
    const sec = (cls.detailedSections?.[0]?.name) || (cls.sections?.[0]) || 'A';
    const sub = subjects[i % Math.max(1, subjects.length)] || { id: 's-1', name: 'Mathematics' };
    const assigned = addDays(today, -Math.floor(rnd() * 120));
    const { _id, ...hw } = tplHw;
    out.homework.push({
      ...hw, id: `bench-hw-${i}`, classId: cls.id, className: cls.name, section: sec, subjectId: sub.id, subjectName: sub.name,
      title: `Exercise ${i % 60} - ${sub.name}`, instructions: `Complete exercise ${i % 60} and revise the notes written in class.`.repeat(2),
      assignedDate: assigned, dueDate: addDays(assigned, 1 + (i % 6)), teacherId: teachers[i % teachers.length].id, teacherName: teachers[i % teachers.length].name,
      status: 'ASSIGNED', academicSession: session, createdAt: `${assigned}T07:00:00.000Z`, updatedAt: `${assigned}T07:00:00.000Z`,
    });
  }
  return out;
}

export function writeScaled(workDir, studentsN) {
  const dataSrc = path.join(REPO, 'data');
  const dataDst = path.join(workDir, 'data');
  fs.cpSync(dataSrc, dataDst, { recursive: true });
  const s = scaleData(dataSrc, studentsN);
  fs.writeFileSync(path.join(dataDst, 'students.json'), JSON.stringify(s.students));
  fs.writeFileSync(path.join(dataDst, 'attendance.json'), JSON.stringify(s.attendance));
  fs.writeFileSync(path.join(dataDst, 'feeLedgers.json'), JSON.stringify(s.feeLedgers));
  fs.writeFileSync(path.join(dataDst, 'feePayments.json'), JSON.stringify(s.feePayments));
  fs.writeFileSync(path.join(dataDst, 'homework.json'), JSON.stringify(s.homework));
  // Parent accounts already exist in a running school (created at admission). Without them the app would hash one
  // password per parent, synchronously, on the first parent request: a cold-start effect that is not what is measured here.
  const hash = bcrypt.hashSync('01-01-2015', 10);
  const parents = new Map();
  for (const st of s.students) {
    // the app creates one parent account per distinct phone on the student record (parent, father, mother, guardian, student mobile)
    for (const ph of new Set([st.parentPhone, st.fatherMobile, st.mobile].filter(Boolean))) {
      const p = parents.get(ph) || { id: `parent-${ph}`, parentName: st.parentName || 'Parent', phone: ph, studentIds: [], loginEnabled: true, accountStatus: 'ACTIVE', passwordHash: hash, failedLoginAttempts: 0 };
      if (!p.studentIds.includes(st.id)) p.studentIds.push(st.id);
      parents.set(ph, p);
    }
  }
  fs.writeFileSync(path.join(dataDst, 'parentAccounts.json'), JSON.stringify([...parents.values()]));
  return { students: s.students.length, attendance: s.attendance.length, ledgers: s.feeLedgers.length, payments: s.feePayments.length, homework: s.homework.length, active: s.students.filter((x) => x.status === 'ACTIVE').length };
}

// ---------------------------------------------------------------------------------------------------------------------
// http helpers
// ---------------------------------------------------------------------------------------------------------------------
function request(port, pathname, token, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const req = http.get({ host: '127.0.0.1', port, path: pathname, headers: { Authorization: `Bearer ${token}`, 'Accept-Encoding': 'gzip', ...extraHeaders } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const ms = performance.now() - t0;
        let body = Buffer.concat(chunks);
        const wire = body.length;
        try { if (res.headers['content-encoding'] === 'gzip') body = zlib.gunzipSync(body); } catch { /* keep raw */ }
        resolve({ status: res.statusCode, ms, wire, raw: body.length, body, headers: res.headers });
      });
    });
    req.on('error', reject);
    req.setTimeout(20000, () => req.destroy(new Error('timeout')));
  });
}
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const p95 = (a) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * 0.95))];

/** Same JSON with volatile fields removed and keys sorted, so two runs can be compared byte for byte. */
const VOLATILE = new Set(['generatedAt', 'serverTime', 'now', 'timestamp', 'fetchedAt', 'requestId', 'exportedAt', 'asOf', 'generatedOn', 'createdAt', 'updatedAt']);
function normalise(v) {
  if (Array.isArray(v)) return v.map(normalise);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) if (!VOLATILE.has(k)) o[k] = normalise(v[k]);
    return o;
  }
  // ids the fee engine mints at boot end in a 13-digit millisecond timestamp (e.g. fl-adm-<student>-<ms>)
  if (typeof v === 'string') return v.replace(/-\d{13}$/, '-<ts>');
  return v;
}
const hashBody = (buf) => {
  try { return crypto.createHash('sha1').update(JSON.stringify(normalise(JSON.parse(buf.toString('utf8'))))).digest('hex').slice(0, 16); }
  catch { return crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16); }
};

// ---------------------------------------------------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------------------------------------------------
async function run() {
  const serverPath = path.resolve(opt('server', path.join(REPO, 'dist/server.cjs')));
  const label = opt('label', 'run');
  const outDir = path.resolve(opt('out', path.join(os.tmpdir(), 'bench-out')));
  const studentsN = Number(opt('students', 1200));
  const runs = Number(opt('runs', 15));
  const port = Number(opt('port', 3199));
  fs.mkdirSync(outDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pds-bench-'));
  const sizes = writeScaled(work, studentsN);
  console.log(`[bench] ${label}: work dir ${work}`);
  console.log(`[bench] dataset: ${JSON.stringify(sizes)}`);

  const secret = 'bench-secret-not-a-real-secret-0123456789abcdef';
  const env = { ...process.env, JWT_SECRET: secret, PORT: String(port), NODE_ENV: 'production', DISABLE_QUERY_INDEX_SETUP: 'true' };
  delete env.MONGODB_URI;
  const t0 = performance.now();
  const child = spawn(process.execPath, [serverPath], { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const stop = () => { try { child.kill('SIGKILL'); } catch { /* gone */ } };
  process.on('exit', stop);

  const sign = (role, extra = {}) => jwt.sign({ userId: `bench-${role.toLowerCase()}`, role, iat: Math.floor(Date.now() / 1000), ...extra }, secret, { expiresIn: '2h' });
  const admin = sign('SUPER_ADMIN');
  for (let i = 0; i < 240; i++) {
    try { const r = await request(port, '/api/settings', admin); if (r.status === 200) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
    if (i === 239) { console.error(log.slice(-2000)); stop(); process.exit(2); }
  }
  console.log(`[bench] server ready after ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  await new Promise((r) => setTimeout(r, 15000)); // let boot-time background jobs (fee engine, sync) settle

  // pick real ids from the running server
  const studentsRes = JSON.parse((await request(port, '/api/students?limit=3000', admin)).body.toString('utf8'));
  const list = studentsRes.data || studentsRes;
  const sample = list.find((s) => s.status === 'ACTIVE' && s.id.startsWith('bench-st-')) || list[0];
  const classId = sample.classId, section = sample.section, sid = sample.id;
  const staffList = JSON.parse((await request(port, '/api/teachers', admin)).body.toString('utf8'));
  const teacher = (Array.isArray(staffList) ? staffList : []).find((t) => /TEACHER/i.test(String(t.role || t.portalRole)) && t.loginEnabled !== false) || staffList[0];
  const teacherTok = sign('TEACHER', { employeeId: teacher?.employeeId });
  const accountant = sign('ACCOUNTANT');
  const parent = sign('PARENT', { studentId: sid, activeStudentId: sid, linkedStudentIds: [sid] });
  const today = istToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const q = encodeURIComponent;

  const cases = [
    // Dashboard & analytics
    ['dashboard.summary', '/api/dashboard/summary', admin],
    ['dashboard.summary (accountant)', '/api/dashboard/summary', accountant],
    ['reports.analytics', '/api/reports/analytics', admin],
    ['reports.analytics class+section', `/api/reports/analytics?classId=${q(classId)}&section=${q(section)}`, admin],
    ['reports.analytics date window', `/api/reports/analytics?dateFrom=${monthStart}&dateTo=${today}`, admin],
    // Students
    ['students.list limit=2000 (app login)', '/api/students?limit=2000', admin],
    ['students.list page 1 limit 50', '/api/students?page=1&limit=50', admin],
    ['students.list class+section', `/api/students?classId=${q(classId)}&section=${q(section)}&limit=100`, admin],
    ['students.list search', '/api/students?search=sharma&page=1&limit=50', admin],
    ['students.list status=ACTIVE page 3', '/api/students?status=ACTIVE&page=3&limit=50', admin],
    ['students.list (teacher)', '/api/students?limit=2000', teacherTok],
    ['students.list (parent)', '/api/students', parent],
    ['students.stats', '/api/students/stats', admin],
    ['students.by id', `/api/students/${sid}`, admin],
    // Attendance
    ['attendance.list from=month', `/api/attendance?from=${monthStart}`, admin],
    ['attendance.list class+date', `/api/attendance?classId=${q(classId)}&section=${q(section)}&date=${today}`, admin],
    ['attendance.list all (legacy)', '/api/attendance', admin],
    ['attendance.summary month', `/api/attendance/summary?from=${monthStart}&to=${today}`, admin],
    ['attendance.roster', `/api/attendance/roster?classId=${q(classId)}&section=${q(section)}&date=${today}`, admin],
    ['attendance.student-calendar', `/api/attendance/student-calendar/${sid}`, admin],
    ['attendance.list (parent)', `/api/attendance?studentId=${sid}`, parent],
    // Fees, payments, transactions
    ['fees.payments all (legacy)', '/api/fees/payments', admin],
    ['fees.payments page 1 limit 50', '/api/fees/payments?page=1&limit=50', admin],
    ['fees.payments limit=100', '/api/fees/payments?limit=100', admin],
    ['fee-ledgers all (legacy)', '/api/fee-ledgers', admin],
    ['fee-ledgers current session', '/api/fee-ledgers?academicSession=current', admin],
    ['fee-ledgers.summary', '/api/fee-ledgers/summary', admin],
    ['fee-ledgers.by student', `/api/fee-ledgers/student/${sid}`, admin],
    ['fees.by student', `/api/fees/student/${sid}`, admin],
    ['fee-ledgers (parent)', '/api/fee-ledgers', parent],
    ['payments-dashboard.overview', '/api/fees/payments-dashboard/overview', admin],
    ['payments-dashboard.transactions p1', '/api/fees/payments-dashboard/transactions?page=1&pageSize=25', admin],
    ['payments-dashboard.filter-options', '/api/fees/payments-dashboard/filter-options', admin],
    // Homework
    ['homework.list (legacy)', '/api/homework', admin],
    ['homework.list (teacher)', '/api/homework', teacherTok],
    ['homework.list (parent)', '/api/homework', parent],
    ['homework.options', '/api/homework/options', admin],
  ];

  const results = [];
  for (const [name, p, tok] of cases) {
    const times = [];
    let last;
    try {
      for (let i = 0; i < runs + 2; i++) {
        last = await request(port, p, tok);
        if (i >= 2) times.push(last.ms); // first two are warm-up
      }
    } catch (e) {
      console.log(`ERR  ${name.padEnd(42)} ${e.message}`);
      results.push({ name, path: p, status: 'ERR', medianMs: 0, p95Ms: 0, rawBytes: 0, wireBytes: 0, bodyHash: `ERR:${e.message}` });
      if (child.exitCode !== null) { console.error('[bench] server process died:\n' + log.slice(-1500)); break; }
      continue;
    }
    const row = { name, path: p.replace(/bench-st-\d+/, 'bench-st-N'), status: last.status, medianMs: +median(times).toFixed(2), p95Ms: +p95(times).toFixed(2), rawBytes: last.raw, wireBytes: last.wire, bodyHash: hashBody(last.body) };
    results.push(row);
    fs.mkdirSync(path.join(outDir, `${label}-bodies`), { recursive: true });
    fs.writeFileSync(path.join(outDir, `${label}-bodies`, `${results.length - 1}.json`), last.body);
    console.log(`${String(last.status).padEnd(4)} ${name.padEnd(42)} median ${String(row.medianMs).padStart(8)} ms  p95 ${String(row.p95Ms).padStart(8)} ms  ${(last.raw / 1024).toFixed(1).padStart(9)} KB raw  ${(last.wire / 1024).toFixed(1).padStart(9)} KB wire`);
  }

  // burst: 20 simultaneous dashboard + students-stats requests (what happens when many staff open the app together)
  const burst = async (p, tok, n) => { const t = performance.now(); await Promise.all(Array.from({ length: n }, () => request(port, p, tok))); return performance.now() - t; };
  const burstDash = await burst('/api/dashboard/summary', admin, 20);
  const burstRep = await burst('/api/reports/analytics', admin, 10);
  const burstStu = await burst('/api/students?limit=2000', admin, 20);
  console.log(`[bench] burst 20x dashboard ${burstDash.toFixed(0)} ms, 10x reports ${burstRep.toFixed(0)} ms, 20x students list ${burstStu.toFixed(0)} ms (total wall time)`);

  fs.writeFileSync(path.join(outDir, `${label}.json`), JSON.stringify({ label, node: process.version, dataset: sizes, runs, results, burst: { dashboard20: +burstDash.toFixed(0), reports10: +burstRep.toFixed(0), students20: +burstStu.toFixed(0) } }, null, 2));
  stop();
  fs.rmSync(work, { recursive: true, force: true });
}

function compare() {
  const [a, b] = [argv[1], argv[2]].map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const rows = [];
  let identical = 0, different = 0;
  for (const r of b.results) {
    const o = a.results.find((x) => x.name === r.name);
    if (!o) continue;
    const same = o.bodyHash === r.bodyHash && o.status === r.status;
    same ? identical++ : different++;
    rows.push(`| ${r.name} | ${o.medianMs} | ${r.medianMs} | ${o.medianMs > 0 ? (o.medianMs / Math.max(r.medianMs, 0.01)).toFixed(1) + 'x' : '-'} | ${(o.rawBytes / 1024).toFixed(1)} | ${(r.rawBytes / 1024).toFixed(1)} | ${same ? 'identical' : 'DIFFERENT'} |`);
  }
  console.log(`dataset (before): ${JSON.stringify(a.dataset)}`);
  console.log('| endpoint | before median ms | after median ms | speed-up | before KB | after KB | response body |');
  console.log('|---|---:|---:|---:|---:|---:|---|');
  console.log(rows.join('\n'));
  console.log(`\nburst wall time (ms) before: ${JSON.stringify(a.burst)}  after: ${JSON.stringify(b.burst)}`);
  console.log(`responses identical: ${identical}, different: ${different}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (mode === 'run') await run();
  else if (mode === 'compare') compare();
  else { console.error('usage: run --server <server.cjs> --label <name> --out <dir> | compare <a.json> <b.json>'); process.exit(2); }
}
