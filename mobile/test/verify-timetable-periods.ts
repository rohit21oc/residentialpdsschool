/**
 * Mobile timetable: no duplicate periods, and period names/order come from the ERP period config.
 *   npx tsx test/verify-timetable-periods.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { apiService } from '../src/services/apiService';
import { timetableForChild } from '../src/utils/parentRules';
import { buildTimetableView } from '../src/utils/teacherHomeModel';
import {
  buildDaySchedule,
  countAssigned,
  dedupeTimetableSlots,
  groupSlotsByClassSection,
  periodsFromSlots,
} from '../src/utils/timetableRules';

let failed = 0;
const check = (name: string, ok: boolean, got: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${JSON.stringify(got)}`}`);
};
const src = (rel: string) => fs.readFileSync(path.join(__dirname, '..', 'src', rel), 'utf8');

// The ERP period list (Web ERP > Timetable): Assembly, Period 1..7, Recess in the middle.
const PERIODS = [
  { periodNumber: 1, name: 'Assembly', startTime: '09:10 AM', endTime: '09:40 AM' },
  { periodNumber: 2, name: 'Period 1', startTime: '09:45 AM', endTime: '10:30 AM' },
  { periodNumber: 3, name: 'Period 2', startTime: '10:30 AM', endTime: '11:10 AM' },
  { periodNumber: 4, name: 'Period 3', startTime: '11:10 AM', endTime: '11:50 AM' },
  { periodNumber: 5, name: 'Period 4', startTime: '11:50 AM', endTime: '12:30 PM' },
  { periodNumber: 6, name: 'Period 5', startTime: '12:30 PM', endTime: '12:50 PM', isBreak: true, breakType: 'RECESS' },
  { periodNumber: 7, name: 'Period 6', startTime: '12:55 PM', endTime: '01:40 PM' },
  { periodNumber: 8, name: 'Period 7', startTime: '01:40 PM', endTime: '02:25 PM' },
];

let n = 0;
const slot = (classId: string, section: string, periodNumber: number, over: Record<string, unknown> = {}) => ({
  id: `s${++n}`,
  classId,
  className: `Class ${classId.slice(1)}`,
  section,
  dayOfWeek: 'Friday',
  periodNumber,
  subjectName: 'Maths',
  academicSession: '2026-2027',
  ...over,
});

(async () => {
  console.log('--- the reported screen: Class 2, Friday, All sections ---');
  const friday = [
    slot('c2', 'A', 2, { subjectName: 'Hindi' }),
    slot('c2', 'B', 2, { subjectName: 'Mathematics' }),
    slot('c2', 'A', 4, { subjectName: 'Science' }),
    slot('c2', 'B', 4, { subjectName: 'Hindi' }),
    slot('c2', 'A', 5, { subjectName: 'English' }),
    slot('c2', 'B', 5, { subjectName: 'Science' }),
    slot('c2', 'A', 7, { subjectName: 'Computer' }),
    slot('c2', 'B', 7, { subjectName: 'Social Science' }),
  ];
  const groups = groupSlotsByClassSection(friday as any);
  check('All sections: one list per section, not interleaved', groups.length === 2 && groups[0].title === 'Class 2 - Section A' && groups[1].title === 'Class 2 - Section B', groups.map((g) => g.title));
  for (const g of groups) {
    const rows = buildDaySchedule(PERIODS, g.slots as any);
    const labels = rows.filter((r) => r.kind === 'period').map((r) => r.label);
    check(`${g.title}: each period once, ERP names`, labels.join() === 'Period 1,Period 3,Period 4,Period 6', labels);
    check(`${g.title}: stored numbers 2/4/5/7 never appear as labels`, rows.every((r) => !/^[0-9]+$/.test(r.label)));
    check(`${g.title}: Recess is a break row between Period 4 and Period 6`, rows.map((r) => r.kind).join() === 'free,period,free,period,period,break,period,free', rows.map((r) => r.kind));
    check(`${g.title}: assigned count`, countAssigned(rows) === 4, countAssigned(rows));
  }

  console.log('--- duplicates ---');
  const dup = [...friday, slot('c2', 'A', 5, { id: 'dupA5', subjectName: 'English (dup)' }), slot('c2', 'A', 7, { id: 'dupA7' }), slot('c2', 'B', 5, { id: 'dupB5' })];
  check('dedupe removes the extra rows', dedupeTimetableSlots(dup as any).slots.length === friday.length);
  const child = { id: 'st1', classId: 'c2', className: 'Class 2', section: 'A' } as any;
  const week = timetableForChild(dup as any, child, '2026-2027');
  const fri = week.days.find((d) => d.day === 'Friday')!.slots;
  check('student/parent view: a cell is never listed twice', new Set(fri.map((s: any) => s.periodNumber)).size === fri.length && fri.length === 4, fri.length);
  const oldSession = [...friday, slot('c2', 'A', 2, { id: 'old', academicSession: '2025-2026', subjectName: 'Old year' })];
  const w2 = timetableForChild(oldSession as any, child, '2026-2027');
  check('previous session rows are not mixed in', w2.days.find((d) => d.day === 'Friday')!.slots.length === 4);

  console.log('--- API layer ---');
  const realRequest = (apiService as any).request.bind(apiService);
  (apiService as any).request = async (endpoint: string) => {
    if (endpoint.startsWith('/api/timetables/periods')) return { ok: true, status: 200, data: PERIODS };
    if (endpoint.startsWith('/api/timetables')) return { ok: true, status: 200, data: dup };
    if (endpoint.startsWith('/api/teacher/timetable')) return { ok: true, status: 200, data: { weeklySlots: dup, periods: PERIODS } };
    return realRequest(endpoint);
  };
  const t = await apiService.getTimetables({ academicSession: '2026-2027' });
  check('getTimetables returns one row per cell', t.ok && t.data.length === friday.length, t.data.length);
  const p = await apiService.getTimetablePeriods();
  check('getTimetablePeriods keeps the ERP order and names', p.ok && p.data.map((x) => x.name).join() === 'Assembly,Period 1,Period 2,Period 3,Period 4,Period 5,Period 6,Period 7', p.data);
  const tt = await apiService.getTeacherTimetable();
  check('teacher timetable is de-duplicated and carries the periods', tt.ok && tt.data.length === friday.length && tt.periods.length === 8, tt.data.length);
  (apiService as any).request = realRequest;

  console.log('--- fallback when the period list is not available ---');
  const fb = periodsFromSlots(friday as any);
  check('fallback rows have no invented "Period N" names', fb.every((x) => !x.name));
  check('fallback keeps clock order', fb.map((x) => x.periodNumber).join() === '2,4,5,7');
  const homeNoName = buildTimetableView([{ id: 'h', periodNumber: 5, status: 'ACTIVE', subjectName: 'Science', className: 'II' } as any]).headline?.meta;
  const homeNamed = buildTimetableView([{ id: 'h', periodNumber: 5, periodName: 'Period 4', status: 'ACTIVE', subjectName: 'Science', className: 'II' } as any]).headline?.meta;
  check('teacher home never shows the stored number', homeNoName === '' && homeNamed === 'Period 4', [homeNoName, homeNamed]);

  console.log('--- screens do not print the stored period number ---');
  const screens: Record<string, string> = {
    'screens/TimetableScreen.tsx': src('screens/TimetableScreen.tsx'),
    'student/screens/MyTimetable.tsx': src('student/screens/MyTimetable.tsx'),
    'parent/screens/ParentTimetableScreen.tsx': src('parent/screens/ParentTimetableScreen.tsx'),
    'screens/DashboardScreen.tsx': src('screens/DashboardScreen.tsx'),
  };
  for (const [name, code] of Object.entries(screens)) {
    check(`${name}: no raw period number in the UI`, !/(?<!\$)\{\s*(slot|s)\.(periodNumber|period)\b/.test(code) && !/P\{\s*(slot|s)\.periodNumber/.test(code) && !/periodNumber \|\| 1/.test(code));
  }
  check('TimetableScreen loads the ERP period list', /getTimetablePeriods/.test(screens['screens/TimetableScreen.tsx']));
  check('TimetableScreen asks for the current session', /academicSession:\s*SCHOOL_INFO\.currentSession/.test(screens['screens/TimetableScreen.tsx']));
  check('TimetableScreen groups sections', /groupSlotsByClassSection/.test(screens['screens/TimetableScreen.tsx']));
  check('Parent + student screens load the ERP period list', /getTimetablePeriods/.test(screens['student/screens/MyTimetable.tsx']) && /getTimetablePeriods/.test(screens['parent/screens/ParentTimetableScreen.tsx']));
  check('Room label does not repeat "Room"', /roomLabel\(slot\.roomNumber\)/.test(src('components/timetable/DayScheduleRows.tsx')));

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log('\nAll mobile timetable checks passed.');
  process.exit(0);
})();
