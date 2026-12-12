/**
 * Parent login performance: normalized phone lookup (server/services/parentPhoneLookup.ts).
 *
 *   npx tsx scripts/verify-parent-login-performance.ts                                   (no database)
 *   MONGO_TEST_URI=mongodb://127.0.0.1:27017 npx tsx scripts/verify-parent-login-performance.ts   (+ real MongoDB)
 *
 * The MongoDB checks use a throw-away database that is dropped at the end; they never touch a real database.
 */
import fs from 'fs';
import { MongoClient } from 'mongodb';
import {
  PARENT_PHONE_FIELDS, normalizeLoginPhone, buildParentLoginPhones, touchesParentPhone, withParentLoginPhones,
  parentLoginPhonesPipeline, parentPhoneFilter, legacyParentPhoneFilter, findStudentsByParentPhone,
  backfillParentLoginPhones, markParentPhoneBackfillComplete, isParentPhoneBackfillComplete, toStudentRecord,
} from '../server/services/parentPhoneLookup.ts';

let fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  → got ${JSON.stringify(got)}`}`);
};
const sameSet = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();

// ---------- pure functions ----------
check('normalize: plain 10 digits', normalizeLoginPhone('9876543210') === '9876543210');
check('normalize: +91 and spaces', normalizeLoginPhone('+91 98765 43210') === '9876543210');
check('normalize: leading 0 and dash', normalizeLoginPhone('098765-43210') === '9876543210');
check('normalize: empty / null / short', normalizeLoginPhone('') === '' && normalizeLoginPhone(undefined) === '' && normalizeLoginPhone('12345') === '12345');
check('normalize: number type', normalizeLoginPhone(9876543210) === '9876543210');
const all = buildParentLoginPhones({ parentPhone: '+91 98765 43210', fatherMobile: '9876543210', motherMobile: '09123456780', guardianMobile: '91-9000000001', mobile: '12345' });
check('build: covers all five fields, de-duplicated, drops non-10-digit', sameSet(all, ['9876543210', '9123456780', '9000000001']), all);
check('build: each of the five fields is supported', PARENT_PHONE_FIELDS.every((f) => sameSet(buildParentLoginPhones({ [f]: '9111111111' }), ['9111111111'])));
check('build: empty record', buildParentLoginPhones({}).length === 0 && buildParentLoginPhones(null).length === 0);
check('touchesParentPhone', touchesParentPhone({ mobile: 'x' }) && !touchesParentPhone({ name: 'x' }) && !touchesParentPhone(null));
check('withParentLoginPhones keeps the row and adds the field', withParentLoginPhones({ id: 's', parentPhone: '9876543210' }).parentLoginPhones[0] === '9876543210');
check('toStudentRecord strips _id and the derived field', !('_id' in toStudentRecord({ _id: 1, id: 's', parentLoginPhones: ['x'] } as any)) && !('parentLoginPhones' in toStudentRecord({ id: 's', parentLoginPhones: ['x'] } as any)));
check('fast-path filter is a single equality', JSON.stringify(parentPhoneFilter('9876543210')) === '{"parentLoginPhones":"9876543210"}');
check('legacy filter has no regex', !JSON.stringify(legacyParentPhoneFilter('9876543210')).includes('$regex') && legacyParentPhoneFilter('9876543210').$or.length === 5);

// ---------- source guards ----------
const server = fs.readFileSync('server.ts', 'utf8');
const loginStart = server.indexOf("app.post('/api/auth/login'");
const loginSrc = loginStart >= 0 ? server.slice(loginStart, loginStart + 60000) : '';
check('login handler no longer builds a phone RegExp', !/new RegExp\(\s*cleanPhone/.test(loginSrc));
check('login uses the normalized lookup', loginSrc.includes('findStudentsByParentPhone(StudentModel, cleanPhone)'));
const touched = ['server/services/parentPhoneLookup.ts', 'server/storage/persistentStorage.ts', 'server/db/mongo.ts'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
check('no syncIndexes / dropIndex introduced', !/syncIndexes\(|dropIndex\(|dropIndexes\(/.test(fs.readFileSync('server/services/parentPhoneLookup.ts', 'utf8')) && !/dropIndex\(|syncIndexes\(/.test(touched.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')));
const schema = fs.readFileSync('server/models/Student.ts', 'utf8');
check('schema declares parentLoginPhones (indexed, hidden from reads)', /parentLoginPhones:\s*\{[^}]*select:\s*false[^}]*index:\s*true/.test(schema));
check('QUERY_INDEXES declares it once', (fs.readFileSync('server/db/queryIndexes.ts', 'utf8').match(/parentLoginPhones: 1/g) || []).length === 1);

// ---------- real MongoDB ----------
const uri = process.env.MONGO_TEST_URI;
if (!uri) {
  console.log('SKIP  MongoDB checks (set MONGO_TEST_URI to run them)');
} else {
  const client = await new MongoClient(uri).connect();
  const dbName = `parent_login_perf_${Date.now()}`;
  const col = client.db(dbName).collection('students');
  try {
    const rows = [
      { id: 'a1', parentPhone: '9100000001', fatherMobile: '+91 91000 00001' },
      { id: 'a2', parentPhone: '098765-43210', motherMobile: '09100000001' },
      { id: 'a3', guardianMobile: '919100000001', mobile: '9100000009' },
      { id: 'a4', parentPhone: 9100000004 as any },
      { id: 'a5', parentPhone: '12345' },
    ];
    for (let i = 0; i < 1500; i++) rows.push({ id: `bulk-${i}`, parentPhone: String(7000000000 + i), fatherMobile: `+91 ${String(7100000000 + i).replace(/(\d{5})(\d{5})/, '$1 $2')}` } as any);
    await col.insertMany(rows.map((r) => ({ ...r })));
    await col.createIndex({ parentLoginPhones: 1 });

    // before backfill: field missing -> fast path finds nothing, exact fallback finds the plain-format records
    markParentPhoneBackfillComplete(false);
    const model: any = { find: (f: any) => ({ lean: () => col.find(f).toArray() }) };
    const pre = await findStudentsByParentPhone(model, '9100000001');
    check('before backfill: exact fallback still finds plain-format records', pre.usedLegacyFallback && pre.rows.some((r) => r.id === 'a1'), pre.rows.map((r) => r.id));

    const r1 = await backfillParentLoginPhones(col as any, { log() {}, warn() {} } as any);
    check('backfill fills every document', r1.status === 'done' && r1.modified === rows.length, r1);
    check('backfill marks lookup ready', isParentPhoneBackfillComplete());
    const r2 = await backfillParentLoginPhones(col as any, { log() {}, warn() {} } as any);
    check('backfill is idempotent (second run changes nothing)', r2.status === 'done' && r2.modified === 0, r2);

    // server-side normalization == JS normalization for every document
    let mismatches = 0;
    for (const d of await col.find({}).toArray()) if (!sameSet(d.parentLoginPhones || [], buildParentLoginPhones(d))) mismatches++;
    check('pipeline matches JS normalization on every document', mismatches === 0, mismatches);
    check('backfill left original phone fields untouched', (await col.findOne({ id: 'a2' }))?.parentPhone === '098765-43210');

    // lookups: every format / field, multi-child
    const hit = async (p: string) => (await findStudentsByParentPhone(model, p)).rows.map((r) => r.id).sort();
    check('lookup: multi-child across 4 fields and 4 formats', (await hit('9100000001')).join() === 'a1,a2,a3', await hit('9100000001'));
    check('lookup: legacy 0-prefixed / dashed value', (await hit('9876543210')).join() === 'a2');
    check('lookup: numeric-typed value', (await hit('9100000004')).join() === 'a4');
    check('lookup: unknown number -> nothing, no fallback after backfill', (await findStudentsByParentPhone(model, '9999999999')).rows.length === 0 && !(await findStudentsByParentPhone(model, '9999999999')).usedLegacyFallback);
    check('lookup: short / non-numeric input is rejected without a query', (await hit('12345')).length === 0 && (await hit('abcdefghij')).length === 0);

    // plan: index used, no collection scan, tiny key count
    const ex: any = await col.find(parentPhoneFilter('9100000001')).explain('executionStats');
    const planText = JSON.stringify(ex.queryPlanner.winningPlan);
    check('explain: IXSCAN on parentLoginPhones_1, no COLLSCAN', planText.includes('IXSCAN') && planText.includes('parentLoginPhones_1') && !planText.includes('COLLSCAN'), planText.slice(0, 200));
    check('explain: examines only the matching keys/docs', ex.executionStats.totalKeysExamined <= 3 && ex.executionStats.totalDocsExamined <= 3, ex.executionStats);

    // phone change via pipeline: old number stops matching, new one matches
    await col.updateOne({ id: 'a1' }, { $set: { parentPhone: '9200000002', fatherMobile: '9200000002' } });
    await col.updateOne({ id: 'a1' }, parentLoginPhonesPipeline() as any);
    check('phone change: new number finds the student', (await hit('9200000002')).join() === 'a1');
    check('phone change: old number no longer finds it', !(await hit('9100000001')).includes('a1'));
  } finally {
    await client.db(dbName).dropDatabase();
    await client.close();
  }
}

console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll parent-login performance checks passed');
process.exit(fail ? 1 : 0);
