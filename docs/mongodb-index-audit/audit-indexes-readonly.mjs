/**
 * READ-ONLY MongoDB index audit for the Residential PDS School ERP.
 *
 * What it does (only reads):  listCollections, indexes(), estimatedDocumentCount(), $indexStats, and $group/$count
 * aggregations to look for duplicate values. It never calls createIndex, dropIndex, syncIndexes, update, insert or delete.
 * It never prints the connection string, user name or password.
 *
 * Run from the repository root (so the installed `mongodb` package is found), with the schema dump next to this file:
 *     MONGODB_URI="<your atlas uri>"  node audit-indexes-readonly.mjs  > index-audit-output.txt
 * Optional: AUDIT_DB_NAME=pds_school_erp   (default; this is the name Mongoose uses)
 * Prefer running it against a restored backup or an Atlas secondary (it asks for secondaryPreferred).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const FORBIDDEN = ['createIndex', 'createIndexes', 'dropIndex', 'dropIndexes', 'syncIndexes', 'insert', 'update', 'delete', 'drop', 'rename'];

const sigOf = (k) => Object.entries(k).map(([f, d]) => `${f}:${d}`).join(',');
const optsOf = (o = {}) => ({ unique: !!o.unique, sparse: !!o.sparse, partial: o.partialFilterExpression ? JSON.stringify(o.partialFilterExpression) : null });
const sameOpts = (a, b) => JSON.stringify(optsOf(a)) === JSON.stringify(optsOf(b));

/** Pure comparison, unit-tested without a database. declared: [{keys,opts}], existing: Mongo index descriptors. */
export function compareIndexes(declared, existing) {
  const ex = existing.filter((i) => i.name !== '_id_').map((i) => ({ sig: sigOf(i.key), name: i.name, opts: i }));
  const present = [], missing = [], mismatched = [];
  const seen = new Set();
  for (const d of declared) {
    const s = sigOf(d.keys);
    if (seen.has(s)) continue; // declared twice in the schema: counted once
    seen.add(s);
    const hit = ex.find((e) => e.sig === s);
    if (!hit) missing.push({ sig: s, opts: optsOf(d.opts) });
    else if (!sameOpts(d.opts, hit.opts)) mismatched.push({ sig: s, name: hit.name, declared: optsOf(d.opts), existing: optsOf(hit.opts) });
    else present.push(s);
  }
  const extra = ex.filter((e) => !seen.has(e.sig)).map((e) => ({ sig: e.sig, name: e.name, opts: optsOf(e.opts) }));
  return { present, missing, mismatched, extra };
}

// Candidate unique keys: [collection, fields[], optional $match, label, sensitive]
export const DUP_CHECKS = [
  ['students', ['id'], null, 'students.id', false],
  ['students', ['admissionNumber'], null, 'students.admissionNumber', false],
  ['students', ['registrationNumber'], { registrationNumber: { $type: 'string', $ne: '' } }, 'students.registrationNumber (non-empty)', false],
  ['students', ['classId', 'section', 'academicSession', 'rollNumber'], { status: { $in: ['ACTIVE', 'SUSPENDED', 'ADMITTED', 'INACTIVE'] }, rollNumber: { $type: 'string', $ne: '' } }, 'students roll number per class+section+session (active roll)', false],
  ['users', ['id'], null, 'users.id', false],
  ['users', ['username'], { username: { $type: 'string' } }, 'users.username', true],
  ['users', ['userType', 'phone'], { phone: { $type: 'string', $ne: '' } }, 'users userType+phone', true],
  ['staff', ['id'], null, 'staff.id', false],
  ['staff', ['employeeId'], null, 'staff.employeeId', false],
  ['fee_payments', ['id'], null, 'fee_payments.id', false],
  ['fee_payments', ['receiptNumber'], null, 'fee_payments.receiptNumber', false],
  ['fee_ledgers', ['id'], null, 'fee_ledgers.id', false],
  ['attendance', ['id'], null, 'attendance.id', false],
  ['attendance', ['studentId', 'date'], null, 'attendance studentId+date (candidate, not declared unique today)', false],
  ['audit_logs', ['id'], null, 'audit_logs.id', false],
  ['homework', ['id'], null, 'homework.id', false],
  ['exam_marks', ['examId', 'studentId', 'subjectId'], null, 'exam_marks examId+studentId+subjectId', false],
  ['hostel_attendance', ['studentId', 'date', 'session'], null, 'hostel_attendance studentId+date+session', false],
  ['hostel_allocations', ['roomId', 'bedNumber'], { status: 'ACTIVE' }, 'hostel_allocations active roomId+bedNumber', false],
  ['staff_payroll', ['staffId', 'payrollMonth'], null, 'staff_payroll staffId+payrollMonth', false],
  ['staff_payroll', ['employeeId', 'payrollMonth'], null, 'staff_payroll employeeId+payrollMonth', false],
  ['transport_vehicles', ['vehicleNumber'], null, 'transport_vehicles.vehicleNumber', false],
  ['sms_logs', ['idempotencyKey'], { idempotencyKey: { $type: 'string' } }, 'sms_logs.idempotencyKey (string values)', false],
];
// Unique indexes that are NOT sparse/partial treat a missing value as null: only one such document may exist.
export const MISSING_VALUE_CHECKS = [
  ['sms_logs', 'idempotencyKey'], ['staff', 'employeeId'], ['students', 'admissionNumber'],
  ['staff_payroll', 'payrollMonth'], ['transport_vehicles', 'vehicleNumber'], ['fee_payments', 'receiptNumber'],
];

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('MONGODB_URI is not set in this shell, so nothing was checked. No database was contacted.');
    return;
  }
  const { MongoClient } = await import('mongodb');
  const scrub = (m) => String(m || '').split(uri).join('<uri>').replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, 'mongodb://<hidden>');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000, appName: 'index-audit-readonly', readPreference: 'secondaryPreferred' });
  try {
    await client.connect();
  } catch (e) {
    console.log('Could not connect:', scrub(e.message));
    return;
  }
  const dbName = process.env.AUDIT_DB_NAME || 'pds_school_erp';
  const db = client.db(dbName);
  console.log(`Database: ${dbName}   (read-only run, ${new Date().toISOString()})`);
  const declared = JSON.parse(fs.readFileSync(path.join(here, 'schema-indexes.json'), 'utf8'));
  const names = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const declaredNames = new Set(declared.map((m) => m.collection));

  for (const m of declared) {
    console.log(`\n=== ${m.collection}`);
    if (!names.has(m.collection)) { console.log('  collection does not exist in this database'); continue; }
    const col = db.collection(m.collection);
    const [count, indexes] = await Promise.all([col.estimatedDocumentCount().catch(() => '?'), col.indexes()]);
    console.log(`  documents (estimate): ${count}   indexes present: ${indexes.length}`);
    const r = compareIndexes(m.indexes, indexes);
    console.log(`  declared & present : ${r.present.length}`);
    r.missing.forEach((x) => console.log(`  MISSING            : {${x.sig}} ${JSON.stringify(x.opts)}`));
    r.mismatched.forEach((x) => console.log(`  OPTIONS DIFFER     : {${x.sig}} name=${x.name} declared=${JSON.stringify(x.declared)} existing=${JSON.stringify(x.existing)}`));
    r.extra.forEach((x) => console.log(`  EXTRA (not in code): {${x.sig}} name=${x.name} ${JSON.stringify(x.opts)}`));
    try { // usage since the last restart of the node (read-only)
      const stats = await col.aggregate([{ $indexStats: {} }]).toArray();
      stats.filter((s) => s.name !== '_id_').forEach((s) => console.log(`  usage ${String(s.accesses.ops).padStart(9)} ops since ${new Date(s.accesses.since).toISOString().slice(0, 10)}  ${s.name}`));
    } catch { console.log('  ($indexStats not available on this tier/user)'); }
  }
  for (const n of names) if (!declaredNames.has(n) && !n.startsWith('system.')) console.log(`\n(collection not covered by Mongoose schemas: ${n})`);

  console.log('\n\n######## DUPLICATE CHECKS (counts only, values are not printed) ########');
  for (const [coll, fields, match, label] of DUP_CHECKS) {
    if (!names.has(coll)) { console.log(`- ${label}: collection missing`); continue; }
    const id = Object.fromEntries(fields.map((f) => [f, `$${f}`]));
    const pipe = [...(match ? [{ $match: match }] : []), { $group: { _id: id, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } },
      { $group: { _id: null, groups: { $sum: 1 }, extraDocs: { $sum: { $subtract: ['$n', 1] } }, worst: { $max: '$n' } } }];
    try {
      const [r] = await db.collection(coll).aggregate(pipe, { allowDiskUse: true, maxTimeMS: 120000 }).toArray();
      console.log(`- ${label}: ${r ? `DUPLICATES  groups=${r.groups}  surplus docs=${r.extraDocs}  largest group=${r.worst}` : 'no duplicates'}`);
    } catch (e) { console.log(`- ${label}: check failed (${scrub(e.message).slice(0, 80)})`); }
  }
  console.log('\n######## DOCUMENTS MISSING A VALUE THAT A NON-SPARSE UNIQUE INDEX WOULD TREAT AS null ########');
  for (const [coll, field] of MISSING_VALUE_CHECKS) {
    if (!names.has(coll)) continue;
    try {
      const n = await db.collection(coll).countDocuments({ $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }] }, { maxTimeMS: 60000 });
      console.log(`- ${coll}.${field}: ${n} document(s) without a value${n > 1 ? '  <- a plain unique index would fail or collide' : ''}`);
    } catch (e) { console.log(`- ${coll}.${field}: check failed`); }
  }
  await client.close();
  console.log('\nDone. Nothing was created, changed or dropped.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => console.log('Audit stopped:', String(e?.message || e).replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, 'mongodb://<hidden>')));
}
