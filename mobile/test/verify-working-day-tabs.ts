/**
 * Timetable day tabs follow School Settings -> School Working Days (weekly offs get no tab),
 * and Sunday works as a normal timetable day.
 * Run: npx tsx test/verify-working-day-tabs.ts
 */
import { pickInitialDay, weekdayNameIST, workingWeekDays } from '../src/utils/workingDays';
import { timetableForChild, todayWeekDay } from '../src/utils/parentRules';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` ${extra}`}`);
};

// Monday off, Sunday working (the school in the screenshot)
const days = workingWeekDays(['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
check('Monday weekly off: no Monday tab, Sunday tab last', days.join() === 'Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday', days.join());
check('unsaved working days fall back to Monday-Saturday', workingWeekDays(undefined).join() === 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday');
check('order is Monday-first whatever the saved order', workingWeekDays(['sunday', 'friday', 'MONDAY']).join() === 'Monday,Friday,Sunday');
check('opens today when today is a working day', pickInitialDay(days, 'Thursday') === 'Thursday');
check('opens first working day when today is a weekly off', pickInitialDay(days, 'Monday') === 'Tuesday');

// IST weekday: 2026-12-20 is a Sunday; 20:00 UTC on Saturday is already Sunday in IST
check('IST weekday', weekdayNameIST(new Date('2026-12-20T05:00:00Z')) === 'Sunday');
check('IST weekday rolls over after 18:30 UTC', weekdayNameIST(new Date('2026-12-19T19:00:00Z')) === 'Sunday');
check('todayWeekDay knows Sunday', todayWeekDay(new Date('2026-12-20T05:00:00Z')) === 'Sunday' && todayWeekDay(new Date('2026-12-21T05:00:00Z')) === 'Monday');

const child = { id: 'a1', classId: 'c-2', section: 'A' };
const week = timetableForChild([{ classId: 'c-2', section: 'A', dayOfWeek: 'Sunday', periodNumber: 1, subjectName: 'Hindi' }], child);
check('Sunday slots reach the child timetable', week.slotCount === 1 && week.days.find((d) => d.day === 'Sunday')?.slots.length === 1);
check('Monday stays the first day', week.days[0].day === 'Monday');

if (failed) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log('\nAll checks passed');
