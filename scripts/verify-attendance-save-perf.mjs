/**
 * Attendance save performance, against a RUNNING local server and its MongoDB.
 *
 * Background: saving a class register looks each student's record up by { studentId, date }. Without an index that is
 * a full scan of the attendance collection per student (measured: 2.4 s to save 40 students with 150,000 rows). The
 * indexes are created by server/db/queryIndexes.ts at startup (create-if-missing, never dropped).
 *
 * This script seeds filler attendance rows (ids "perf-att-…", other students), then checks
 *   1. the lookups used by a save are answered by an index (explain: no COLLSCAN),
 *   2. saving a real class register for 40 days-ago dates stays fast with that many rows stored,
 * and removes everything it created. It refuses to run against anything but localhost.
 *
 * Usage (server running):  set -a; . ./.env; set +a; ATT_PERF_ROWS=120000 node scripts/verify-attendance-save-perf.mjs
 */
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.BASE_URL || 'http://localhost:3000')) {
  console.error('Refusing to run: BASE_URL must be localhost.');
  process.exit(2);
}
import jwt from 'jsonwebtoken';
import { MongoClient } from 'mongodb';
import { performance } from 'node:perf_hooks';

const B = process.env.BASE_URL || 'http://localhost:3000';
const ROWS = Number(process.env.ATT_PERF_ROWS || 120000);
const tok = jwt.sign({ userId: 'ui-setup', role: 'SUPER_ADMIN', iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); };
const api = async (m, p, body) => { const t0 = performance.now(); const r = await fetch(B + p, { method: m, headers: H, body: body && JSON.stringify(body) }); return { status: r.status, ms: performance.now() - t0, json: await r.json().catch(() => null) }; };

const mongo = await MongoClient.connect(process.env.MONGODB_URI);
const db = mongo.db(process.env.MONGODB_DB || 'pds_school_erp');
const att = db.collection('attendance');

// A real class + section with students, from the running server.
const all = (await api('GET', '/api/students?limit=2000')).json;
const list = Array.isArray(all) ? all : all?.students || all?.data || [];
const byKey = new Map();
for (const s of list) { if (!s.classId || s.status === 'INACTIVE') continue; const k = `${s.classId}|${String(s.section || 'A')}`; byKey.set(k, [...(byKey.get(k) || []), s]); }
const [key, group] = [...byKey.entries()].sort((a, b) => b[1].length - a[1].length)[0] || [];
if (!group || group.length < 5) { console.error('Need a class section with at least 5 students on the server.'); process.exit(2); }
const [classId, section] = key.split('|');
const students = group.slice(0, 40);

const existing = await att.countDocuments();
const need = Math.max(0, ROWS - existing);
if (need) {
  const start = Date.now(); let batch = [];
  for (let i = 0; i < need; i++) {
    const date = new Date(start - (30 + (i % 300)) * 864e5).toISOString().slice(0, 10);
    batch.push({ id: `perf-att-${i}`, date, classId: 'perf-class', section: 'A', studentId: `perf-stu-${i % 1000}`, status: 'PRESENT', markedBy: 'perf', createdAt: new Date(), updatedAt: new Date() });
    if (batch.length === 10000) { await att.insertMany(batch, { ordered: false }); batch = []; }
  }
  if (batch.length) await att.insertMany(batch, { ordered: false });
}
console.log(`attendance holds ${await att.countDocuments()} rows (${need} seeded by this script)`);

// 1. query plans
const plan = async (filter) => JSON.stringify((await db.command({ explain: { find: 'attendance', filter }, verbosity: 'queryPlanner' })).queryPlanner.winningPlan);
const p1 = await plan({ studentId: students[0].id, date: '2025-01-01' });
check('lookup by { studentId, date } uses an index', /IXSCAN/.test(p1) && !/COLLSCAN/.test(p1), p1.match(/"indexName":"[^"]+"/)?.[0]);
const p2 = await plan({ classId, section, date: '2025-01-01' });
check('register lookup by { classId, section, date } uses an index', /IXSCAN/.test(p2) && !/COLLSCAN/.test(p2), p2.match(/"indexName":"[^"]+"/)?.[0]);

// 2. save a register for 5 old dates
const dates = [1, 2, 3, 4, 5].map((d) => new Date(Date.now() - (700 + d) * 864e5).toISOString().slice(0, 10));
const times = [];
let allOk = true;
for (const date of dates) {
  const r = await api('POST', '/api/attendance', { date, classId, section, records: students.map((s) => ({ studentId: s.id, status: 'PRESENT' })) });
  times.push(r.ms); if (r.status !== 200) { allOk = false; console.log('  save failed:', r.status, JSON.stringify(r.json).slice(0, 120)); }
}
const med = [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
check('every attendance save succeeded', allOk);
check(`saving ${students.length} students stays fast with ${await att.countDocuments()} rows (median < 500 ms)`, med < 500, `median ${med.toFixed(0)} ms`);

// clean up what this script created
await att.deleteMany({ id: /^perf-att-/ });
await att.deleteMany({ date: { $in: dates }, studentId: { $in: students.map((s) => s.id) } });
await mongo.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
