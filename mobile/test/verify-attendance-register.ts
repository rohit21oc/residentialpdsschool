/**
 * Offline check: dashboard attendance register shows only the class teacher's own section.
 * Run: npx tsx test/verify-attendance-register.ts
 */
import { attendanceRegisterSections, buildPendingTasks } from '../src/utils/teacherHomeModel';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { ok ? passed++ : failed++; console.log(`  ${ok ? 'PASS' : 'FAIL'}: ${name}`); };

const sec = (className: string, section: string, isClassTeacher: boolean, isMarked = false): any => ({
  classId: className, className, section, isClassTeacher, studentCount: 20, subjects: [],
  attendance: { isMarked, present: 0, absent: 0, late: 0, leave: 0 },
});

// Teacher teaches many sections but is class teacher of Class 3 - B only.
const all = [sec('Class 3', 'A', false), sec('Class 3', 'B', true), sec('Class 1', 'A', false), sec('Class 2', 'A', false)];
const reg = attendanceRegisterSections(all);
check('register has exactly one section', reg.length === 1);
check('register is Class 3 - B', reg[0].className === 'Class 3' && reg[0].section === 'B');
check('subject-only sections are excluded', !reg.some((s) => s.section === 'A'));

const tasks = buildPendingTasks(reg, []);
check('pending attendance tasks only for own section', tasks.length === 1 && tasks[0].id === 'attendance-Class 3-B');
check('marked own section creates no pending task', buildPendingTasks(attendanceRegisterSections([sec('Class 3', 'B', true, true)]), []).length === 0);

check('non class teacher: empty register', attendanceRegisterSections([sec('Class 1', 'A', false)]).length === 0);
check('null/undefined safe', attendanceRegisterSections(null).length === 0 && attendanceRegisterSections(undefined).length === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
