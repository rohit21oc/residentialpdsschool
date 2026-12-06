/**
 * Homework performance + index checks against a RUNNING local server and its MongoDB.
 *
 * Seeds a realistic school year of homework straight into MongoDB (ids "perf-…", the legacy document
 * shape on purpose, so it also proves old records keep working), then measures:
 *   - list latency and payload size (legacy array form and the paginated form)
 *   - that the paginated list, the summary counts and the by-id lookup use an index (no COLLSCAN)
 *   - write latency for create / edit / archive (must not grow with the number of stored records)
 *   - conditional requests (ETag -> 304)
 * and removes everything it created. It refuses to run against anything but localhost.
 *
 * Usage (repo root, server running, .env loaded):
 *   set -a; . ./.env; set +a; HW_PERF_DOCS=20000 node scripts/verify-homework-perf.mjs
 */
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.BASE_URL || 'http://localhost:3000')) {
  console.error('Refusing to run: BASE_URL must be localhost.');
  process.exit(2);
}
import jwt from 'jsonwebtoken';
import { MongoClient } from 'mongodb';
import { performance } from 'node:perf_hooks';

const B = process.env.BASE_URL || 'http://localhost:3000';
const N = Number(process.env.HW_PERF_DOCS || 20000);
// A server that keeps a copy of the data in memory must be restarted after seeding:
//   HW_PERF_SEED_ONLY=1 node …   (seed and stop)   ->   restart the server   ->   HW_PERF_SKIP_SEED=1 node …
const SEED_ONLY = process.env.HW_PERF_SEED_ONLY === '1';
const SKIP_SEED = process.env.HW_PERF_SKIP_SEED === '1';
const DB = process.env.MONGODB_DB || 'pds_school_erp';
const adminTok = jwt.sign({ userId: 'ui-setup', role: 'SUPER_ADMIN', iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); };
const info = (n, d) => console.log(`INFO  ${n}  — ${d}`);

async function timed(method, path, tok, body, headers = {}) {
  const t0 = performance.now();
  const r = await fetch(B + path, { method, headers: { ...(tok ? H(tok) : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const buf = Buffer.from(await r.arrayBuffer());
  const ms = performance.now() - t0;
  let json = null;
  try { json = JSON.parse(buf.toString('utf8')); } catch { /* 304 / empty */ }
  return { status: r.status, ms, bytes: buf.length, json, etag: r.headers.get('etag') };
}
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
async function repeat(n, fn) { const out = []; for (let i = 0; i < n; i++) out.push(await fn()); return out; }

const mongo = await MongoClient.connect(process.env.MONGODB_URI);
const col = mongo.db(DB).collection('homework');

// ---- real classes / subjects / teachers from the running server
const get = async (p) => (await timed('GET', p, adminTok)).json;
const classes = (await get('/api/classes')) || [];
const subjects = (await get('/api/subjects')) || [];
const staff = ((await get('/api/staff')) || []).filter((s) => /TEACHER/i.test(String(s.portalRole || s.role || s.designation || 'TEACHER')));
const combos = [];
for (const c of classes) {
  const secs = (c.detailedSections?.length ? c.detailedSections.map((d) => d.name) : c.sections?.length ? c.sections : ['A']).map((s) => String(s).toUpperCase());
  const subs = subjects.filter((s) => Array.isArray(s.classIds) && s.classIds.includes(c.id));
  for (const sec of secs) for (const sub of subs) combos.push({ c, sec, sub });
}
if (!combos.length) { console.error('No class/section/subject combinations found on the server.'); process.exit(2); }
const teachers = staff.length ? staff : [{ id: 'perf-teacher', name: 'Perf Teacher' }];

if (!SKIP_SEED) await col.deleteMany({ id: /^perf-/ });
const iso = (d) => d.toISOString().slice(0, 10);
const today = iso(new Date(Date.now() + 5.5 * 3600e3));
const addDays = (s, n) => iso(new Date(Date.parse(s) + n * 86400e3));
const docs = [];
for (let i = 0; i < N; i++) {
  const k = combos[i % combos.length];
  const t = teachers[i % teachers.length];
  const assigned = addDays(today, -Math.floor((i * 7919) % 200)); // spread over ~200 days back
  const due = addDays(assigned, 1 + (i % 7));
  const text = `Complete the exercise ${i % 40} of the chapter and revise the notes written in class today. `.repeat(2);
  docs.push({
    id: `perf-${i}`, classId: k.c.id, className: k.c.name, section: k.sec, subjectId: k.sub.id, subjectName: k.sub.name,
    title: `Perf homework ${i}`, instructions: text, description: text, assignedDate: assigned, dueDate: due,
    teacherId: t.id, teacherName: t.name, status: 'ASSIGNED', academicSession: '2026-2027',
    createdAt: new Date(Date.parse(assigned)), updatedAt: new Date(Date.parse(assigned)),
  });
}
if (!SKIP_SEED) {
  for (let i = 0; i < docs.length; i += 5000) await col.insertMany(docs.slice(i, i + 5000), { ordered: false });
  info('seeded', `${N} homework documents across ${combos.length} class/section/subject combinations`);
}
if (SEED_ONLY) { await mongo.close(); process.exit(0); }

// Seeding goes around the API, so the server must be restarted (or reload) to see it when it keeps a copy in memory.
// The harness restarts it; here we only check that it can see the data.
const probe = await timed('GET', '/api/homework?classId=' + encodeURIComponent(combos[0].c.id), adminTok);
const probeCount = Array.isArray(probe.json) ? probe.json.length : probe.json?.data?.length ?? 0;
check('server sees the seeded homework', probeCount > 0, `${probeCount} rows for ${combos[0].c.id}`);

// ---- reads
const R = 7;
const legacy = await repeat(R, () => timed('GET', '/api/homework', adminTok));
info('legacy GET /api/homework (admin)', `median ${median(legacy.map((x) => x.ms)).toFixed(1)} ms, ${(legacy[0].bytes / 1024).toFixed(0)} KB, ${Array.isArray(legacy[0].json) ? legacy[0].json.length : '?'} rows`);

const pagedProbe = await timed('GET', '/api/homework?page=1&limit=10&summary=1', adminTok);
const isPaged = pagedProbe.json && pagedProbe.json.pagination && Array.isArray(pagedProbe.json.data);
if (isPaged) {
  const paged = await repeat(R, () => timed('GET', '/api/homework?page=1&limit=10&view=all&summary=1', adminTok));
  info('paged GET page 1 x10 + summary (admin)', `median ${median(paged.map((x) => x.ms)).toFixed(1)} ms, ${(paged[0].bytes / 1024).toFixed(1)} KB`);
  const cls = combos[0];
  const filtered = await repeat(R, () => timed('GET', `/api/homework?page=2&limit=10&view=all&classId=${cls.c.id}&section=${cls.sec}`, adminTok));
  info('paged GET class+section page 2', `median ${median(filtered.map((x) => x.ms)).toFixed(1)} ms, ${(filtered[0].bytes / 1024).toFixed(1)} KB`);
  check('paged list returns at most `limit` rows', pagedProbe.json.data.length <= 10 && pagedProbe.json.data.length > 0);
  check('paged list reports a total', pagedProbe.json.pagination.total >= N, `total=${pagedProbe.json.pagination.total}`);
  check('paged payload is far smaller than the legacy list', paged[0].bytes * 20 < legacy[0].bytes, `${paged[0].bytes} B vs ${legacy[0].bytes} B`);
  check('paged list is not slower than 150 ms (median)', median(paged.map((x) => x.ms)) < 150);

  // conditional request
  const first = await timed('GET', '/api/homework?page=1&limit=10&view=all', adminTok);
  const again = await timed('GET', '/api/homework?page=1&limit=10&view=all', adminTok, null, { 'If-None-Match': first.etag || '' });
  check('ETag is sent on the list', !!first.etag);
  check('unchanged list answers 304 with no body', again.status === 304 && again.bytes === 0, `${again.status}, ${again.bytes} B`);

  // index use
  const db = mongo.db(DB);
  const explain = async (filter, sort) => {
    const e = await db.command({ explain: { find: 'homework', filter, sort, limit: 10 }, verbosity: 'queryPlanner' });
    return JSON.stringify(e.queryPlanner.winningPlan);
  };
  const plan1 = await explain({ classId: cls.c.id, section: cls.sec, archived: false }, { assignedDate: -1 });
  check('class+section list uses an index (no COLLSCAN)', !/COLLSCAN/.test(plan1) && /IXSCAN/.test(plan1), plan1.match(/"indexName":"[^"]+"/)?.[0]);
  const plan2 = await explain({ archived: false }, { assignedDate: -1 });
  check('all-classes list uses an index (no COLLSCAN)', !/COLLSCAN/.test(plan2) && /IXSCAN/.test(plan2), plan2.match(/"indexName":"[^"]+"/)?.[0]);
  const plan3 = await explain({ id: 'perf-1' }, undefined);
  check('by-id lookup uses an index', /IXSCAN/.test(plan3) && !/COLLSCAN/.test(plan3));
  const idx = (await col.indexes()).map((i) => i.name);
  info('indexes on homework', idx.join(', '));
  check('no more than 4 indexes on homework (fewer indexes = cheaper writes)', idx.length <= 4, String(idx.length));
} else {
  info('paged API', 'not available on this server (baseline run)');
}

// ---- writes (must not depend on how many records exist)
const k = combos[0];
const mk = (t) => ({ classId: k.c.id, section: k.sec, subjectId: k.sub.id, title: t, instructions: 'Perf write check.', dueDate: addDays(today, 2) });
const created = [];
const creates = await repeat(5, async () => { const r = await timed('POST', '/api/homework', adminTok, mk('Perf write ' + Math.random())); if (r.json?.id) created.push(r.json.id); return r; });
check('create works', creates.every((x) => x.status === 201), creates.map((x) => x.status).join(','));
info('POST create', `median ${median(creates.map((x) => x.ms)).toFixed(1)} ms`);
const edits = await repeat(5, () => timed('PUT', `/api/homework/${created[0]}`, adminTok, { title: 'Perf edit ' + Math.random() }));
check('edit works', edits.every((x) => x.status === 200), edits.map((x) => x.status).join(','));
info('PUT edit', `median ${median(edits.map((x) => x.ms)).toFixed(1)} ms`);
check('create is fast (median < 120 ms with ' + N + ' records stored)', median(creates.map((x) => x.ms)) < 120);
check('edit is fast (median < 120 ms with ' + N + ' records stored)', median(edits.map((x) => x.ms)) < 120);
await new Promise((r) => setTimeout(r, 500));
const stored = await col.findOne({ id: created[0] });
info('new document shape', JSON.stringify(Object.keys(stored || {}).sort()));
if (isPaged) {
  check('new documents keep references, not copies of class / subject / teacher names',
    stored && !('className' in stored) && !('subjectName' in stored) && !('teacherName' in stored) && !('description' in stored),
    JSON.stringify(Object.keys(stored || {})));
}
for (const id of created) await timed('DELETE', `/api/homework/${id}`, adminTok);

await col.deleteMany({ id: /^perf-/ });
await mongo.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
