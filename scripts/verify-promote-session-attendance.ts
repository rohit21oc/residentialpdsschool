/**
 * Regression tests: Promote Class session validation + session-aware attendance.
 * No server or database: pure rules from src/utils/academicSession.ts, and the attendance roster route
 * driven through a stub Express app.
 *
 * Run: npx tsx scripts/verify-promote-session-attendance.ts
 */
import {
  attendanceForSession,
  defaultPromotionSession,
  findSavedSession,
  isAttendanceEligible,
  isFutureEnrollmentMark,
  promotionSessionOptions,
  resolveSessionChoice,
  validatePromotionSession,
} from '../src/utils/academicSession.ts';
import { registerAttendanceRosterRoutes } from '../server/routes/attendanceRosterRoutes.ts';
import { buildClassRoster, countRoster } from '../server/services/attendanceRoster.ts';

let failures = 0;
const check = (name: string, ok: boolean, info = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !info ? '' : `  (${info})`}`);
};

// Sessions exactly as Academics saves them (School Settings → academicSessions).
const sessions = [
  { name: '2025-2026', startDate: '2025-04-01', endDate: '2026-03-31', status: 'INACTIVE' },
  { name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31', status: 'ACTIVE' },
  { name: '2027-2028', startDate: '2027-04-01', endDate: '2028-03-31', status: 'INACTIVE' },
];
const CURRENT = '2026-2027';

// ---------------------------------------------------------------------------------------------
// 1. Promote Class: the new session comes from Academics and is validated
// ---------------------------------------------------------------------------------------------
const opts = promotionSessionOptions(sessions, CURRENT);
check('options: only sessions created in Academics, current onwards', opts.map((o) => o.name).join() === '2026-2027,2027-2028', opts.map((o) => o.name).join());
check('options: past session is not offered', !opts.some((o) => o.name === '2025-2026'));
check('options: nothing is generated when Academics has no later session', promotionSessionOptions([sessions[1]], CURRENT).length === 1);
check('options: empty Academics list gives no options (no invented sessions)', promotionSessionOptions([], CURRENT).length === 0 && promotionSessionOptions(undefined, CURRENT).length === 0);
check('options: duplicates ("2027-28" and "2027-2028") are offered once', promotionSessionOptions([...sessions, { name: '2027-28' }], CURRENT).filter((o) => o.name.startsWith('2027')).length === 1);
check('default: the first session after the current one', defaultPromotionSession(opts, CURRENT) === '2027-2028');
check('default: blank when Academics has no later session', defaultPromotionSession(promotionSessionOptions([sessions[1]], CURRENT), CURRENT) === '');

const ok = validatePromotionSession('2027-2028', sessions, CURRENT);
check('validate: a session from Academics is accepted', ok.ok && ok.session === '2027-2028');
const short = validatePromotionSession('2027-28', sessions, CURRENT);
check('validate: "2027-28" resolves to the name Academics saved', short.ok && short.session === '2027-2028');
const unknown = validatePromotionSession('2030-2031', sessions, CURRENT);
check('validate: a session NOT created in Academics is refused', !unknown.ok && /Academics/.test(unknown.error));
const typo = validatePromotionSession('2027-2099', sessions, CURRENT);
check('validate: free-typed text that looks like a session is still refused', !typo.ok);
const empty = validatePromotionSession('  ', sessions, CURRENT);
check('validate: an empty choice is refused (no silent default)', !empty.ok);
const past = validatePromotionSession('2025-2026', sessions, CURRENT);
check('validate: promoting into a past session is refused', !past.ok && /past/.test(past.error));
const same = validatePromotionSession('2026-2027', sessions, CURRENT);
check('validate: the current session itself is allowed (mid-session class change)', same.ok);
check('validate: refused when Academics has no sessions at all', !validatePromotionSession('2027-2028', [], CURRENT).ok);
check('findSavedSession matches by start year', findSavedSession(sessions, '2027-28')?.name === '2027-2028');

const pick = resolveSessionChoice('', sessions, CURRENT);
check('resolve: empty means the current session', pick.ok && pick.session === CURRENT);
check('resolve: unknown session is refused', !resolveSessionChoice('1999-2000', sessions, CURRENT).ok);
check('resolve: current session is valid even when the settings copy lacks its row', resolveSessionChoice(CURRENT, [], CURRENT).ok);

// ---------------------------------------------------------------------------------------------
// 2. Attendance: only students enrolled in the session
// ---------------------------------------------------------------------------------------------
const mk = (id: string, o: any = {}) => ({
  id,
  name: `Student ${id}`,
  rollNumber: id.replace(/\D/g, ''),
  classId: 'play',
  className: 'Play',
  section: 'A',
  status: 'ACTIVE',
  academicSession: CURRENT,
  ...o,
});
const current = mk('1');
const promoted = mk('2', { classId: 'nursery', className: 'Nursery', academicSession: '2027-2028' }); // promoted into next session (still ACTIVE)
const advance = mk('3', { classId: 'nursery', className: 'Nursery', academicSession: '2027-2028', status: 'ADMITTED' });
const legacy = mk('4', { academicSession: undefined });
const suspended = mk('5', { status: 'SUSPENDED' });
const sameYearShort = mk('6', { academicSession: '2026-27' });

check('eligible: ACTIVE student of the current session', isAttendanceEligible(current, CURRENT));
check('NOT eligible: promoted into a future session (ACTIVE status)', !isAttendanceEligible(promoted, CURRENT));
check('NOT eligible: advance admission (ADMITTED)', !isAttendanceEligible(advance, CURRENT));
check('eligible: legacy record with no session counts as current', isAttendanceEligible(legacy, CURRENT));
check('eligible: "2026-27" is the same session as "2026-2027"', isAttendanceEligible(sameYearShort, CURRENT));
check('NOT eligible: suspended student (status rule still applies)', !isAttendanceEligible(suspended, CURRENT));
check('when 2027-2028 becomes the active session the promoted student is eligible', isAttendanceEligible(promoted, '2027-2028'));
check('...and the not-promoted student of the old session is not', !isAttendanceEligible(current, '2027-2028'));

// Roster builder: promoted student sitting in Nursery-A must not be listed, counts must match the list.
const classes = [{ id: 'play', name: 'Play' }, { id: 'nursery', name: 'Nursery' }];
const all = [current, promoted, advance, legacy, suspended, sameYearShort, mk('7', { classId: 'nursery', className: 'Nursery' })];
const today = '2026-12-17';
const marks = [
  { studentId: '7', status: 'PRESENT', date: today },
  { studentId: '2', status: 'PRESENT', date: today }, // saved by the old register against the future enrollment
];
const nursery = buildClassRoster({
  students: all,
  attendance: marks,
  classes,
  classId: 'nursery',
  section: 'A',
  date: today,
  academicSession: CURRENT,
  isEligible: (s) => isAttendanceEligible(s as any, CURRENT),
});
check('roster Nursery-A: only the student really in Nursery for 2026-2027', nursery.students.map((s) => s.id).join() === '7', nursery.students.map((s) => s.id).join());
check('roster Nursery-A: promoted/admitted students are not listed', !nursery.students.some((s) => s.id === '2' || s.id === '3'));
check('roster Nursery-A: the future-enrollment mark is not shown', nursery.attendance.length === 1 && nursery.attendance[0].studentId === '7');
check('roster counts follow the list (total 1, present 1, notMarked 0)', nursery.counts.total === 1 && nursery.counts.present === 1 && nursery.counts.notMarked === 0, JSON.stringify(nursery.counts));
const play = buildClassRoster({ students: all, attendance: [], classes, classId: 'play', section: 'A', date: today, academicSession: CURRENT, isEligible: (s) => isAttendanceEligible(s as any, CURRENT) });
check('roster Play-A: current, legacy and short-named students; not the suspended one', play.students.map((s) => s.id).join() === '1,4,6', play.students.map((s) => s.id).join());
check('roster Play-A: counts = 3 total, 3 not marked', play.counts.total === 3 && play.counts.notMarked === 3);
check('countRoster: late and leave are counted, notMarked never negative', JSON.stringify(countRoster(4, [{ status: 'LATE' }, { status: 'LEAVE' }, { status: 'ABSENT' }])) === JSON.stringify({ total: 4, present: 0, absent: 1, late: 1, leave: 1, notMarked: 1 }));

// ---------------------------------------------------------------------------------------------
// 3. History is preserved (nothing is dropped from the data)
// ---------------------------------------------------------------------------------------------
const byId = new Map(all.map((s) => [s.id, s as any]));
const history = [
  { id: 'h1', studentId: '2', classId: 'play', section: 'A', date: '2026-08-10', status: 'PRESENT' }, // attended Play-A before promotion
  { id: 'h2', studentId: '2', classId: 'nursery', section: 'A', date: '2026-12-17', status: 'PRESENT' }, // marked against the future class
  { id: 'h3', studentId: '1', classId: 'play', section: 'A', date: '2026-12-17', status: 'ABSENT' },
  { id: 'h4', studentId: '2', className: 'Nursery', section: 'a', date: '2026-12-16', status: 'ABSENT' }, // class given by name
];
const kept = attendanceForSession(history as any, byId as any, CURRENT).map((r: any) => r.id).join();
check('history: attendance in the class the student really attended is kept', kept === 'h1,h3', kept);
check('history: the original array is not mutated (nothing deleted)', history.length === 4);
check('future-enrollment mark: class matched by name and section case-insensitively', isFutureEnrollmentMark(history[3] as any, promoted as any, CURRENT));
check('future-enrollment mark: not applied to a student of the current session', !isFutureEnrollmentMark(history[2] as any, current as any, CURRENT));
check('future-enrollment mark: not applied when the student record is unknown', !isFutureEnrollmentMark(history[0] as any, undefined, CURRENT));
const afterActivation = attendanceForSession(history as any, byId as any, '2027-2028').map((r: any) => r.id).join();
check('once 2027-2028 is current nothing is hidden for the promoted student', afterActivation === 'h1,h2,h3,h4', afterActivation);

// ---------------------------------------------------------------------------------------------
// 4. API level: GET /api/attendance/roster through the real route handler
// ---------------------------------------------------------------------------------------------
type Handler = (req: any, res: any) => void;
const routes = new Map<string, Handler>();
const stubApp: any = { get: (path: string, _mw: unknown, handler: Handler) => routes.set(path, handler) };
const sessionState = { current: CURRENT };
registerAttendanceRosterRoutes(stubApp, {
  requireAuth: ((_req: any, _res: any, next: any) => next()) as any,
  getAuth: () => ({ user: { id: 'u1', name: 'Admin' }, session: { role: 'SUPER_ADMIN' } }),
  findTeacher: () => null,
  isIncharge: () => true,
  getStudents: () => all as any,
  getAttendance: () => marks as any,
  getClasses: () => classes,
  isEligible: (st, sess) => isAttendanceEligible(st as any, sess),
  getCurrentSession: () => sessionState.current,
  getSessions: () => sessions,
  today: () => today,
});
const call = (query: Record<string, string>) => {
  const out: { status: number; body: any } = { status: 200, body: null };
  const res: any = {
    setHeader() {},
    status(c: number) { out.status = c; return res; },
    json(b: any) { out.body = b; return res; },
  };
  routes.get('/api/attendance/roster')!({ query }, res);
  return out;
};

const r1 = call({ classId: 'nursery', section: 'A', date: today });
check('API roster (default session): promoted student is absent from Nursery-A', r1.status === 200 && r1.body.students.length === 1 && r1.body.students[0].id === '7');
check('API roster: response names the session and carries server counts', r1.body.academicSession === CURRENT && r1.body.counts.total === 1);
const r2 = call({ classId: 'nursery', section: 'A', date: today, academicSession: '2027-28' });
check('API roster: a selected future session lists its own students (promoted ACTIVE student only)', r2.status === 200 && r2.body.students.map((s: any) => s.id).join() === '2', r2.body?.students?.map((s: any) => s.id).join());
check('API roster: that session\'s counts match its list', r2.body.counts.total === 1 && r2.body.academicSession === '2027-2028');
const r3 = call({ classId: 'nursery', section: 'A', date: today, academicSession: '2031-2032' });
check('API roster: a session not created in Academics is refused with 400', r3.status === 400 && /Academics/.test(r3.body.error));
sessionState.current = '2027-2028';
const r4 = call({ classId: 'nursery', section: 'A', date: today });
check('API roster: after the session is activated the promoted student appears', r4.body.students.some((s: any) => s.id === '2'));
const r5 = call({ classId: 'nursery', section: 'A', date: today, academicSession: '2027-2028', rev: r4.body.rev });
check('API roster: unchanged revision still short-circuits', r5.body.unchanged === true);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
