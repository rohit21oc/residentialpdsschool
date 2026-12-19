/**
 * Academic session API checks against a RUNNING local server (default http://localhost:3000).
 * Checks that reading never changes sessions, manual Set Active / Set Inactive / Archive with validation, the
 * one-active rule, create/edit/delete guards (a session with students is never deleted), and that a full
 * settings save cannot bypass them.
 *
 * It creates and removes its own empty test sessions (years 2040+) and puts every status back as it found it.
 * It refuses to run against anything but localhost. Needs JWT_SECRET (the server's).
 * Usage:  JWT_SECRET=... node scripts/verify-academic-sessions-api.mjs
 */
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.BASE_URL || 'http://localhost:3000')) {
  console.error('Refusing to run: BASE_URL must be localhost.');
  process.exit(2);
}
import jwt from 'jsonwebtoken';
const B = process.env.BASE_URL || 'http://localhost:3000';
const tokFor = (role) => jwt.sign({ userId: 'ui-setup', role, iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = { Authorization: `Bearer ${tokFor('SUPER_ADMIN')}`, 'Content-Type': 'application/json' };
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); };
const call = async (method, path, body, headers = H) => {
  const r = await fetch(B + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 200) }; }
  return [r.status, j];
};
const overview = async () => (await call('GET', '/api/academic-sessions/overview'))[1];
const activeCount = (ov) => ov.sessions.filter((s) => s.status === 'ACTIVE').length;
const setStatus = (id, status) => call('POST', `/api/academic-sessions/${id}/status`, { status });
const shape = (ov) => JSON.stringify(ov.sessions.map((s) => [s.id, s.name, s.startDate, s.endDate, s.status, s.studentCount]).sort());

const start = await overview();
check('overview needs sign-in', (await call('GET', '/api/academic-sessions/overview', null, {}))[0] === 401);
check('exactly one active session at start', start.success && activeCount(start) === 1, JSON.stringify(start.counts));
const original = start.activeSession;
const startShape = shape(start);
check('active session reports its enrolled students', typeof original.studentCount === 'number');

// ---- reading never changes anything
await call('GET', '/api/academic-sessions'); await call('GET', '/api/settings');
const reread = await overview();
check('reading sessions and settings changes nothing', shape(reread) === startShape);
const withStudents = start.sessions.filter((s) => s.studentCount > 0);
check('some session has enrolled students (data to test the delete guard)', withStudents.length > 0);

// ---- the delete guard on real data
for (const s of withStudents) {
  const [st, b] = await call('DELETE', `/api/academic-sessions/${s.id}`);
  check(`delete ${s.name} (${s.studentCount} students) is refused`, st === 409 && b.code === 'HAS_STUDENTS' && b.error.includes(String(s.studentCount)), `${st} ${b.error || ''}`);
}
check('those sessions still exist', (await overview()).sessions.filter((s) => s.studentCount > 0).length === withStudents.length);

// ---- create validation
const yr = 2040;
const good = { name: `${yr}-${yr + 1}`, startDate: `${yr}-04-01`, endDate: `${yr + 1}-03-31` };
check('bad name refused', (await call('POST', '/api/academic-sessions', { ...good, name: '2040' }))[0] === 400);
check('end before start refused', (await call('POST', '/api/academic-sessions', { ...good, startDate: `${yr + 1}-03-31`, endDate: `${yr}-04-01` }))[0] === 400);
check('dates in the wrong year refused', (await call('POST', '/api/academic-sessions', { ...good, startDate: `${yr - 1}-04-01`, endDate: `${yr}-03-31` }))[0] === 400);
check('duplicate of an existing session refused', (await call('POST', '/api/academic-sessions', { name: original.name, startDate: original.startDate, endDate: original.endDate }))[0] === 400);
check('overlapping tenure refused', (await call('POST', '/api/academic-sessions', { name: `${yr + 5}-${yr + 6}`, startDate: original.startDate, endDate: `${yr + 6}-03-31` }))[0] === 400);
const [cs, A] = await call('POST', '/api/academic-sessions', { ...good, status: 'ACTIVE' });
check('a session cannot be created as ACTIVE; new sessions are Inactive', cs === 200 && A.status === 'INACTIVE', `${cs} ${A.status}`);
const [cs2, Bs] = await call('POST', '/api/academic-sessions', { name: `${yr + 1}-${yr + 2}`, startDate: `${yr + 1}-04-01`, endDate: `${yr + 2}-03-31` });
check('second test session created Inactive', cs2 === 200 && Bs.status === 'INACTIVE');
check('creating did not change the active session', (await overview()).activeSession.id === original.id);

// ---- a full settings save cannot rewrite sessions
const [, settings] = await call('GET', '/api/settings');
const tampered = { ...settings, currentAcademicSession: A.name, academicSessions: (settings.academicSessions || []).map((s) => ({ ...s, status: 'ACTIVE' })) };
const [ps] = await call('PUT', '/api/settings', tampered);
const afterPut = await overview();
check('settings save is accepted', ps === 200, String(ps));
check('settings save cannot change the active session or statuses', afterPut.activeSession.id === original.id && activeCount(afterPut) === 1);
check('settings still report the same current session', (await call('GET', '/api/settings'))[1].currentAcademicSession === original.name);

// ---- edit guards
check('status cannot be set through edit', (await call('PUT', `/api/academic-sessions/${A.id}`, { status: 'ACTIVE' }))[0] === 400);
const [rs, renamed] = await call('PUT', `/api/academic-sessions/${A.id}`, { description: 'test note' });
check('empty upcoming session: note can be edited', rs === 200 && renamed.description === 'test note');
const activeRename = await call('PUT', `/api/academic-sessions/${original.id}`, { name: '2099-2100', startDate: '2099-04-01', endDate: '2100-03-31' });
check('session with students cannot be renamed', activeRename[0] === 409 && activeRename[1].code === 'NAME_LOCKED', `${activeRename[0]} ${activeRename[1].error || ''}`);

// ---- who may change status
check('status change needs sign-in', (await call('POST', `/api/academic-sessions/${A.id}/status`, { status: 'ACTIVE' }, { 'Content-Type': 'application/json' }))[0] === 401);
const teacher = { Authorization: `Bearer ${tokFor('TEACHER')}`, 'Content-Type': 'application/json' };
check('a teacher cannot change session status', [401, 403].includes((await call('POST', `/api/academic-sessions/${A.id}/status`, { status: 'ACTIVE' }, teacher))[0]));
check('unknown status value refused', (await setStatus(A.id, 'DELETED'))[0] === 400 && (await setStatus(A.id, ''))[0] === 400);
check('unknown session is a 404', (await setStatus('ses-nope', 'ACTIVE'))[0] === 404);

// ---- status rules on the one that is active, and archiving
let r = await setStatus(original.id, 'INACTIVE');
check('the active session cannot be set Inactive (one must stay active)', r[0] === 409 && r[1].code === 'LAST_ACTIVE', `${r[0]} ${r[1].code || ''}`);
r = await setStatus(original.id, 'ARCHIVE');
check('the active session cannot be archived', r[0] === 409 && r[1].code === 'LAST_ACTIVE');
r = await setStatus(A.id, 'ARCHIVE');
check('an upcoming session cannot be archived; it stays Inactive', r[0] === 409 && r[1].code === 'NOT_COMPLETED');
check('statuses unchanged after refused moves', shape(await overview()).includes('"INACTIVE"') && (await overview()).activeSession.id === original.id);

const completed = (await overview()).sessions.find((s) => s.tenure === 'COMPLETED' && s.status === 'INACTIVE' && s.studentCount === 0 && s.history.attendance + s.history.fees + s.history.exams + s.history.marks >= 0);
if (completed) {
  r = await setStatus(completed.id, 'ACTIVE');
  check('a completed session cannot be made Active', r[0] === 409 && r[1].code === 'SESSION_COMPLETED', `${r[0]} ${r[1].code || ''}`);
  r = await setStatus(completed.id, 'ARCHIVE');
  check('a completed Inactive session can be archived', r[0] === 200 && (await overview()).sessions.find((s) => s.id === completed.id).status === 'ARCHIVE', `${r[0]}`);
  check('archiving did not change the active session', (await overview()).activeSession.id === original.id);
  r = await setStatus(completed.id, 'ACTIVE');
  check('an archived session must leave the archive before it can be Active', r[0] === 409 && r[1].code === 'ARCHIVED');
  const [es, eb] = await call('PUT', `/api/academic-sessions/${completed.id}`, { startDate: `${completed.startDate.slice(0, 4)}-04-02` });
  check('an archived session keeps its dates', es === 409 && eb.code === 'ARCHIVED_LOCKED', `${es} ${eb.error || ''}`);
  r = await setStatus(completed.id, 'INACTIVE');
  check('an archived session can be set Inactive again', r[0] === 200 && (await overview()).sessions.find((s) => s.id === completed.id).status === 'INACTIVE');
} else {
  console.log('SKIP  no completed Inactive session in this data set (archive checks)');
}

// ---- activation: only one active, others move, history untouched
const readStudents = async () => (await (await fetch(B + '/api/students?limit=1000', { headers: H })).json().catch(() => null)) || {};
const studentsBefore = await readStudents();
const sig = (x) => JSON.stringify([x.pagination?.total, ...(x.data || []).map((s) => [s.id, s.academicSession, s.status, s.classId])].sort());
const others = (ov, skip) => JSON.stringify(ov.sessions.filter((s) => !skip.includes(s.id)).map((s) => [s.id, s.status, s.startDate, s.endDate, s.studentCount]).sort());
const beforeOthers = others(await overview(), [original.id, A.id]);
const [as, act] = await setStatus(A.id, 'ACTIVE');
check('activating an upcoming session succeeds', as === 200 && act.success === true, `${as} ${act.error || ''}`);
let sw = await overview();
check('exactly one active session after switching', activeCount(sw) === 1 && sw.activeSession.id === A.id);
check('previous active session (still running) moved to Inactive', sw.sessions.find((s) => s.id === original.id).status === 'INACTIVE');
check('no other session changed status, dates or count', others(sw, [original.id, A.id]) === beforeOthers);
check('settings current session follows the switch', (await call('GET', '/api/settings'))[1].currentAcademicSession === A.name);
check('enrolled counts are unchanged by switching', sw.sessions.find((s) => s.id === original.id).studentCount === original.studentCount);
if ((studentsBefore.data || []).length) {
  check('no student record changed by switching', sig(studentsBefore) === sig(await readStudents()), `${studentsBefore.data.length} students compared`);
}
check('the new active session cannot be deleted', (await call('DELETE', `/api/academic-sessions/${A.id}`))[0] === 409);
check('re-activating the active session is a no-op', (await setStatus(A.id, 'ACTIVE'))[1].unchanged === true);
r = await setStatus(Bs.id, 'ACTIVE');
sw = await overview();
check('switching again keeps exactly one active; the previous goes Inactive', r[0] === 200 && activeCount(sw) === 1 && sw.activeSession.id === Bs.id && sw.sessions.find((s) => s.id === A.id).status === 'INACTIVE');

// ---- put things back, then delete the empty test sessions
const [bs, back] = await setStatus(original.id, 'ACTIVE');
check('original session can be made active again', bs === 200 && back.success, `${bs} ${back.error || ''}`);
const restored = await overview();
check('original active session restored; test sessions are Inactive again', restored.activeSession.id === original.id && [A.id, Bs.id].every((id) => restored.sessions.find((s) => s.id === id).status === 'INACTIVE'));
check('settings current session restored', (await call('GET', '/api/settings'))[1].currentAcademicSession === original.name);
for (const t of [A, Bs]) check(`empty test session ${t.name} is deleted`, (await call('DELETE', `/api/academic-sessions/${t.id}`))[0] === 200);
const finalOv = await overview();
check('deleted sessions are gone and one active remains', finalOv.sessions.every((s) => ![A.id, Bs.id].includes(s.id)) && activeCount(finalOv) === 1);
check('deleting an unknown session is a 404', (await call('DELETE', `/api/academic-sessions/${A.id}`))[0] === 404);
check('every original session has the status, dates and student count it started with', shape(finalOv) === startShape);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
