/** Checks for src/utils/classDisplay.ts (a class saved twice is listed once). Run: npx tsx scripts/verify-class-display.ts */
import { dedupeClassesForDisplay, studentsOfClass } from '../src/utils/classDisplay.ts';

let failures = 0;
const check = (name: string, ok: boolean, info = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !info ? '' : `  (${info})`}`);
};
const ids = (r: { classes: { id: string }[] }) => r.classes.map((c) => c.id).join();
const stu = (classId: string, n: number) => Array.from({ length: n }, () => ({ classId }));

// 1. Same record twice (same id): the Class 7 in the screenshot, both rows "32 / 30".
const c6 = { id: 'c-6', name: 'Class 6' };
const c7 = { id: 'c-7', name: 'Class 7' };
const c8 = { id: 'c-8', name: 'Class 8' };
let r = dedupeClassesForDisplay([c6, c7, { ...c7 }, c8], [...stu('c-6', 11), ...stu('c-7', 32), ...stu('c-8', 18)]);
check('same id twice: listed once, order kept', ids(r) === 'c-6,c-7,c-8', ids(r));
check('same id twice: students counted once (32, not 64)', studentsOfClass([...stu('c-7', 32)], 'c-7', r.idsByClass).length === 32);

// 2. Two records with the same name and different ids.
const dupA = { id: 'c-7', name: 'Class 7' };
const dupB = { id: 'c-1700000000000', name: 'class  7 ' };
const st = [...stu('c-7', 20), ...stu('c-1700000000000', 12)];
r = dedupeClassesForDisplay([c6, dupA, dupB, c8], st);
check('same name (case/spacing ignored): listed once', ids(r) === 'c-6,c-7,c-8', ids(r));
check('same name: students of BOTH records are counted with the shown class', studentsOfClass(st, 'c-7', r.idsByClass).length === 32);
check('same name: hidden record id is remembered', (r.idsByClass.get('c-7') || []).join() === 'c-7,c-1700000000000');

// 3. The record with the most students is the one shown.
r = dedupeClassesForDisplay([dupB, dupA], st);
check('the record with more students is shown', ids(r) === 'c-7', ids(r));
r = dedupeClassesForDisplay([dupA, dupB], []);
check('tie: the first one in the list is shown', ids(r) === 'c-7', ids(r));

// 4. Different classes are never merged; nothing is mutated or lost.
const input = [c6, c7, c8];
r = dedupeClassesForDisplay(input, []);
check('different classes are all kept', ids(r) === 'c-6,c-7,c-8');
check('input list is not changed', input.length === 3 && input[1] === c7);
check('"Class 1" and "Class 10" are different', dedupeClassesForDisplay([{ id: 'a', name: 'Class 1' }, { id: 'b', name: 'Class 10' }], []).classes.length === 2);

// 5. Edge cases.
check('null / empty input', dedupeClassesForDisplay(null, null).classes.length === 0 && dedupeClassesForDisplay([], []).classes.length === 0);
check('records without a name are told apart by id', dedupeClassesForDisplay([{ id: 'x' }, { id: 'y' }], []).classes.length === 2);
check('studentsOfClass for an unknown id falls back to that id', studentsOfClass(stu('zz', 3), 'zz', new Map()).length === 3);
check('students without a class are never counted', studentsOfClass([{ classId: '' }, {}], 'c-7', r.idsByClass).length === 0);

console.log(failures === 0 ? '\nAll class display checks passed.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
