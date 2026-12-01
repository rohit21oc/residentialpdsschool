/**
 * Offline check for the "teacher sees only 18 of 27 students" bug.
 * Run: npx tsx test/verify-attendance-roster.ts
 */
import { rosterForClassSection } from '../src/utils/attendanceRules';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { ok ? passed++ : failed++; console.log(`  ${ok ? 'PASS' : 'FAIL'}: ${name}`); };

// School with 150 students; LKG-B has 27 of them, spread past the first 100.
const all: any[] = [];
for (let i = 0; i < 150; i++) {
  const lkgB = i % 5 === 0 || i >= 120;
  all.push({ id: `s${i}`, classId: lkgB ? 'c-lkg' : 'c-ukg', className: lkgB ? 'LKG' : 'UKG', section: lkgB ? 'B' : 'A' });
}
const lkgB = all.filter((s) => s.classId === 'c-lkg');
const firstPage = all.slice(0, 100);

const oldWay = rosterForClassSection(firstPage, 'c-lkg', 'B');
const newWay = rosterForClassSection(all, 'c-lkg', 'B');
check('old first-100 approach loses students (reproduces bug)', oldWay.length < lkgB.length);
check('full list gives every LKG-B student', newWay.length === lkgB.length);
check('only LKG students, only section B', newWay.every((s) => s.classId === 'c-lkg' && s.section === 'B'));

// Section matching: case-insensitive, empty section counts as A
const mixed: any[] = [
  { id: 'a', classId: 'c', section: 'b' },
  { id: 'b', classId: 'c', section: 'B' },
  { id: 'c', classId: 'c', section: ' B ' },
  { id: 'd', classId: 'c' },
  { id: 'e', classId: 'x', section: 'B' },
];
check('lowercase/padded section "b" still matches B', rosterForClassSection(mixed, 'c', 'B').map((s) => s.id).join() === 'a,b,c');
check('missing section counts as A', rosterForClassSection(mixed, 'c', 'A').map((s) => s.id).join() === 'd');
check('other classes excluded', !rosterForClassSection(mixed, 'c', 'B').some((s) => s.id === 'e'));
check('match by className too', rosterForClassSection([{ id: 'z', className: 'LKG', section: 'B' } as any], 'LKG', 'B').length === 1);
check('empty/undefined input safe', rosterForClassSection(undefined as any, 'c', 'B').length === 0);

// Only ACTIVE students are on the register
const withStatus: any[] = [
  { id: 'act', classId: 'c', section: 'A', status: 'ACTIVE' },
  { id: 'nostatus', classId: 'c', section: 'A' },
  { id: 'inact', classId: 'c', section: 'A', status: 'INACTIVE' },
  { id: 'susp', classId: 'c', section: 'A', status: 'SUSPENDED' },
  { id: 'wd', classId: 'c', section: 'A', status: 'WITHDRAWN' },
  { id: 'tr', classId: 'c', section: 'A', status: 'TRANSFERRED' },
  { id: 'lower', classId: 'c', section: 'A', status: 'active' },
];
check('inactive, suspended, withdrawn and transferred are hidden',
  rosterForClassSection(withStatus, 'c', 'A').map((s) => s.id).join() === 'act,nostatus,lower');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
