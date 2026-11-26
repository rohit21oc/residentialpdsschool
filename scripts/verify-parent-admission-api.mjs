/**
 * End-to-end check of what an admission saves in MongoDB and how the parent signs in.
 * Needs a running server connected to a TEST database. Usage (repo root):
 *   JWT_SECRET=... MONGODB_URI=mongodb://127.0.0.1:27018/schooltest DEFAULT_USER_PASSWORD=... \
 *   BASE=http://localhost:3000 node scripts/verify-parent-admission-api.mjs
 * Never point it at the live database: it creates students.
 */
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoClient } from 'mongodb';

const BASE = process.env.BASE || 'http://localhost:3000';
const SHARED_DEFAULT = process.env.DEFAULT_USER_PASSWORD || '';
let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
const token = jwt.sign({ userId: 'ui-setup', role: 'SUPER_ADMIN', iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const call = async (method, path, body, headers = H) => {
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return [r.status, j];
};
const parentLogin = (phone, password) => call('POST', '/api/auth/login', { loginType: 'PARENT', identifier: phone, password }, { 'Content-Type': 'application/json' });

const mongo = await MongoClient.connect(process.env.MONGODB_URI);
const db = mongo.db('pds_school_erp');
const users = db.collection('users');
const students = db.collection('students');

const phone1 = '98' + String(Math.floor(10000000 + Math.random() * 89999999));
const admit = (name, dob, phone) => call('POST', '/api/students', {
  name, classId: 'c-nur', section: 'A', dob, gender: 'MALE', fatherName: 'Test Father', parentName: 'Test Father', fatherMobile: phone, parentPhone: phone,
});

// ---- first child of a new parent
const [s1, c1] = await admit('Test Child One', '2019-04-20', phone1);
check('admission accepted', s1 === 201 || s1 === 200, `status ${s1} ${c1?.error || ''}`);
const child1 = c1?.student || c1;
const stDoc = await students.findOne({ id: child1?.id });
check('student saved in MongoDB', !!stDoc && stDoc.name === 'Test Child One' && stDoc.dob === '2019-04-20' && stDoc.className, JSON.stringify({ name: stDoc?.name, dob: stDoc?.dob, adm: stDoc?.admissionNumber }));
check('student record holds no password / hash', !!stDoc && !('password' in stDoc) && !('passwordHash' in stDoc));

const parent1 = await users.findOne({ userType: 'PARENT', phone: phone1 });
check('parent account saved in MongoDB (login ID = mobile)', !!parent1 && parent1.username === phone1 && parent1.id === `parent-${phone1}`, parent1 ? `id=${parent1.id}` : 'missing');
check('parent is linked to the student', !!parent1 && (parent1.studentIds || []).includes(child1?.id) && (parent1.linkedStudentIds || []).includes(child1?.id));
check('password is the HASH of the child DOB (DD-MM-YYYY)', !!parent1 && /^\$2[aby]\$/.test(parent1.passwordHash || '') && bcrypt.compareSync('20-04-2019', parent1.passwordHash));
check('no plaintext password stored on the parent', !!parent1 && !('password' in parent1) && !JSON.stringify(parent1).includes('20-04-2019'));
check('"PDS123" is not the saved password', !!parent1 && !bcrypt.compareSync('PDS123', parent1.passwordHash));
if (SHARED_DEFAULT) check('shared DEFAULT_USER_PASSWORD is not the saved password', !!parent1 && !bcrypt.compareSync(SHARED_DEFAULT, parent1.passwordHash));

// ---- signing in
const [okStatus, okBody] = await parentLogin(phone1, '20-04-2019');
check('parent signs in with mobile + child DOB', okStatus === 200 && okBody?.success !== false, `status ${okStatus}`);
const [pdsStatus] = await parentLogin(phone1, 'PDS123');
check('PDS123 does not sign in', pdsStatus === 401, `status ${pdsStatus}`);
if (SHARED_DEFAULT) {
  const [defStatus] = await parentLogin(phone1, SHARED_DEFAULT);
  check('shared default password does not sign in', defStatus === 401, `status ${defStatus}`);
}
const [badDob] = await parentLogin(phone1, '21-04-2019');
check('a different date does not sign in', badDob === 401, `status ${badDob}`);

// ---- second child of the SAME parent: the existing password must not change
const hashBefore = parent1?.passwordHash;
const [s2, c2] = await admit('Test Child Two', '2017-08-05', phone1);
check('second child admitted', s2 === 201 || s2 === 200, `status ${s2} ${c2?.error || ''}`);
const child2 = c2?.student || c2;
const parent1b = await users.findOne({ userType: 'PARENT', phone: phone1 });
check('second child: parent password hash unchanged', parent1b?.passwordHash === hashBefore);
check('second child: both children linked to the one parent account', (parent1b?.studentIds || []).includes(child1?.id) && (parent1b?.studentIds || []).includes(child2?.id) && (await users.countDocuments({ userType: 'PARENT', phone: phone1 })) === 1);
const [stillOk] = await parentLogin(phone1, '20-04-2019');
check('first child DOB still signs in after the second admission', stillOk === 200, `status ${stillOk}`);

// ---- a password the parent / admin chose is never overwritten by a new admission
const custom = 'My-Own-Pass-77';
const [rs] = await call('POST', `/api/admin/parents/${phone1}/reset-password`, { newPassword: custom, sendEmail: false });
check('admin can set a custom parent password', rs === 200, `status ${rs}`);
const customDoc = await users.findOne({ userType: 'PARENT', phone: phone1 });
const [s3] = await admit('Test Child Three', '2015-01-09', phone1);
const afterThird = await users.findOne({ userType: 'PARENT', phone: phone1 });
check('third admission keeps the custom password hash', s3 < 300 && afterThird?.passwordHash === customDoc?.passwordHash && bcrypt.compareSync(custom, afterThird.passwordHash));

// ---- another parent, another DOB
const phone2 = '97' + String(Math.floor(10000000 + Math.random() * 89999999));
const [s4] = await admit('Test Child Four', '2018-12-31', phone2);
const parent2 = await users.findOne({ userType: 'PARENT', phone: phone2 });
check('new parent #2 gets its own child DOB (31-12-2018)', s4 < 300 && !!parent2 && bcrypt.compareSync('31-12-2018', parent2.passwordHash) && !bcrypt.compareSync('20-04-2019', parent2.passwordHash));

// ---- every parent document must carry its login ID: the users collection has a UNIQUE username index, so a
// ---- parent saved without one blocks all the others (E11000) and they never reach MongoDB
await new Promise((r) => setTimeout(r, 2000)); // the bulk save of all parent accounts runs in the background
const noUsername = await users.countDocuments({ userType: 'PARENT', $or: [{ username: null }, { username: { $exists: false } }] });
check('every parent document has username = mobile (none left without a login ID)', noUsername === 0, `${noUsername} without`);

console.log(`\nphones used: ${phone1}, ${phone2}`);
await mongo.close();
console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll parent admission checks passed.');
process.exit(failures ? 1 : 0);
