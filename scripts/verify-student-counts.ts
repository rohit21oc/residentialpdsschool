/** Checks for src/utils/academicSession.ts (Dashboard and Students module counts). Run: npx tsx scripts/verify-student-counts.ts */
import { countStudents, sameSession, inCurrentSession, isUpcomingSession, sessionStartDate, admissionSessionOptions } from '../src/utils/academicSession';
let failures = 0;
const check = (n: string, ok: boolean, info = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok || !info ? '' : `  (${info})`}`); };
check('"2026-27" and "2026-2027" are the same session', sameSession('2026-27', '2026-2027') && sameSession('session-2026-2027', '2026 - 2027') && !sameSession('2028-2029', '2026-2027'));
check('a student without a session counts in the current session', inCurrentSession({}, '2026-2027'));
const list = [
  { id: '1', status: 'ACTIVE', academicSession: '2026-2027', admissionDate: '2026-04-05' },
  { id: '2', status: 'ACTIVE', academicSession: '2026-27', admissionDate: '2025-05-01' },
  { id: '3', status: 'ACTIVE', academicSession: '', admissionDate: '2026-06-01' },
  { id: '4', status: 'SUSPENDED', academicSession: '2026-2027', admissionDate: '2026-04-10' },
  { id: '5', status: 'ACTIVE', academicSession: '2028-2029', admissionDate: '2026-04-01' },
  { id: '6', status: 'ACTIVE', academicSession: '2028-2029', admissionDate: '2026-04-01' },
  { id: '7', status: 'WITHDRAWN', academicSession: '2025-2026', admissionDate: '2024-04-01' },
];
const c = countStudents(list, '2026-2027', '2026-04-01');
check('active = ACTIVE students of the current session (what the Dashboard shows)', c.active === 3, String(c.active));
check('total = current-session students of any status', c.total === 4, String(c.total));
check('inactive counts suspended / withdrawn in the session', c.inactive === 1, String(c.inactive));
check('newly admitted = admitted on or after the session start', c.newlyAdmitted === 3, String(c.newlyAdmitted));
check('active students saved in another session are listed, not counted', c.otherSessionIds.join() === '5,6' && c.otherSession[0].session === '2028-2029' && c.otherSession[0].count === 2);
check('inactive students of an old session are not flagged', !c.otherSessionIds.includes('7'));
// Advance admission (next session)
const adv = countStudents([...list, { id: '8', status: 'ADMITTED', academicSession: '2027-2028', admissionDate: '2026-11-19' }], '2026-2027', '2026-04-01');
check('an advance admission (ADMITTED, next session) is not counted and not flagged', adv.active === 3 && !adv.otherSessionIds.includes('8'));
check('upcoming session', isUpcomingSession('2027-28', '2026-2027') && !isUpcomingSession('2026-27', '2026-2027') && !isUpcomingSession('2025-2026', '2026-2027'));
check('session start: saved date in its own year, else 1 April', sessionStartDate('2027-2028', '2027-04-01') === '2027-04-01' && sessionStartDate('2028-2029', '2027-04-01') === '2028-04-01' && sessionStartDate('2027-2028', '') === '2027-04-01');
const opts = admissionSessionOptions(
  [{ name: '2025-2026', startDate: '2025-04-01' }, { name: '2028-2029', startDate: '2027-04-01' }, { name: '2027-2028', startDate: '2027-04-01' }, { name: '2026-2027', startDate: '2026-04-01' }],
  '2026-2027'
);
check('admission sessions = current + upcoming, oldest first', opts.map((o) => `${o.name}:${o.upcoming ? 'next' : 'cur'}:${o.startDate}`).join() === '2026-2027:cur:2026-04-01,2027-2028:next:2027-04-01,2028-2029:next:2028-04-01', JSON.stringify(opts));
console.log(failures ? `\n${failures} failed` : '\nAll student count checks passed.');
process.exit(failures ? 1 : 0);
