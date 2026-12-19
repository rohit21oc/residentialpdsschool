/**
 * Offline checks: session dropdowns list each session once (display only, nothing saved), and Classes & Sections
 * lists the classes of the viewed session. (src/utils/academicSessionList.ts, classesForSession in classDisplay.ts)
 * Usage: npx tsx scripts/verify-academic-session-display.ts
 */
import { uniqueSessions } from '../src/utils/academicSessionList.ts';
import { classesForSession } from '../src/utils/classDisplay.ts';
import { sameSession } from '../src/utils/academicSession.ts';

let pass = 0;
let fail = 0;
const check = (n: string, ok: boolean, d = '') => {
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`);
};

const dup: any[] = [
  { id: 'a', name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31', status: 'INACTIVE' },
  { id: 'b', name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31', status: 'ACTIVE' },
  { id: 'c', name: '2025-2026', startDate: '2025-04-01', endDate: '2026-03-31', status: 'ARCHIVE' },
];
const before = JSON.stringify(dup);
let r = uniqueSessions(dup, '2026-2027');
check('a session saved twice is listed once', r.filter((s) => s.name === '2026-2027').length === 1 && r.length === 2);
check('the copy shown is the Active one, not "Inactive"', r.find((s) => s.name === '2026-2027')?.id === 'b' && r.find((s) => s.name === '2026-2027')?.status === 'ACTIVE');
check('other sessions keep their stored status (Archive stays Archive)', r.find((s) => s.name === '2025-2026')?.status === 'ARCHIVE');
check('the saved list is not changed', JSON.stringify(dup) === before);
r = uniqueSessions([{ id: 'x', name: '2026-27', status: 'INACTIVE' }, { id: 'y', name: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31', status: 'ACTIVE' }], '2026-2027');
check('"2026-27" and "2026-2027" are one session', r.length === 1 && r[0].id === 'y');
r = uniqueSessions([{ id: 'x', name: '2026-2027', status: 'INACTIVE' }, { id: 'y', name: '2026-2027', status: 'ACTIVE' }], '2026-27');
check('current session typed in another form still shows the Active copy', r.length === 1 && r[0].status === 'ACTIVE');
r = uniqueSessions([{ id: 'a', name: '2026-2027', status: 'INACTIVE' }, { id: 'b', name: '2026-2027', status: 'INACTIVE' }], '2027-2028');
check('no copy is made Active when the session is not the current one', r.length === 1 && r[0].status === 'INACTIVE');
check('two different Active sessions are both left as saved (no status is rewritten)', uniqueSessions([{ id: 'a', name: '2026-2027', status: 'ACTIVE' }, { id: 'b', name: '2027-2028', status: 'ACTIVE' }], '2026-2027').every((s) => s.status === 'ACTIVE'));
check('empty / invalid input gives an empty list', uniqueSessions(null).length === 0 && uniqueSessions([{ id: 'z', name: '  ' }]).length === 0);

const classes = [
  { id: 'c1', name: 'Play', academicSession: '2026-2027' },
  { id: 'c2', name: 'Play', academicSession: '2025-2026' },
  { id: 'c3', name: 'Nursery' },
  { id: 'c4', name: 'LKG', academicSession: '2026-27' },
];
const ids = (l: any[]) => l.map((c) => c.id).join();
check('active session: its classes + classes without a session; the old session\'s class is hidden', ids(classesForSession(classes, '2026-2027', true, sameSession)) === 'c1,c3,c4');
check('another session shows only its own classes', ids(classesForSession(classes, '2025-2026', false, sameSession)) === 'c2');
check('a session with no classes shows none', classesForSession(classes, '2027-2028', false, sameSession).length === 0);
check('old data saved under another name: the active session still shows the list (never blank)', ids(classesForSession([{ id: 'z', name: 'X', academicSession: '2024-2025' }], '2026-2027', true, sameSession)) === 'z');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
