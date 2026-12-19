/**
 * Academic session API checks against a RUNNING local server (default http://localhost:3000).
 * Checks the one-active rule, date-based categories, activation, edit/delete guards (a session with
 * students is never deleted), and that a full settings save cannot bypass them.
 *
 * It creates and removes its own empty test sessions and puts the active session back. It refuses to run
 * against anything but localhost. Needs JWT_SECRET (the server's).
 * Usage:  JWT_SECRET=... node scripts/verify-academic-sessions-api.mjs
 */
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.BASE_URL || 'http://localhost:3000')) {
  console.error('Refusing to run: BASE_URL must be localhost.');
  process.exit(2);
}
import jwt from 'jsonwebtoken';
const B = process.env.BASE_URL || 'http://localhost:3000';
const tok = jwt.sign({ userId: 'ui-setup', role: 'SUPER_ADMIN', iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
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

const start = await overview();
check('overview needs sign-in', (await call('GET', '/api/academic-sessions/overview', null, {}))[0] === 401);
check('exactly one active session at start', start.success && activeCount(start) === 1, JSON.stringify(start.counts));
const originalActive = start.activeSession;
check('active session reports its enrolled students', typeof originalActive.studentCount === 'number');
const sessionsWithStudents = start.sessions.filter((s) => s.studentCount > 0);
check('some session has enrolled students (data to test the delete guard)', sessionsWithStudents.length > 0);

// ---- the delete guard on real data: every session that has students is refused
for (const s of sessionsWithStudents) {
  const [st, b] = await call('DELETE', `/api/academic-sessions/${s.id}`);
  check(`delete ${s.name} (${s.studentCount} students) is refused`, st === 409 && b.code === 'HAS_STUDENTS' && b.error.includes(String(s.studentCount)), `${st} ${b.error || ''}`);
}
check('those sessions still exist', (await overview()).sessions.filter((s) => s.studentCount > 0).length === sessionsWithStudents.length);

// ---- create validation
const yr = 2040;
const good = { name: `${yr}-${yr + 1}`, startDate: `${yr}-04-01`, endDate: `${yr + 1}-03-31` };
check('bad name refused', (await call('POST', '/api/academic-sessions', { ...good, name: '2040' }))[0] === 400);
check('end before start refused', (await call('POST', '/api/academic-sessions', { ...good, startDate: `${yr + 1}-03-31`, endDate: `${yr}-04-01` }))[0] === 400);
check('dates in the wrong year refused', (await call('POST', '/api/academic-sessions', { ...good, startDate: `${yr - 1}-04-01`, endDate: `${yr}-03-31` }))[0] === 400);
check('duplicate of an existing session refused', (await call('POST', '/api/academic-sessions', { name: originalActive.name, startDate: originalActive.startDate, endDate: originalActive.endDate }))[0] === 400);
check('overlapping tenure refused', (await call('POST', '/api/academic-sessions', { name: `${yr + 5}-${yr + 6}`, startDate: originalActive.startDate, endDate: `${yr + 6}-03-31` }))[0] === 400);
const [cs, created] = await call('POST', '/api/academic-sessions', { ...good, status: 'ACTIVE' });
check('a session cannot be created as ACTIVE; dates decide', cs === 200 && created.status === 'INACTIVE', `${cs} ${created.status}`);
check('creating did not change the active session', (await overview()).activeSession.id === originalActive.id);

// ---- a full settings save cannot rewrite sessions
const [, settings] = await call('GET', '/api/settings');
const tampered = { ...settings, currentAcademicSession: created.name, academicSessions: settings.academicSessions.map((s) => ({ ...s, status: 'ACTIVE' })) };
const [ps] = await call('PUT', '/api/settings', tampered);
const afterPut = await overview();
check('settings save is accepted', ps === 200, String(ps));
check('settings save cannot change the active session or statuses', afterPut.activeSession.id === originalActive.id && activeCount(afterPut) === 1);
check('settings still report the same current session', (await call('GET', '/api/settings'))[1].currentAcademicSession === originalActive.name);

// ---- edit guards
check('status cannot be set through edit', (await call('PUT', `/api/academic-sessions/${created.id}`, { status: 'ACTIVE' }))[0] === 400);
const [rs, renamed] = await call('PUT', `/api/academic-sessions/${created.id}`, { name: `${yr}-${yr + 1}`, description: 'test note' });
check('empty upcoming session: note can be edited', rs === 200 && renamed.description === 'test note');
const activeRename = await call('PUT', `/api/academic-sessions/${originalActive.id}`, { name: '2099-2100', startDate: '2099-04-01', endDate: '2100-03-31' });
check('session with students cannot be renamed', activeRename[0] === 409 && activeRename[1].code === 'NAME_LOCKED', `${activeRename[0]} ${activeRename[1].error || ''}`);

// ---- activation: only one active, others move to Inactive / Archive, history untouched
const readStudents = async () => (await (await fetch(B + '/api/students?limit=1000', { headers: H })).json().catch(() => null)) || {};
const studentsBefore = await readStudents();
const sig = (r) => JSON.stringify([r.pagination?.total, ...(r.data || []).map((x) => [x.id, x.academicSession, x.status, x.classId])].map((x) => x).sort());
const [as, act] = await call('POST', `/api/academic-sessions/${created.id}/activate`);
check('activation of an upcoming session succeeds', as === 200 && act.success === true, `${as} ${act.error || ''}`);
const sw = await overview();
check('exactly one active session after switching', activeCount(sw) === 1 && sw.activeSession.id === created.id);
check('previous active session moved to Archive', sw.sessions.find((s) => s.id === originalActive.id).status === 'ARCHIVE');
check('settings current session follows the switch', (await call('GET', '/api/settings'))[1].currentAcademicSession === created.name);
check('enrolled counts are unchanged by switching', sw.sessions.find((s) => s.id === originalActive.id).studentCount === originalActive.studentCount);
if ((studentsBefore.data || []).length) {
  const studentsAfter = await readStudents();
  check('no student record changed by switching', sig(studentsBefore) === sig(studentsAfter), `${studentsBefore.data.length} students compared`);
}
check('the new active session cannot be deleted', (await call('DELETE', `/api/academic-sessions/${created.id}`))[0] === 409);
check('re-activating the active session is a no-op', (await call('POST', `/api/academic-sessions/${created.id}/activate`))[1].unchanged === true);

// ---- put things back, then delete the empty test session
const [bs, back] = await call('POST', `/api/academic-sessions/${originalActive.id}/activate`);
check('original session can be made active again', bs === 200 && back.success, `${bs} ${back.error || ''}`);
const restored = await overview();
check('original active session restored; test session is upcoming again', restored.activeSession.id === originalActive.id && restored.sessions.find((s) => s.id === created.id).status === 'INACTIVE');
const completed = restored.sessions.find((s) => s.status === 'ARCHIVE' && s.tenure === 'COMPLETED');
if (completed) {
  const [cs2, cb] = await call('POST', `/api/academic-sessions/${completed.id}/activate`);
  check('a completed session cannot be activated', cs2 === 409 && cb.code === 'SESSION_COMPLETED', `${cs2} ${cb.error || ''}`);
  const [es, eb] = await call('PUT', `/api/academic-sessions/${completed.id}`, { startDate: `${completed.startDate.slice(0, 4)}-04-02` });
  check('an archived session keeps its dates', es === 409 && eb.code === 'ARCHIVED_LOCKED', `${es} ${eb.error || ''}`);
}
const [ds] = await call('DELETE', `/api/academic-sessions/${created.id}`);
check('empty test session is deleted', ds === 200, String(ds));
check('deleted session is gone and one active remains', (await overview()).sessions.every((s) => s.id !== created.id) && activeCount(await overview()) === 1);
check('deleting an unknown session is a 404', (await call('DELETE', `/api/academic-sessions/${created.id}`))[0] === 404);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
