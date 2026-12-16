/**
 * Verifies the MongoDB index work from docs/mongodb-index-audit (no database needed):
 *   npm run verify:mongodb-indexes
 * Optional extra check against a THROW-AWAY MongoDB (never production):
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run verify:mongodb-indexes
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import '../server/models/index.ts';
import {
  QUERY_INDEXES,
  NATIVE_STARTUP_INDEXES,
  defaultIndexName,
  planIndex,
  ensureQueryIndexes,
  type ExistingIndex,
  type IndexCollection,
  type IndexKey,
} from '../server/db/queryIndexes.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

// ── Schema declarations, read straight from the Mongoose models (no connection) ──
type Decl = { keys: IndexKey; opts: Record<string, any> };
const declared = new Map<string, Decl[]>(); // collection -> declarations
for (const name of mongoose.modelNames()) {
  const model = mongoose.model(name);
  const list: Decl[] = model.schema.indexes().map(([keys, opts]: any) => ({ keys, opts: opts || {} }));
  declared.set(model.collection.name, list);
}
const sig = (k: IndexKey) => Object.entries(k).map(([f, d]) => `${f}:${d}`).join(',');
const find = (col: string, keys: IndexKey) => (declared.get(col) || []).filter((d) => sig(d.keys) === sig(keys));
const optsOf = (o: Record<string, any> = {}) => JSON.stringify({ unique: !!o.unique, sparse: !!o.sparse, partial: o.partialFilterExpression || null });

// 1. no key is declared twice in any schema, and no single field is indexed in both directions
const dupes: string[] = [];
for (const [col, list] of declared) {
  const seen = new Map<string, number>();
  const single = new Map<string, number>();
  for (const d of list) {
    seen.set(sig(d.keys), (seen.get(sig(d.keys)) || 0) + 1);
    const f = Object.keys(d.keys);
    if (f.length === 1) single.set(f[0], (single.get(f[0]) || 0) + 1);
  }
  for (const [s, n] of seen) if (n > 1) dupes.push(`${col} ${s} x${n}`);
  for (const [f, n] of single) if (n > 1 && !dupes.some((x) => x.startsWith(`${col} ${f}:`))) dupes.push(`${col} ${f} (both directions)`);
}
check('no duplicate or conflicting index declarations in any schema', dupes.length === 0, dupes.join('; '));

// 2. the specific problems from the audit
check('fee_payments.receiptNumber: one declaration, unique', find('fee_payments', { receiptNumber: 1 }).length === 1 && !!find('fee_payments', { receiptNumber: 1 })[0].opts.unique);
check('notices.expiryDate: declared once', find('notices', { expiryDate: 1 }).length === 1);
check('sms_logs.idempotencyKey: declared once, unique', find('sms_logs', { idempotencyKey: 1 }).length === 1 && !!find('sms_logs', { idempotencyKey: 1 })[0].opts.unique);
check('audit_logs.timestamp: declared once, descending', find('audit_logs', { timestamp: -1 }).length === 1 && find('audit_logs', { timestamp: 1 }).length === 0);

// 3. schemas match what the startup builders really create (same key => same unique/sparse/partial)
for (const n of NATIVE_STARTUP_INDEXES) {
  const hit = find(n.collection, n.keys);
  if (!hit.length) continue; // native-only index (e.g. file_metadata.associatedEntity.id): nothing to compare
  check(`schema matches startup builder: ${n.collection}.${defaultIndexName(n.keys)}`, optsOf(hit[0].opts) === optsOf(n.options), `schema ${optsOf(hit[0].opts)} vs builder ${optsOf(n.options)}`);
}
const uname = find('users', { username: 1 })[0];
check('schema matches userIndexes.ts: users.username is a partial unique index', !!uname && !!uname.opts.unique && JSON.stringify(uname.opts.partialFilterExpression) === JSON.stringify({ username: { $type: 'string' } }));

// 4. every index this change builds is supported by the audit, declared in a schema, and not unique
const report = fs.readFileSync(path.join(root, 'docs/mongodb-index-audit/MONGODB_INDEX_AUDIT_REPORT.md'), 'utf8');
for (const spec of QUERY_INDEXES) {
  const label = `${spec.collection}.${defaultIndexName(spec.keys)}`;
  const decl = find(spec.collection, spec.keys)[0];
  check(`${label}: declared in the schema`, !!decl);
  check(`${label}: plain index (no unique/partial/ttl), sparse flag matches schema`, !!decl && !decl.opts.unique && !decl.opts.partialFilterExpression && !decl.opts.expireAfterSeconds && !!decl.opts.sparse === !!spec.sparse);
  check(`${label}: audit reference ${spec.auditRef} exists in the report`, /^6\.[1-8]$/.test(spec.auditRef) && new RegExp(`^\\s*${spec.auditRef.slice(2)}\\.\\s`, 'm').test(report.slice(report.indexOf('## 6.'), report.indexOf('## 7.'))));
}
check('payment_webhook_events.receivedAt:-1 declared (audit 6.6)', find('payment_webhook_events', { receivedAt: -1 }).length === 1);
for (const f of ['fatherMobile', 'motherMobile', 'guardianMobile']) check(`students.${f} declared (audit 6.2)`, find('students', { [f]: 1 } as IndexKey).length === 1);

// ── The planner and the runner, with a fake collection that records every call ──
const mkCol = (existing: ExistingIndex[]) => {
  const calls: string[] = [];
  const col: IndexCollection & Record<string, any> = {
    indexes: async () => existing.map((e) => ({ ...e })),
    createIndex: async (keys: IndexKey, o: any) => { calls.push(`create ${o.name}${o.sparse ? ' sparse' : ''}`); existing.push({ name: o.name, key: keys, ...(o.sparse ? { sparse: true } : {}) }); return o.name; },
  };
  // Anything that could remove or rewrite an index must never be touched.
  for (const m of ['dropIndex', 'dropIndexes', 'dropCollection', 'drop', 'syncIndexes', 'updateOne', 'deleteMany', 'rename', 'hideIndex']) col[m] = () => { calls.push(`FORBIDDEN ${m}`); throw new Error(`${m} must not be called`); };
  return { col, calls };
};
const id = { name: '_id_', key: { _id: 1 } };
check('plan: missing index is created with the default name', planIndex([id], { keys: { a: 1 } }).action === 'create');
check('plan: identical index already there -> skip', planIndex([id, { name: 'a_1', key: { a: 1 } }], { keys: { a: 1 } }).action === 'skip-exists');
check('plan: reversed single-field index already there -> skip (one index serves both directions)', planIndex([id, { name: 'timestamp_1', key: { timestamp: 1 } }], { keys: { timestamp: -1 } }).action === 'skip-equivalent');
check('plan: same key with other options (unique/partial) -> skip, never replaced', planIndex([id, { name: 'a_1', key: { a: 1 }, unique: true }], { keys: { a: 1 } }).action === 'skip-equivalent');
check('plan: same key under a hand-made name -> skip', planIndex([id, { name: 'my_phone_index', key: { phone: 1 } }], { keys: { phone: 1 } }).action === 'skip-exists');
check('plan: compound with other order is a different index -> create', planIndex([id, { name: 'b_1_a_1', key: { b: 1, a: 1 } }], { keys: { a: 1, b: 1 } }).action === 'create');
check('plan: same name but different fields -> skip, no error', planIndex([id, { name: 'a_1', key: { z: 1 } }], { keys: { a: 1 } }).action === 'skip-name-conflict');
check('plan: sparse wanted, existing non-sparse -> skip (already covers it)', planIndex([id, { name: 'email_1', key: { email: 1 } }], { keys: { email: 1 }, sparse: true }).action === 'skip-equivalent');

const quiet = { log: () => {}, warn: () => {} };
{
  const extras: ExistingIndex[] = [id, { name: 'hand_made_in_atlas', key: { studentId: 1, foo: 1 } }, { name: 'timestamp_1', key: { timestamp: 1 } }, { name: 'phone_1', key: { phone: 1 } }, { name: 'id_1', key: { id: 1 }, unique: true }];
  const before = JSON.stringify(extras);
  const cols: Record<string, ReturnType<typeof mkCol>> = {};
  for (const c of ['users', 'students', 'audit_logs', 'attendance']) cols[c] = mkCol(c === 'users' || c === 'audit_logs' ? extras.map((e) => ({ ...e })) : [id]);
  const s1 = await ensureQueryIndexes((n) => cols[n]?.col, quiet);
  const allCalls = Object.values(cols).flatMap((c) => c.calls);
  check('runner: only create calls were made', allCalls.length > 0 && allCalls.every((c) => c.startsWith('create ')), allCalls.join(', '));
  check('runner: existing users.phone_1 and audit_logs.timestamp_1 were not duplicated', !cols.users.calls.includes('create phone_1') && !cols.audit_logs.calls.includes('create timestamp_-1'));
  check('runner: no unique index is ever created', Object.values(cols).every((c) => c.calls.every((x) => !/unique/.test(x))));
  check('runner: every spec ended created or skipped, none failed', s1.failed.length === 0 && s1.created.length + s1.skipped.length === QUERY_INDEXES.length);
  const afterCreated = s1.created.length;
  const s2 = await ensureQueryIndexes((n) => cols[n]?.col, quiet);
  check('runner: a second run creates nothing (idempotent)', s2.created.length === 0 && afterCreated > 0);
  check('runner: the pre-existing indexes list was not modified', JSON.stringify(extras) === before);
}
{
  // errors never stop the run and never lead to a drop
  const { col, calls } = mkCol([id]);
  col.createIndex = async () => { throw new Error('boom'); };
  const warnings: string[] = [];
  const s = await ensureQueryIndexes((n) => (n === 'attendance' ? col : undefined), { log: () => {}, warn: (m: string) => warnings.push(m) } as any);
  const attendanceSpecs = QUERY_INDEXES.filter((x) => x.collection === 'attendance').length;
  check('runner: a failing createIndex is logged and skipped', s.failed.length === attendanceSpecs && warnings.length === attendanceSpecs && calls.length === 0);
  const broken = mkCol([id]); broken.col.indexes = async () => { throw new Error('network down'); };
  const s2 = await ensureQueryIndexes((n) => (n === 'attendance' ? broken.col : undefined), quiet);
  check('runner: if existing indexes cannot be read, nothing is created', s2.created.length === 0 && broken.calls.length === 0);
  process.env.DISABLE_QUERY_INDEX_SETUP = 'true';
  const off = mkCol([id]);
  const s3 = await ensureQueryIndexes(() => off.col, quiet);
  delete process.env.DISABLE_QUERY_INDEX_SETUP;
  check('runner: DISABLE_QUERY_INDEX_SETUP=true switches it off', s3.created.length === 0 && off.calls.length === 0);
}

// ── Production safety: no code path may sync, drop or auto-build indexes ──
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(p)) : /\.(ts|mjs|cjs)$/.test(e.name) ? [p] : [];
});
const rel = (p: string) => path.relative(root, p).split(path.sep).join('/');
const runtimeFiles = [path.join(root, 'server.ts'), ...walk(path.join(root, 'server'))].filter((f) => rel(f) !== 'server/db/queryIndexes.ts');
const findUses = (re: RegExp, files: string[]) => files.filter((f) => re.test(fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))).map(rel);
check('server code never calls syncIndexes()', findUses(/\bsyncIndexes\s*\(/, runtimeFiles).length === 0, findUses(/\bsyncIndexes\s*\(/, runtimeFiles).join(', '));
check('server code never calls dropIndexes()', findUses(/\bdropIndexes\s*\(/, runtimeFiles).length === 0);
check('server code never calls cleanIndexes()', findUses(/\bcleanIndexes\s*\(/, runtimeFiles).length === 0);
check('server code never turns Mongoose autoIndex on', findUses(/autoIndex\s*:\s*true/, runtimeFiles).length === 0);
// The one drop that already existed before this change (userIndexes.ts replaces a non-partial username_1). It is not
// part of this change and is pinned here so that no second one can appear unnoticed.
const dropUses = findUses(/\.\s*dropIndex\s*\(/, runtimeFiles);
check('the only dropIndex() in server code is the existing users.username_1 migration', dropUses.length === 1 && dropUses[0] === 'server/db/userIndexes.ts' && (fs.readFileSync(path.join(root, 'server/db/userIndexes.ts'), 'utf8').match(/dropIndex\s*\(/g) || []).length === 1 && /dropIndex\('username_1'\)/.test(fs.readFileSync(path.join(root, 'server/db/userIndexes.ts'), 'utf8')), dropUses.join(', '));
const qi = fs.readFileSync(path.join(root, 'server/db/queryIndexes.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
check('queryIndexes.ts has no drop / sync / rename / update / delete call', !/\b(dropIndex|dropIndexes|syncIndexes|cleanIndexes|dropCollection|renameCollection|updateOne|updateMany|deleteOne|deleteMany|hideIndex)\b/.test(qi));
const planOnly = QUERY_INDEXES.every((s) => Object.keys(s).every((k) => ['collection', 'keys', 'sparse', 'auditRef', 'why'].includes(k)));
check('index specs can only carry collection/keys/sparse (no unique, partial or TTL options)', planOnly);

// ── Optional: the same checks against a real, throw-away MongoDB ──
const uri = process.env.MONGODB_TEST_URI;
if (!uri) {
  console.log('SKIP  real-MongoDB check (set MONGODB_TEST_URI to a throw-away MongoDB to run it)');
} else {
  const dbName = `pds_index_verify_${Date.now()}`;
  const conn = await mongoose.createConnection(uri, { dbName, autoIndex: false }).asPromise();
  try {
    const users = conn.collection('users');
    await users.insertOne({ id: 'u1', phone: '9000000000' });
    await users.createIndex({ role: 1, extra: 1 }, { name: 'hand_made' });
    await users.createIndex({ phone: 1 }, { name: 'phone_old_name' });
    const ap = conn.collection('audit_logs');
    await ap.insertOne({ id: 'a1', timestamp: '2026-01-01' });
    await ap.createIndex({ timestamp: 1 });
    const wrap = (c: any): IndexCollection => ({ indexes: () => c.indexes(), createIndex: (k, o) => c.createIndex(k, o) });
    const r1 = await ensureQueryIndexes((n) => (['users', 'students', 'audit_logs', 'attendance'].includes(n) ? wrap(conn.collection(n)) : undefined), quiet);
    const uNames = (await users.indexes()).map((i: any) => i.name);
    const aNames = (await ap.indexes()).map((i: any) => i.name);
    check('real DB: hand-made and renamed indexes are still there', uNames.includes('hand_made') && uNames.includes('phone_old_name') && !uNames.includes('phone_1'));
    check('real DB: audit_logs keeps timestamp_1 and gets no duplicate timestamp_-1', aNames.includes('timestamp_1') && !aNames.includes('timestamp_-1'));
    check('real DB: missing indexes were created, nothing failed', r1.created.length > 0 && r1.failed.length === 0);
    const r2 = await ensureQueryIndexes((n) => wrap(conn.collection(n)), quiet);
    check('real DB: second run creates nothing', r2.created.length === 0);
  } finally {
    await conn.dropDatabase().catch(() => {});
    await conn.close();
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
await mongoose.disconnect().catch(() => {});
process.exit(failed ? 1 : 0);
