/**
 * Parent accounts: MongoDB sync, duplicate-username (E11000 `username: null`), no duplicate accounts,
 * ids / passwords / student mappings preserved, updates persisted.
 *
 *   npx tsx scripts/verify-parent-accounts.ts                       (planner checks only)
 *   MONGO_TEST_URI=mongodb://127.0.0.1:27017 npx tsx scripts/verify-parent-accounts.ts   (+ real MongoDB checks)
 *
 * The MongoDB checks use their own throw-away databases and a temp working directory; they never touch
 * data/ or any real database.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

// Keep every JSON write away from the repository's data/ folder.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parent-verify-'));
fs.mkdirSync(path.join(tmp, 'data'));
process.chdir(tmp);

import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoClient } from 'mongodb';
import { planParentUpserts } from '../server/storage/parentAccountSync.ts';

let fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  → got ${JSON.stringify(got)}`}`);
};

const dobHash = bcrypt.hashSync('15-08-2018', 4);
const customHash = bcrypt.hashSync('MyOwnPass#42', 4);
const P1 = '9876500001';
const P2 = '9876500002';
const P3 = '9876500003';

// ---------- planner (no database) ----------
{
  const plan = planParentUpserts(
    [
      { id: `parent-${P1}`, phone: P1, parentName: 'A', studentIds: ['s1'], passwordHash: dobHash, loginEnabled: true, accountStatus: 'ACTIVE' },
      { id: `parent-${P2}`, phone: P2, parentName: 'B', studentIds: ['s2'], passwordHash: dobHash, loginEnabled: true },
      { id: 'parent-nophone', parentName: 'C', studentIds: [], passwordHash: dobHash, loginEnabled: true },
    ],
    [{ _id: 'oid-old', id: 'parent-legacy', phone: P2, username: P2 }]
  );
  const ins = plan.ops.filter((o) => o.mode === 'insert');
  const upd = plan.ops.filter((o) => o.mode === 'update-existing');
  check('planner: new parents are inserted, existing (matched by phone) is updated in place', ins.length === 2 && upd.length === 1, plan.ops.map((o) => o.mode));
  check('planner: existing doc is addressed by its own _id (id preserved, no second doc)', upd[0].op.updateOne.filter._id === 'oid-old', upd[0].op.updateOne.filter);
  const protectedKeys = ['id', 'passwordHash', 'failedLoginAttempts', 'lockoutUntil'];
  check(
    'planner: password hash / id / lockout are never in $set',
    plan.ops.every((o) => protectedKeys.every((k) => !(k in o.op.updateOne.update.$set))),
    plan.ops.map((o) => Object.keys(o.op.updateOne.update.$set))
  );
  check('planner: insert carries the hash via $setOnInsert only', ins[0].op.updateOne.update.$setOnInsert.passwordHash === dobHash);
  check('planner: student mappings are added, never replaced', !!upd[0].op.updateOne.update.$addToSet && !('linkedStudentIds' in upd[0].op.updateOne.update.$set));
  check('planner: parent without a phone gets no username', !('username' in ins.find((o) => o.account.id === 'parent-nophone')!.op.updateOne.update.$set));
  const dup = planParentUpserts([{ id: 'x', phone: P1 }, { id: 'x', phone: P1 }], []);
  check('planner: same account twice in one save is written once', dup.ops.length === 1 && dup.skipped.length === 1, dup);
}

// ---------- real MongoDB ----------
const uri = process.env.MONGO_TEST_URI;
if (!uri) {
  console.log('SKIP  MongoDB checks (set MONGO_TEST_URI to run them)');
} else {
  const run = async () => {
    const { ensureUserUsernameIndex } = await import('../server/db/userIndexes.ts');
    const { persistentStorage } = await import('../server/storage/persistentStorage.ts');
    const client = new MongoClient(uri);
    await client.connect();

    // 1. The reported bug, reproduced on the legacy (non-partial unique) index.
    const legacyDb = client.db('parent_verify_legacy');
    await legacyDb.dropDatabase();
    await legacyDb.collection('users').createIndex({ username: 1 }, { unique: true });
    await legacyDb.collection('users').insertOne({ id: 'staff-1', userType: 'STAFF' });
    let legacyErr: any = null;
    await legacyDb.collection('users').insertOne({ id: 'parent-x', userType: 'PARENT' }).catch((e) => (legacyErr = e));
    check('legacy unique index reproduces E11000 username: null', legacyErr?.code === 11000 && /username: null/.test(legacyErr.message), legacyErr?.message);

    // 2. Migration fixes it without touching documents, and uniqueness of real usernames still holds.
    const before = await legacyDb.collection('users').countDocuments();
    const res = await ensureUserUsernameIndex(legacyDb);
    check('index migration runs on the legacy index', res.action === 'migrated', res);
    check('migration deletes/changes no documents', (await legacyDb.collection('users').countDocuments()) === before);
    let nullErr: any = null;
    await legacyDb.collection('users').insertMany([{ id: 'a', userType: 'ADMIN' }, { id: 'b', userType: 'STUDENT' }]).catch((e) => (nullErr = e));
    check('after migration: many users without a username can be saved', !nullErr, nullErr?.message);
    await legacyDb.collection('users').insertOne({ id: 'u1', username: 'same' });
    let dupErr: any = null;
    await legacyDb.collection('users').insertOne({ id: 'u2', username: 'same' }).catch((e) => (dupErr = e));
    check('after migration: a real duplicate username is still rejected', dupErr?.code === 11000, dupErr?.message);
    check('migration is idempotent', (await ensureUserUsernameIndex(legacyDb)).action === 'already-ok');

    // 3. Parent persistence through the real storage layer.
    const db = client.db('parent_verify_main');
    await db.dropDatabase();
    await db.collection('users').createIndex({ username: 1 }, { unique: true }); // production starts with the legacy index
    await db.collection('users').insertOne({ id: 'admin-1', userType: 'ADMIN', role: 'SUPER_ADMIN' }); // takes the null slot
    await mongoose.connect(uri, { dbName: 'parent_verify_main', autoIndex: false });
    const users = db.collection('users');

    const parents: any[] = [
      { id: `parent-${P1}`, phone: P1, parentName: 'Parent One', studentIds: ['s1'], loginEnabled: true, accountStatus: 'ACTIVE', passwordHash: dobHash, failedLoginAttempts: 0 },
      { id: `parent-${P2}`, phone: P2, parentName: 'Parent Two', studentIds: ['s2', 's3'], loginEnabled: true, accountStatus: 'ACTIVE', passwordHash: dobHash, failedLoginAttempts: 0 },
      { id: 'parent-nophone', parentName: 'No Phone', studentIds: [], loginEnabled: true, accountStatus: 'ACTIVE', passwordHash: dobHash },
    ];

    const legacySave = await persistentStorage.saveParentAccounts(parents);
    check('BEFORE the index fix some parents fail to save (E11000)', legacySave.failed.length > 0, legacySave);

    await ensureUserUsernameIndex(db);
    const save1 = await persistentStorage.saveParentAccounts(parents);
    check('after the fix: every parent saves, no failures', save1.failed.length === 0, save1);
    check('all parents are in MongoDB', (await users.countDocuments({ userType: 'PARENT' })) === 3);
    check('login ID (username) is the phone', (await users.findOne({ id: `parent-${P1}` }))?.username === P1);

    // 4. Saving again never duplicates.
    await persistentStorage.saveParentAccounts(parents);
    await persistentStorage.saveParentAccounts(parents);
    check('repeated saves create no duplicate accounts', (await users.countDocuments({ userType: 'PARENT' })) === 3);

    // 5. A parent changes their password; later saves of an older in-memory snapshot must not undo it.
    await users.updateOne({ id: `parent-${P1}` }, { $set: { passwordHash: customHash } });
    await persistentStorage.saveParentAccounts(parents); // stale snapshot still carries the DOB hash
    const p1 = await users.findOne({ id: `parent-${P1}` });
    check('custom password survives a stale snapshot save', p1?.passwordHash === customHash);
    check('password verification: custom password works', bcrypt.compareSync('MyOwnPass#42', p1!.passwordHash));
    check('password verification: wrong password is rejected', !bcrypt.compareSync('15-08-2018', p1!.passwordHash));

    // 6. Failed-login counter / lockout are not reset by a snapshot save.
    await users.updateOne({ id: `parent-${P2}` }, { $set: { failedLoginAttempts: 4, lockoutUntil: new Date(Date.now() + 600000) } });
    await persistentStorage.saveParentAccounts(parents);
    const p2 = await users.findOne({ id: `parent-${P2}` });
    check('lockout and failed attempts are preserved', p2?.failedLoginAttempts === 4 && !!p2?.lockoutUntil);

    // 7. Updates persist (profile, status) and student mappings are only added to.
    parents[0].parentName = 'Parent One Renamed';
    parents[0].email = 'one@example.com';
    parents[0].loginEnabled = false;
    parents[0].accountStatus = 'INACTIVE';
    parents[0].studentIds = ['s1', 's9'];
    await persistentStorage.saveParentAccounts(parents);
    const p1b = await users.findOne({ id: `parent-${P1}` });
    check('email and disabled/inactive status persisted', p1b?.email === 'one@example.com' && p1b?.loginEnabled === false && p1b?.accountStatus === 'INACTIVE' && p1b?.status === 'INACTIVE', p1b);
    check('new student mapping added', (p1b?.linkedStudentIds || []).includes('s9') && (p1b?.linkedStudentIds || []).includes('s1'));
    parents[0].studentIds = ['s1']; // a snapshot missing a student must not drop the stored mapping
    await persistentStorage.saveParentAccounts(parents);
    check('a smaller snapshot never removes a stored student mapping', ((await users.findOne({ id: `parent-${P1}` }))?.linkedStudentIds || []).includes('s9'));
    check('password still untouched after updates', (await users.findOne({ id: `parent-${P1}` }))?.passwordHash === customHash);

    // 8. A legacy account with another id for the same phone is reused, not duplicated; id and password kept.
    await users.insertOne({ id: 'parent-legacy-id', userType: 'PARENT', role: 'PARENT', username: P3, phone: P3, name: 'Legacy', passwordHash: customHash, linkedStudentIds: ['old1'] });
    const beforeCount = await users.countDocuments({ userType: 'PARENT' });
    const save3 = await persistentStorage.saveParentAccounts([{ id: `parent-${P3}`, phone: P3, parentName: 'Legacy', studentIds: ['s7'], loginEnabled: true, accountStatus: 'ACTIVE', passwordHash: dobHash, failedLoginAttempts: 0 } as any]);
    const leg = await users.findOne({ phone: P3 });
    check('legacy account reused: no duplicate, no failure', (await users.countDocuments({ userType: 'PARENT' })) === beforeCount && save3.failed.length === 0, save3);
    check('legacy account keeps its id and its password', leg?.id === 'parent-legacy-id' && leg?.passwordHash === customHash, leg);
    check('legacy mapping kept and new student added', (leg?.linkedStudentIds || []).sort().join() === 'old1,s7', leg?.linkedStudentIds);

    // 9. Loading: username-only documents get their phone back, and nobody goes missing.
    await users.insertOne({ id: 'parent-usernameonly', userType: 'PARENT', role: 'PARENT', username: '9876500009', name: 'U', passwordHash: customHash, linkedStudentIds: ['s5'] });
    fs.writeFileSync(path.join(tmp, 'data', 'parentAccounts.json'), JSON.stringify([{ id: 'parent-9876500010', phone: '9876500010', parentName: 'Only In JSON', studentIds: ['s6'], loginEnabled: true, passwordHash: dobHash }]));
    const loaded = await persistentStorage.loadParentAccounts();
    const byId = new Map(loaded.map((p: any) => [p.id, p]));
    check('load: username-only document gets its phone', (byId.get('parent-usernameonly') as any)?.phone === '9876500009');
    check('load: a parent missing from MongoDB is not lost', byId.has('parent-9876500010'));
    check('load: MongoDB parents keep their stored password hash', (byId.get(`parent-${P1}`) as any)?.passwordHash === customHash);

    // 10. Nothing was ever deleted.
    check('no parent account was deleted by any save', (await users.countDocuments({ userType: 'PARENT' })) >= 5);

    await mongoose.disconnect();
    await client.db('parent_verify_legacy').dropDatabase();
    await client.db('parent_verify_main').dropDatabase();
    await client.close();
  };
  await run();
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fail === 0 ? '\nALL PARENT ACCOUNT CHECKS PASSED' : `\n${fail} CHECK(S) FAILED`);
process.exit(fail === 0 ? 0 : 1);
