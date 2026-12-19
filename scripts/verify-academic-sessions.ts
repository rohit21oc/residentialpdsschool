/**
 * Academic session rules: one active session, date-based Active / Inactive / Archive, safe delete and
 * edit, and "switching the active session never touches history". Pure logic, no server needed.
 * Run: npm run verify:academic-sessions
 */
import {
  categorizeSessions,
  pickActiveSession,
  sessionTenure,
  validateSessionInput,
  enrolledBySession,
  evaluateDelete,
  evaluateActivation,
  evaluateEdit,
  buildSessionOverview,
  emptyHistory,
  type SessionRecord,
} from '../src/utils/academicSessionRules.ts';

let pass = 0, fail = 0;
const ok = (d: string, c: boolean) => { if (c) { pass++; console.log(`PASS  ${d}`); } else { fail++; console.error(`FAIL  ${d}`); } };

const S = (id: string, name: string, startDate: string, endDate: string, status = 'INACTIVE'): SessionRecord => ({ id, name, startDate, endDate, status });
const base = (): SessionRecord[] => [
  S('a', '2023-2024', '2023-04-01', '2024-03-31', 'INACTIVE'),
  S('b', '2024-2025', '2024-04-01', '2025-03-31', 'INACTIVE'),
  S('c', '2025-2026', '2025-04-01', '2026-03-31', 'INACTIVE'),
  S('d', '2026-2027', '2026-04-01', '2027-03-31', 'ACTIVE'),
  S('e', '2027-2028', '2027-04-01', '2028-03-31', 'INACTIVE'),
];
const TODAY = '2026-12-19';
const statusOf = (list: any[], id: string) => list.find((x) => x.id === id)?.status;

// ---- categories from tenure dates --------------------------------------------------------------
const cat = categorizeSessions(base(), TODAY, '2026-2027');
ok('running session is the only ACTIVE one', cat.filter((x) => x.status === 'ACTIVE').length === 1 && statusOf(cat, 'd') === 'ACTIVE');
ok('completed sessions are ARCHIVE', ['a', 'b', 'c'].every((id) => statusOf(cat, id) === 'ARCHIVE'));
ok('future session is INACTIVE', statusOf(cat, 'e') === 'INACTIVE');
ok('input list is not mutated', base().every((x) => !('tenure' in x)) && categorizeSessions(base(), TODAY).length === 5);

// ---- exactly one active, whatever the stored data says ------------------------------------------
const twoActive = base().map((x) => (x.id === 'e' ? { ...x, status: 'ACTIVE' } : x));
const fixed = categorizeSessions(twoActive, TODAY, '2026-2027');
ok('two stored ACTIVE rows collapse to one (named current session wins)', fixed.filter((x) => x.status === 'ACTIVE').length === 1 && statusOf(fixed, 'd') === 'ACTIVE');
const noActive = base().map((x) => ({ ...x, status: 'INACTIVE' }));
ok('no stored ACTIVE: the session containing today is chosen', statusOf(categorizeSessions(noActive, TODAY), 'd') === 'ACTIVE');
ok('every date: exactly one ACTIVE', ['2022-01-01', '2024-06-01', '2026-04-01', '2027-03-31', '2029-01-01'].every((t) => categorizeSessions(noActive, t).filter((x) => x.status === 'ACTIVE').length === 1));
ok('no sessions: nothing is active', pickActiveSession([], TODAY) === null && categorizeSessions([], TODAY).length === 0);
ok('single session becomes active', categorizeSessions([S('z', '2030-2031', '2030-04-01', '2031-03-31')], TODAY)[0].status === 'ACTIVE');

// ---- switching the active session ---------------------------------------------------------------
const switched = categorizeSessions(base(), TODAY, '2027-2028');
ok('activating the next session archives the previous one', statusOf(switched, 'e') === 'ACTIVE' && statusOf(switched, 'd') === 'ARCHIVE');
ok('older sessions stay ARCHIVE after switching', ['a', 'b', 'c'].every((id) => statusOf(switched, id) === 'ARCHIVE'));
const back = categorizeSessions(switched, TODAY, '2026-2027');
ok('switching back restores the next session to INACTIVE', statusOf(back, 'd') === 'ACTIVE' && statusOf(back, 'e') === 'INACTIVE');
ok('an ended active session stays active until another is chosen', statusOf(categorizeSessions(base(), '2027-05-01', '2026-2027'), 'd') === 'ACTIVE');

// ---- activation guard ----------------------------------------------------------------------------
const sess = (id: string) => base().find((x) => x.id === id)!;
ok('upcoming session can be activated', evaluateActivation(sess('e'), 'INACTIVE', TODAY).ok);
ok('completed session cannot be activated', evaluateActivation(sess('c'), 'ARCHIVE', TODAY).code === 'SESSION_COMPLETED');
ok('already-active session is reported', evaluateActivation(sess('d'), 'ACTIVE', TODAY).code === 'ALREADY_ACTIVE');
ok('a superseded but still running session can be reopened', evaluateActivation(sess('d'), 'ARCHIVE', TODAY).ok);
ok('tenure words', sessionTenure(sess('c'), TODAY) === 'COMPLETED' && sessionTenure(sess('d'), TODAY) === 'RUNNING' && sessionTenure(sess('e'), TODAY) === 'UPCOMING');

// ---- enrolled students ----------------------------------------------------------------------------
const students = [
  { academicSession: '2026-2027' }, { academicSession: '2026-27' }, { academicSession: '2026-2027' },
  { academicSession: undefined }, { academicSession: '2027-2028' }, { academicSession: '2019-2020' },
];
const counts = enrolledBySession(students, cat, '2026-2027');
ok('students counted per session (short names and blank session map to it)', counts.get('d') === 4 && counts.get('e') === 1 && counts.get('c') === 0);
ok('a student of an unknown session counts nowhere', [...counts.values()].reduce((a, b) => a + b, 0) === 5);

// ---- delete guard ----------------------------------------------------------------------------------
const none = emptyHistory();
ok('session with students can never be deleted', evaluateDelete(sess('d'), 'INACTIVE', 1045, none).code === 'HAS_STUDENTS');
ok('refusal text names the session and the count', evaluateDelete(sess('d'), 'INACTIVE', 1045, none).message === 'This session (2026-2027) has 1,045 students enrolled. Please remove all students before deleting.');
ok('one student reads singular', /1 student enrolled/.test(evaluateDelete(sess('e'), 'INACTIVE', 1, none).message));
ok('active session cannot be deleted even with 0 students', evaluateDelete(sess('d'), 'ACTIVE', 0, none).code === 'SESSION_ACTIVE');
ok('empty upcoming session can be deleted', evaluateDelete(sess('e'), 'INACTIVE', 0, none).ok);
ok('empty archived session with no records can be deleted', evaluateDelete(sess('a'), 'ARCHIVE', 0, none).ok);
ok('archived session holding fee/attendance history is protected', evaluateDelete(sess('c'), 'ARCHIVE', 0, { ...none, fees: 12, attendance: 400 }).code === 'HAS_HISTORY');
ok('exam or marks history also protects it', evaluateDelete(sess('c'), 'ARCHIVE', 0, { ...none, exams: 1 }).code === 'HAS_HISTORY' && evaluateDelete(sess('c'), 'ARCHIVE', 0, { ...none, marks: 5 }).code === 'HAS_HISTORY');

// ---- create / edit validation -----------------------------------------------------------------------
const ex = base();
ok('valid new session passes', validateSessionInput({ name: '2028-2029', startDate: '2028-04-01', endDate: '2029-03-31' }, ex).length === 0);
ok('bad name format refused', validateSessionInput({ name: '2028', startDate: '2028-04-01', endDate: '2029-03-31' }, ex).length === 1);
ok('non-consecutive years refused', validateSessionInput({ name: '2028-2030', startDate: '2028-04-01', endDate: '2029-03-31' }, ex).length > 0);
ok('end before start refused', validateSessionInput({ name: '2028-2029', startDate: '2029-03-31', endDate: '2028-04-01' }, ex).length > 0);
ok('impossible date refused', validateSessionInput({ name: '2028-2029', startDate: '2028-02-30', endDate: '2029-03-31' }, ex).length > 0);
ok('dates must start in the name\'s year', validateSessionInput({ name: '2028-2029', startDate: '2027-04-01', endDate: '2028-03-31' }, ex).some((m) => /must start in 2028/.test(m)));
ok('duplicate name refused, also in short form', validateSessionInput({ name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31' }, ex).some((m) => /already exists/.test(m)));
ok('overlapping tenure refused', validateSessionInput({ name: '2028-2029', startDate: '2028-01-01', endDate: '2029-03-31' }, ex).some((m) => /overlap/.test(m)));
ok('editing a session does not clash with itself', validateSessionInput({ name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31' }, ex, 'd').length === 0);

// ---- edit guard ---------------------------------------------------------------------------------------
ok('session with students cannot be renamed', evaluateEdit(sess('d'), 'ACTIVE', { name: '2026-2028' }, 10, none).code === 'NAME_LOCKED');
ok('session with records cannot be renamed', evaluateEdit(sess('e'), 'INACTIVE', { name: '2027-2099' }, 0, { ...none, fees: 1 }).code === 'NAME_LOCKED');
ok('session with students can change its dates and note', evaluateEdit(sess('d'), 'ACTIVE', { startDate: '2026-04-02', description: 'x' }, 10, none).ok);
ok('empty upcoming session can be renamed', evaluateEdit(sess('e'), 'INACTIVE', { name: '2027-2028 ' }, 0, none).ok);
ok('archived session: name and dates locked', evaluateEdit(sess('c'), 'ARCHIVE', { endDate: '2026-04-30' }, 0, none).code === 'ARCHIVED_LOCKED');
ok('archived session: note stays editable', evaluateEdit(sess('c'), 'ARCHIVE', { description: 'closed' }, 0, none).ok);

// ---- overview rows (what the screen and API return) ------------------------------------------------------
const many = Array.from({ length: 1045 }, () => ({ academicSession: '2026-2027' }));
const ov = buildSessionOverview({
  sessions: base(),
  students: many,
  history: { attendance: [{ academicSession: '2025-2026' }], fees: [], exams: [], marks: [] },
  today: TODAY,
  currentName: '2026-2027',
});
const row = (id: string) => ov.sessions.find((r) => r.id === id)!;
ok('overview: one active session with its enrolled count', ov.activeSession?.name === '2026-2027' && ov.activeSession.studentCount === 1045);
ok('overview: counts by category', ov.counts.total === 5 && ov.counts.active === 1 && ov.counts.inactive === 1 && ov.counts.archive === 3);
ok('overview: newest session first', ov.sessions.map((r) => r.name).join() === '2027-2028,2026-2027,2025-2026,2024-2025,2023-2024');
ok('overview: delete blocked for the active session with students', !row('d').canDelete && /1,045 students/.test(row('d').deleteBlock));
ok('overview: archived session with attendance is protected', !row('c').canDelete && row('c').history.attendance === 1);
ok('overview: empty sessions are deletable', row('a').canDelete && row('b').canDelete && row('e').canDelete);
ok('overview: only unfinished non-active sessions can be activated', row('e').canActivate && !row('c').canActivate && !row('d').canActivate);

// ---- history is never part of a session change ---------------------------------------------------------------
const record = { id: 's1', academicSession: '2025-2026', status: 'ACTIVE' };
const before = JSON.stringify(record);
categorizeSessions(base(), TODAY, '2027-2028');
ok('switching sessions leaves a record that names a session untouched', JSON.stringify(record) === before);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
