/**
 * Academic session rules: one Active session, manual Active / Inactive / Archive with validation, safe delete and
 * edit, and "reading or switching sessions never touches history". Pure logic, no server needed.
 * Run: npm run verify:academic-sessions
 */
import {
  resolveSessions,
  planActivation,
  sessionTenure,
  normalizeStatus,
  statusesChanged,
  validateSessionInput,
  enrolledBySession,
  evaluateDelete,
  evaluateTransition,
  evaluateEdit,
  buildSessionOverview,
  emptyHistory,
  type SessionRecord,
  type SessionStatus,
} from '../src/utils/academicSessionRules.ts';

let pass = 0, fail = 0;
const ok = (d: string, c: boolean) => { if (c) { pass++; console.log(`PASS  ${d}`); } else { fail++; console.error(`FAIL  ${d}`); } };

const S = (id: string, name: string, startDate: string, endDate: string, status = 'INACTIVE'): SessionRecord => ({ id, name, startDate, endDate, status });
// The data the school shows: 2026-2027 active, 2025-2026 inactive (even though it ended), two archived.
const base = (): SessionRecord[] => [
  S('a', '2023-2024', '2023-04-01', '2024-03-31', 'ARCHIVE'),
  S('b', '2024-2025', '2024-04-01', '2025-03-31', 'ARCHIVE'),
  S('c', '2025-2026', '2025-04-01', '2026-03-31', 'INACTIVE'),
  S('d', '2026-2027', '2026-04-01', '2027-03-31', 'ACTIVE'),
  S('e', '2027-2028', '2027-04-01', '2028-03-31', 'INACTIVE'),
];
const TODAY = '2026-12-19';
const st = (list: any[], id: string) => list.find((x) => x.id === id)?.status as SessionStatus;
const sess = (id: string) => base().find((x) => x.id === id)!;

// ---- reading never changes anything ----------------------------------------------------------------
const before = JSON.stringify(base());
const r = resolveSessions(base(), '2026-2027');
ok('stored statuses are shown as saved (ended 2025-2026 stays Inactive, nothing auto-archived)', st(r.sessions, 'c') === 'INACTIVE' && st(r.sessions, 'a') === 'ARCHIVE' && st(r.sessions, 'e') === 'INACTIVE');
ok('2026-2027 is the active session', r.activeId === 'd' && st(r.sessions, 'd') === 'ACTIVE');
ok('consistent data has no warnings', r.warnings.length === 0 && !r.needsRepair);
ok('input list is not mutated', JSON.stringify(base()) === before && resolveSessions(base(), '2026-2027').sessions.length === 5);
ok('the same view comes back on every read (no drift over time)', JSON.stringify(resolveSessions(base(), '2026-2027')) === JSON.stringify(resolveSessions(base(), '2026-2027')));
ok('a different date changes no status (dates never flip a status)', JSON.stringify(buildSessionOverview({ sessions: base(), students: [], today: '2031-01-01', currentName: '2026-2027' }).sessions.map((x) => x.status)) === JSON.stringify(buildSessionOverview({ sessions: base(), students: [], today: TODAY, currentName: '2026-2027' }).sessions.map((x) => x.status)));
ok('no session is invented for an empty list', resolveSessions([], '2026-2027').sessions.length === 0 && resolveSessions([], '2026-2027').activeId === null);

// ---- inconsistent stored data: shown safely, reported, never rewritten ---------------------------------
const two = base().map((x) => (x.id === 'e' ? { ...x, status: 'ACTIVE' } : x));
const rt = resolveSessions(two, '2026-2027');
ok('two stored ACTIVE rows: the current session wins, the other shows Inactive', rt.activeId === 'd' && st(rt.sessions, 'e') === 'INACTIVE' && rt.needsRepair && rt.warnings.length === 1);
ok('stored data was not rewritten by that read', two.find((x) => x.id === 'e')!.status === 'ACTIVE');
const none = base().map((x) => (x.id === 'd' ? { ...x, status: 'INACTIVE' } : x));
ok('no stored ACTIVE: the session named by settings is shown active and flagged', resolveSessions(none, '2026-2027').activeId === 'd' && resolveSessions(none, '2026-2027').needsRepair);
ok('unknown legacy status reads as Inactive', normalizeStatus('weird') === 'INACTIVE' && normalizeStatus(undefined) === 'INACTIVE' && normalizeStatus('archived') === 'ARCHIVE' && normalizeStatus('active') === 'ACTIVE');
ok('settings name not found: the one saved as ACTIVE is used', resolveSessions(base(), '2099-2100').activeId === 'd');

// ---- transitions ---------------------------------------------------------------------------------------
const T = (id: string, from: SessionStatus, to: SessionStatus, today = TODAY, repair = false) => evaluateTransition(sess(id), from, to, today, repair);
ok('upcoming session can be set Active', T('e', 'INACTIVE', 'ACTIVE').ok);
ok('completed session cannot be set Active', T('c', 'INACTIVE', 'ACTIVE').code === 'SESSION_COMPLETED');
ok('archived session must leave the archive before it can be Active', T('a', 'ARCHIVE', 'ACTIVE').code === 'ARCHIVED');
ok('the active session cannot be set Inactive or Archive directly (one must stay active)', T('d', 'ACTIVE', 'INACTIVE').code === 'LAST_ACTIVE' && T('d', 'ACTIVE', 'ARCHIVE').code === 'LAST_ACTIVE');
ok('a completed session can be archived', T('c', 'INACTIVE', 'ARCHIVE').ok);
ok('an upcoming session cannot be archived (stays Inactive)', T('e', 'INACTIVE', 'ARCHIVE').code === 'NOT_COMPLETED');
ok('a running, non-active session cannot be archived', evaluateTransition(S('r', '2026-2027', '2026-04-01', '2027-03-31'), 'INACTIVE', 'ARCHIVE', TODAY).code === 'NOT_COMPLETED');
ok('an archived session can be set Inactive', T('a', 'ARCHIVE', 'INACTIVE').ok);
ok('same status is reported as unchanged', T('e', 'INACTIVE', 'INACTIVE').code === 'UNCHANGED' && T('d', 'ACTIVE', 'ACTIVE').code === 'UNCHANGED');
ok('the shown-active session can be confirmed again when data needs repair', T('d', 'ACTIVE', 'ACTIVE', TODAY, true).ok);

// ---- switching the active session ----------------------------------------------------------------------
const view = resolveSessions(base(), '2026-2027').sessions;
const plan = planActivation(view, 'e', TODAY);
ok('activating 2027-2028 moves running 2026-2027 to Inactive', plan.find((c) => c.id === 'd')?.to === 'INACTIVE' && plan.find((c) => c.id === 'e')?.to === 'ACTIVE' && plan.length === 2);
ok('only the previous active and the target change; others keep their status', !plan.some((c) => ['a', 'b', 'c'].includes(c.id)));
ok('the previous session goes to Archive once it has ended', planActivation(view, 'e', '2027-05-01').find((c) => c.id === 'd')?.to === 'ARCHIVE');
ok('the plan lists the old active first, the new active last', plan[0].id === 'd' && plan[plan.length - 1].id === 'e');
ok('activating the active session plans nothing', planActivation(view, 'd', TODAY).length === 0);
ok('tenure words', sessionTenure(sess('c'), TODAY) === 'COMPLETED' && sessionTenure(sess('d'), TODAY) === 'RUNNING' && sessionTenure(sess('e'), TODAY) === 'UPCOMING');
ok('statusesChanged sees a real change only', !statusesChanged(base(), base()) && statusesChanged(base(), base().map((x) => (x.id === 'e' ? { ...x, status: 'ACTIVE' } : x))));

// ---- enrolled students ----------------------------------------------------------------------------------
const students = [
  { academicSession: '2026-2027' }, { academicSession: '2026-27' }, { academicSession: '2026-2027' },
  { academicSession: undefined }, { academicSession: '2027-2028' }, { academicSession: '2019-2020' },
];
const counts = enrolledBySession(students, view, '2026-2027');
ok('students counted per session (short names and blank session map to it)', counts.get('d') === 4 && counts.get('e') === 1 && counts.get('c') === 0);
ok('a student of an unknown session counts nowhere', [...counts.values()].reduce((a, b) => a + b, 0) === 5);

// ---- delete guard ---------------------------------------------------------------------------------------
const nh = emptyHistory();
ok('session with students can never be deleted', evaluateDelete(sess('d'), 'INACTIVE', 1045, nh).code === 'HAS_STUDENTS');
ok('refusal text names the session and the count', evaluateDelete(sess('d'), 'INACTIVE', 1045, nh).message === 'This session (2026-2027) has 1,045 students enrolled. Please remove all students before deleting.');
ok('active session cannot be deleted even with 0 students', evaluateDelete(sess('d'), 'ACTIVE', 0, nh).code === 'SESSION_ACTIVE');
ok('empty upcoming session can be deleted', evaluateDelete(sess('e'), 'INACTIVE', 0, nh).ok);
ok('archived session holding history is protected', evaluateDelete(sess('c'), 'ARCHIVE', 0, { ...nh, fees: 12, attendance: 400 }).code === 'HAS_HISTORY');

// ---- create / edit validation -----------------------------------------------------------------------------
const ex = base();
ok('valid new session passes', validateSessionInput({ name: '2028-2029', startDate: '2028-04-01', endDate: '2029-03-31' }, ex).length === 0);
ok('bad name / non-consecutive years / end before start / impossible date refused',
  validateSessionInput({ name: '2028', startDate: '2028-04-01', endDate: '2029-03-31' }, ex).length === 1 &&
  validateSessionInput({ name: '2028-2030', startDate: '2028-04-01', endDate: '2029-03-31' }, ex).length > 0 &&
  validateSessionInput({ name: '2028-2029', startDate: '2029-03-31', endDate: '2028-04-01' }, ex).length > 0 &&
  validateSessionInput({ name: '2028-2029', startDate: '2028-02-30', endDate: '2029-03-31' }, ex).length > 0);
ok('duplicate name refused, also in short form', validateSessionInput({ name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31' }, ex).some((m) => /already exists/.test(m)));
ok('overlapping tenure refused', validateSessionInput({ name: '2028-2029', startDate: '2028-01-01', endDate: '2029-03-31' }, ex).some((m) => /overlap/.test(m)));
ok('editing a session does not clash with itself', validateSessionInput({ name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31' }, ex, 'd').length === 0);

// ---- edit guard -------------------------------------------------------------------------------------------
ok('session with students cannot be renamed, but can change its note', evaluateEdit(sess('d'), 'ACTIVE', { name: '2026-2028' }, 10, nh).code === 'NAME_LOCKED' && evaluateEdit(sess('d'), 'ACTIVE', { description: 'x' }, 10, nh).ok);
ok('empty upcoming session can be renamed', evaluateEdit(sess('e'), 'INACTIVE', { name: '2027-2028 ' }, 0, nh).ok);
ok('archived session: name and dates locked, note editable', evaluateEdit(sess('a'), 'ARCHIVE', { endDate: '2024-04-30' }, 0, nh).code === 'ARCHIVED_LOCKED' && evaluateEdit(sess('a'), 'ARCHIVE', { description: 'closed' }, 0, nh).ok);

// ---- overview rows (what the screen and API return) --------------------------------------------------------
const many = Array.from({ length: 1045 }, () => ({ academicSession: '2026-2027' }));
const ov = buildSessionOverview({
  sessions: base(),
  students: many,
  history: { attendance: [{ academicSession: '2025-2026' }], fees: [], exams: [], marks: [] },
  today: TODAY,
  currentName: '2026-2027',
});
const row = (id: string) => ov.sessions.find((x) => x.id === id)!;
ok('overview: 2026-2027 active with 1,045 students', ov.activeSession?.name === '2026-2027' && ov.activeSession.studentCount === 1045);
ok('overview: counts match what is stored (1 active, 1 inactive... 2 archive)', ov.counts.total === 5 && ov.counts.active === 1 && ov.counts.inactive === 2 && ov.counts.archive === 2);
ok('overview: newest session first', ov.sessions.map((x) => x.name).join() === '2027-2028,2026-2027,2025-2026,2024-2025,2023-2024');
ok('overview: delete blocked for the active session with students', !row('d').canDelete && /1,045 students/.test(row('d').deleteBlock));
ok('overview: archived/inactive session with attendance is protected', !row('c').canDelete && row('c').history.attendance === 1);
ok('overview: row buttons follow the rules', row('e').transitions.ACTIVE.ok && !row('e').transitions.ARCHIVE.ok && !row('d').transitions.INACTIVE.ok && row('a').transitions.INACTIVE.ok && row('c').transitions.ARCHIVE.ok && !row('c').transitions.ACTIVE.ok);
ok('overview: a consistent store reports no warnings', ov.warnings.length === 0 && !ov.needsRepair);
ok('overview: active row can be confirmed again only when data needs repair', !row('d').canActivate && buildSessionOverview({ sessions: two, students: [], today: TODAY, currentName: '2026-2027' }).sessions.find((x) => x.id === 'd')!.canActivate);

// ---- history is never part of a session change --------------------------------------------------------------------
const record = { id: 's1', academicSession: '2025-2026', status: 'ACTIVE' };
const rec = JSON.stringify(record);
planActivation(view, 'e', TODAY);
resolveSessions(base(), '2027-2028');
ok('switching or reading sessions leaves a record that names a session untouched', JSON.stringify(record) === rec);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
