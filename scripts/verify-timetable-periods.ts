/**
 * Timetable duplicate + period-order regression test.
 *   npm run verify:timetable-periods
 *
 * Covers: one slot per class + section + day + period (+ session) across several classes and sections,
 * session handling, healing of stored duplicates, the period schedule (names, order, breaks, free periods) taken
 * from the ERP period config, and that the mobile copy of the rules gives the same answers as the server/web one.
 */
import {
  buildDaySchedule,
  countAssigned,
  dedupeTimetableSlots,
  periodOrderMap,
  sessionKey,
  withPeriodNames,
  type PeriodLike,
} from '../src/utils/timetableRules';
import * as mobileRules from '../mobile/src/utils/timetableRules';
import { mongoService } from '../server/db/mongo';

let failed = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.error(`  FAIL ${name}\n       expected ${e}\n       actual   ${a}`);
  }
};

// The period list as configured in the ERP of the school (Assembly first, Recess in the middle).
const PERIODS: PeriodLike[] = [
  { periodNumber: 1, name: 'Assembly', startTime: '09:10 AM', endTime: '09:40 AM' },
  { periodNumber: 2, name: 'Period 1', startTime: '09:45 AM', endTime: '10:30 AM' },
  { periodNumber: 3, name: 'Period 2', startTime: '10:30 AM', endTime: '11:10 AM' },
  { periodNumber: 4, name: 'Period 3', startTime: '11:10 AM', endTime: '11:50 AM' },
  { periodNumber: 5, name: 'Period 4', startTime: '11:50 AM', endTime: '12:30 PM' },
  { periodNumber: 6, name: 'Period 5', startTime: '12:30 PM', endTime: '12:50 PM', isBreak: true, breakType: 'RECESS' },
  { periodNumber: 7, name: 'Period 6', startTime: '12:55 PM', endTime: '01:40 PM' },
  { periodNumber: 8, name: 'Period 7', startTime: '01:40 PM', endTime: '02:25 PM' },
];

let seq = 0;
const slot = (classId: string, section: string, day: string, periodNumber: number, over: Record<string, unknown> = {}) => ({
  id: `s${++seq}`,
  classId,
  className: `Class ${classId.replace('c', '')}`,
  section,
  dayOfWeek: day,
  periodNumber,
  subjectName: 'Maths',
  academicSession: '2026-2027',
  ...over,
});

console.log('\n== Duplicates: one slot per class + section + day + period + session ==');
{
  const rows: any[] = [];
  // 3 classes x 3 sections x Mon..Fri x periods 2,3,4,5,7,8 - every cell once
  for (const c of ['c1', 'c2', 'c3'])
    for (const sec of ['A', 'B', 'C'])
      for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])
        for (const p of [2, 3, 4, 5, 7, 8]) rows.push(slot(c, sec, d, p));
  check('clean data is untouched', dedupeTimetableSlots(rows).slots.length, rows.length);
  check('clean data has nothing removed', dedupeTimetableSlots(rows).removed.length, 0);

  // Same cell stored twice with different ids: Period 4 and 5 of class 2 / section A on Friday (the reported case)
  const dups = [
    ...rows,
    slot('c2', 'A', 'Friday', 5, { id: 'dup-p4-a' }),
    slot('c2', 'A', 'Friday', 7, { id: 'dup-p5-a' }),
    slot('c2', 'B', 'Friday', 5, { id: 'dup-p4-b' }),
  ];
  const r = dedupeTimetableSlots(dups);
  check('duplicates collapse to one per cell', r.slots.length, rows.length);
  check('exactly the extra rows are reported', r.removed.length, 3);
  const cells = new Set(r.slots.map((s: any) => [s.classId, s.section, s.dayOfWeek, s.periodNumber].join('|')));
  check('every remaining cell is unique', cells.size, r.slots.length);
  check('other sections are not collapsed into each other', r.slots.filter((s: any) => s.classId === 'c2' && s.dayOfWeek === 'Friday' && s.periodNumber === 5).length, 3);

  // Case / spelling variants of the same section and day are the same cell
  const variants = [slot('c1', 'a', 'monday', 2, { id: 'v1' }), slot('c1', ' A ', 'MON', 2, { id: 'v2' }), slot('c1', 'A', 'Monday', 2, { id: 'v3' })];
  check('section/day spelling variants are one cell', dedupeTimetableSlots(variants).slots.length, 1);

  // Newest row wins; without timestamps the later row wins
  const old = slot('c1', 'A', 'Monday', 2, { id: 'old', subjectName: 'Old', updatedAt: '2026-01-01T00:00:00Z' });
  const fresh = slot('c1', 'A', 'Monday', 2, { id: 'new', subjectName: 'New', updatedAt: '2026-06-01T00:00:00Z' });
  check('newest updatedAt wins (new listed first)', (dedupeTimetableSlots([fresh, old]).slots[0] as any).id, 'new');
  check('newest updatedAt wins (new listed last)', (dedupeTimetableSlots([old, fresh]).slots[0] as any).id, 'new');
  check('no timestamps: later row wins', (dedupeTimetableSlots([slot('c1', 'A', 'Monday', 2, { id: 'x1' }), slot('c1', 'A', 'Monday', 2, { id: 'x2' })]).slots[0] as any).id, 'x2');

  // Order of the survivors is the original order
  const ordered = dedupeTimetableSlots([slot('c1', 'A', 'Monday', 3, { id: 'o1' }), slot('c1', 'A', 'Monday', 2, { id: 'o2' }), slot('c1', 'A', 'Monday', 3, { id: 'o3' })]);
  check('survivors keep original order', ordered.slots.map((s: any) => s.id), ['o3', 'o2']);

  // Rows with an unreadable period are not deleted by accident
  const odd = dedupeTimetableSlots([{ id: 'n1', classId: 'c1', section: 'A', dayOfWeek: 'Monday' } as any, { id: 'n2', classId: 'c1', section: 'A', dayOfWeek: 'Monday' } as any]);
  check('unreadable-period rows are kept, not merged', odd.slots.length, 2);
}

console.log('\n== Sessions ==');
{
  const cur = slot('c1', 'A', 'Monday', 2, { id: 'cur' });
  const prev = slot('c1', 'A', 'Monday', 2, { id: 'prev', academicSession: '2025-2026' });
  const none = slot('c1', 'A', 'Monday', 2, { id: 'none', academicSession: undefined });
  check('2026-27 and 2026-2027 are one session', sessionKey('2026-27') === sessionKey('Session-2026-2027'), true);
  check('different sessions are different cells (no session asked)', dedupeTimetableSlots([cur, prev]).slots.length, 2);
  check('asking for a session drops other sessions', dedupeTimetableSlots([cur, prev], { session: '2026-2027' }).slots.map((s: any) => s.id), ['cur']);
  const merged = dedupeTimetableSlots([none, cur], { session: '2026-2027' });
  check('session-less + session row in the same session become one', merged.slots.length, 1);
  check('the row with an explicit session is kept', (merged.slots[0] as any).id, 'cur');
}

console.log('\n== Period schedule from the ERP config ==');
{
  const fri = [slot('c2', 'A', 'Friday', 2, { subjectName: 'Hindi' }), slot('c2', 'A', 'Friday', 4, { subjectName: 'Science' }), slot('c2', 'A', 'Friday', 8, { subjectName: 'Computer' })];
  const rows = buildDaySchedule(PERIODS, fri as any);
  check('one row per configured period, in config order', rows.map((r) => r.label), ['Assembly', 'Period 1', 'Period 2', 'Period 3', 'Period 4', 'Period 5', 'Period 6', 'Period 7']);
  check('stored number 2 is labelled "Period 1" (never "2")', rows[1].label, 'Period 1');
  check('stored number 8 is labelled "Period 7"', rows[7].slots.length === 1 && rows[7].label, 'Period 7');
  check('recess is a break row with its type', [rows[5].kind, rows[5].breakType], ['break', 'RECESS']);
  check('Assembly with no class is a free row', rows[0].kind, 'free');
  check('assigned count ignores breaks and free rows', countAssigned(rows), 3);
  check('timings come from the config', [rows[1].startTime, rows[1].endTime], ['09:45 AM', '10:30 AM']);

  const brk = buildDaySchedule(PERIODS, [slot('c2', 'A', 'Friday', 6)] as any);
  check('a slot stored in a break period is not shown (same as the web grid)', countAssigned(brk), 0);

  const named = withPeriodNames([slot('c1', 'A', 'Monday', 5)] as any, PERIODS) as any[];
  check('withPeriodNames adds name and order', [named[0].periodName, named[0].periodOrder], ['Period 4', 4]);
  check('periodOrderMap follows the config array', [...periodOrderMap(PERIODS).entries()].slice(0, 3), [[1, 0], [2, 1], [3, 2]]);

  // The configured order wins even when the numbers are not ascending
  const shuffled: PeriodLike[] = [PERIODS[1], PERIODS[0], PERIODS[2]];
  check('config order is kept, not re-sorted by number', buildDaySchedule(shuffled, []).map((r) => r.label), ['Period 1', 'Assembly', 'Period 2']);
}

console.log('\n== Mobile copy gives the same answers ==');
{
  const rows: any[] = [slot('c1', 'A', 'Monday', 2), slot('c1', 'A', 'Monday', 2, { id: 'dup' }), slot('c1', 'B', 'Monday', 2), slot('c1', 'A', 'Monday', 3, { academicSession: '2025-2026' })];
  check('dedupe (no session)', mobileRules.dedupeTimetableSlots(rows).slots.map((s: any) => s.id), dedupeTimetableSlots(rows).slots.map((s: any) => s.id));
  check('dedupe (session)', mobileRules.dedupeTimetableSlots(rows, { session: '2026-2027' }).slots.map((s: any) => s.id), dedupeTimetableSlots(rows, { session: '2026-2027' }).slots.map((s: any) => s.id));
  const web = buildDaySchedule(PERIODS, rows.slice(0, 1) as any);
  const mob = mobileRules.buildDaySchedule(PERIODS, rows.slice(0, 1) as any);
  check('day schedule', mob, web);
  check('names + order', (mobileRules.withPeriodNames(rows, PERIODS) as any[]).map((s) => [s.periodName, s.periodOrder]), (withPeriodNames(rows, PERIODS) as any[]).map((s) => [s.periodName, s.periodOrder]));
}

console.log('\n== Mobile grouping: sections are never interleaved ==');
{
  const friday = [
    slot('c2', 'A', 'Friday', 2, { className: 'Class 2' }),
    slot('c2', 'B', 'Friday', 2, { className: 'Class 2' }),
    slot('c2', 'A', 'Friday', 3, { className: 'Class 2' }),
    slot('c2', 'B', 'Friday', 3, { className: 'Class 2' }),
    slot('c10', 'A', 'Friday', 2, { className: 'Class 10' }),
  ];
  const groups = mobileRules.groupSlotsByClassSection(friday as any);
  check('one group per class + section, natural class order', groups.map((g) => g.title), ['Class 2 - Section A', 'Class 2 - Section B', 'Class 10 - Section A']);
  check('each group shows each period once', groups.map((g) => g.slots.map((s: any) => s.periodNumber)), [[2, 3], [2, 3], [2]]);
  const perGroupRows = groups.map((g) => mobileRules.buildDaySchedule(PERIODS, g.slots as any).filter((r) => r.kind === 'period').map((r) => r.label));
  check('group rows use ERP names', perGroupRows, [['Period 1', 'Period 2'], ['Period 1', 'Period 2'], ['Period 1']]);
  const fb = mobileRules.periodsFromSlots([slot('c1', 'A', 'Monday', 8, { startTime: '01:40 PM' }), slot('c1', 'A', 'Monday', 2, { startTime: '09:45 AM' })] as any);
  check('offline fallback is ordered by time and has no invented names', fb.map((p) => [p.periodNumber, p.name]), [[2, ''], [8, '']]);
}

console.log('\n== Scoped save also removes stored duplicates (fake collection) ==');
(async () => {
  const stored: any[] = [slot('c2', 'A', 'Friday', 5, { id: 'keep', updatedAt: '2026-12-01T00:00:00Z' }), slot('c2', 'A', 'Friday', 5, { id: 'dupe', updatedAt: '2026-11-01T00:00:00Z' }), slot('c2', 'B', 'Friday', 5, { id: 'b-ok' })];
  const fake = {
    deleteMany: async (f: any) => { const ids = new Set(f?.id?.$in ?? []); for (let i = stored.length - 1; i >= 0; i--) if (ids.has(stored[i].id)) stored.splice(i, 1); },
    bulkWrite: async () => {},
  };
  (mongoService as any).ensureConnected = async () => {};
  (mongoService as any).isConnected = () => true;
  (mongoService as any).db = { collection: () => fake };

  const { slots, removed } = dedupeTimetableSlots(stored);
  const keep = new Set(slots.map((s: any) => s.id));
  const healedIds = removed.map((s: any) => s.id).filter((id: string) => id && !keep.has(id));
  await mongoService.applyTimetableChanges([], healedIds);
  check('only the duplicate row is deleted', stored.map((s) => s.id).sort(), ['b-ok', 'keep']);

  if (failed) {
    console.error(`\n${failed} check(s) FAILED`);
    process.exit(1);
  }
  console.log('\nAll timetable period checks passed.');
  process.exit(0);
})();
