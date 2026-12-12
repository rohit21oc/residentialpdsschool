/**
 * Startup / memory behaviour checks against a RUNNING local server and its MongoDB.
 *
 * What it proves (all compared with MongoDB itself as the source of truth):
 *   1. The audit log API returns exactly what a full scan of the collection would, although the server only keeps
 *      the newest AUDIT_MEMORY_WINDOW entries in memory: paginated list, legacy unpaginated list, filtered and
 *      bigger-than-window requests.
 *   2. New audit entries are still written to MongoDB when the in-memory window is trimmed (nothing is lost).
 * Startup writes are measured with the MongoDB profiler instead; see docs/STARTUP_PERFORMANCE.md.
 *
 * Needs an audit_logs collection with MORE entries than the window. Start the server with a small window to
 * exercise every path, e.g.  AUDIT_MEMORY_WINDOW=300  (the server enforces a minimum of 200).
 *
 * Usage:  set -a; . ./.env; set +a; AUDIT_MEMORY_WINDOW=300 node scripts/verify-startup-memory.mjs
 * Refuses to run against anything but localhost.
 */
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.BASE_URL || 'http://localhost:3000')) {
  console.error('Refusing to run: BASE_URL must be localhost.');
  process.exit(2);
}
import jwt from 'jsonwebtoken';
import { MongoClient } from 'mongodb';

const B = process.env.BASE_URL || 'http://localhost:3000';
const WINDOW = Math.max(200, Number(process.env.AUDIT_MEMORY_WINDOW) || 2000);
const tok = jwt.sign({ userId: 'ui-setup', role: 'SUPER_ADMIN', iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); };
const api = async (p, init) => { const r = await fetch(B + p, { headers: H, ...init }); return { status: r.status, json: await r.json().catch(() => null) }; };
const ids = (rows) => (rows || []).map((r) => r.id);

const mongo = await MongoClient.connect(process.env.MONGODB_URI);
const logs = mongo.db(process.env.MONGODB_DB || 'pds_school_erp').collection('audit_logs');
const total = await logs.countDocuments();
console.log(`audit_logs holds ${total} entries; server memory window = ${WINDOW}`);
if (total <= WINDOW + 50) {
  console.error(`Need more than ${WINDOW + 50} audit entries to exercise the window; seed more and restart the server.`);
  process.exit(2);
}
const truth = (filter, n) => logs.find(filter).sort({ timestamp: -1 }).limit(n).project({ id: 1, _id: 0 }).toArray().then((r) => r.map((x) => x.id));

// 1a. paginated list = MongoDB
{
  const r = await api('/api/audit-logs?page=1&pageSize=25');
  check('paginated audit list: 200 and 25 rows', r.status === 200 && r.json?.data?.length === 25, `status ${r.status}`);
  check('paginated total equals the real collection size', r.json?.pagination?.total === total, `${r.json?.pagination?.total} vs ${total}`);
  check('paginated rows are the newest 25', JSON.stringify(ids(r.json?.data)) === JSON.stringify(await truth({}, 25)));
  const deep = await api('/api/audit-logs?page=7&pageSize=50');
  const expected = (await logs.find({}).sort({ timestamp: -1 }).skip(300).limit(50).project({ id: 1, _id: 0 }).toArray()).map((x) => x.id);
  check('deep page (older than the memory window) is correct', JSON.stringify(ids(deep.json?.data)) === JSON.stringify(expected));
}
// 1b. legacy unpaginated list
{
  const r = await api('/api/audit-logs');
  check('legacy list (default 500) returns the newest 500', r.status === 200 && JSON.stringify(ids(r.json)) === JSON.stringify(await truth({}, 500)), `${r.json?.length} rows`);
  const small = await api('/api/audit-logs?limit=40');
  check('legacy list with a small limit is served correctly', JSON.stringify(ids(small.json)) === JSON.stringify(await truth({}, 40)));
  const big = await api('/api/audit-logs?limit=1500');
  check('legacy list bigger than the window comes from MongoDB (full history)', big.json?.length === 1500 && JSON.stringify(ids(big.json)) === JSON.stringify(await truth({}, 1500)), `${big.json?.length} rows`);
  const f = await api('/api/audit-logs?entity=Attendance&action=CREATE&limit=300');
  const fTruth = await truth({ entity: 'Attendance', action: 'CREATE' }, 300);
  check('legacy filtered list searches the whole history, not just the window', JSON.stringify(ids(f.json)) === JSON.stringify(fTruth) && fTruth.length > 0, `${f.json?.length} rows`);
  const s = await api('/api/audit-logs?search=' + encodeURIComponent('42') + '&limit=100');
  const sTruth = await truth({ $or: ['userName', 'action', 'entity', 'details', 'ipAddress'].map((k) => ({ [k]: /42/i })) }, 100);
  check('legacy text search matches MongoDB', JSON.stringify(ids(s.json)) === JSON.stringify(sTruth), `${s.json?.length} rows`);
}
// 2. writes are not lost while memory is trimmed
{
  const N = 40; let ok = 0;
  for (let i = 0; i < N; i++) {
    const r = await api('/api/audit-logs', { method: 'POST', body: JSON.stringify({ action: 'DELETE', entity: 'StartupMemoryCheck', entityId: `smc-${Date.now()}-${i}`, details: `startup-memory check ${i}` }) });
    if (r.status === 200 || r.status === 201) ok++;
  }
  // Audit entries are persisted asynchronously: wait (up to 10 s) until they have all arrived.
  let mine = [];
  for (let t = 0; t < 40; t++) {
    mine = await logs.find({ entity: 'StartupMemoryCheck' }).project({ id: 1, _id: 0 }).toArray();
    if (mine.length >= ok) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  check('every accepted audit entry reached MongoDB (none lost to the trimmed window)', ok > 0 && mine.length === ok, `${mine.length} stored for ${ok} accepted requests`);
  // They must also be visible straight away in the list the server answers from memory.
  const r = await api('/api/audit-logs?limit=200');
  const seen = new Set(ids(r.json));
  check('the new entries are visible immediately in the newest-first list', mine.every((m) => seen.has(m.id)), `${mine.filter((m) => seen.has(m.id)).length}/${mine.length}`);
  await logs.deleteMany({ entity: 'StartupMemoryCheck' });
}
await mongo.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
