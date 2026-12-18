/**
 * Offline regression checks for the Homework lifecycle (src/utils/homeworkLifecycle.ts and
 * server/services/homeworkQuery.ts). No server, no database.
 *   - 5:00 PM (India time) archive on the due date
 *   - 30-day removal of archived homework (sweep plan only; nothing is deleted here)
 *   - a teacher sees / manages only the homework they created
 *   - date-wise filters and their validation
 *
 * Usage: npx tsx scripts/verify-homework-lifecycle.ts
 */
import {
  HOMEWORK_RETENTION_DAYS,
  homeworkDueState,
  homeworkExpiryMs,
  homeworkInDateRange,
  homeworkPurgeDate,
  homeworkRowState,
  isHomeworkArchived,
  isHomeworkExpired,
  isHomeworkOwnedByTeacher,
  isHomeworkPurgeable,
  planHomeworkSweep,
  resolveClock,
  validateHomeworkDateRange,
} from '../src/utils/homeworkLifecycle.ts';
import { homeworkDateFilterError, pageHomework, parseHomeworkListParams, summarizeHomework } from '../server/services/homeworkQuery.ts';

let pass = 0;
let fail = 0;
const check = (n: string, ok: boolean, d = '') => {
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`);
};

/** Epoch for a school-calendar moment: IST date + time. */
const ist = (date: string, time: string) => Date.parse(`${date}T${time}:00+05:30`);
const DAY = 24 * 3600e3;

const hw = (id: string, o: any = {}) => ({
  id, classId: 'c-4', className: 'Class 4', section: 'A', subjectId: 's-1', subjectName: 'Maths',
  title: `Task ${id}`, instructions: 'Do it', assignedDate: '2026-12-10', dueDate: '2026-12-18', teacherId: 't-1', teacherName: 'Anita', ...o,
});

// ---------------------------------------------------------------- 5:00 PM rule
const due = hw('due-today', { dueDate: '2026-12-18' });
check('before 5 PM on the due date: still Active (due today)', !isHomeworkArchived(due, ist('2026-12-18', '16:59')) && homeworkRowState(due, ist('2026-12-18', '16:59')) === 'DUE_TODAY');
check('at exactly 5:00 PM: archived', isHomeworkArchived(due, ist('2026-12-18', '17:00')) && homeworkRowState(due, ist('2026-12-18', '17:00')) === 'ARCHIVED');
check('late evening of the due date: archived', isHomeworkExpired(due, ist('2026-12-18', '23:59')));
check('morning after the due date: archived', isHomeworkExpired(due, ist('2026-12-19', '00:01')));
check('due tomorrow is Active at any time today', homeworkRowState(hw('t', { dueDate: '2026-12-19' }), ist('2026-12-18', '23:59')) === 'ACTIVE');
check('homework without a valid due date is never auto-archived', !isHomeworkExpired(hw('x', { dueDate: '' }), ist('2027-01-01', '12:00')) && homeworkDueState('nope', ist('2026-12-18', '12:00')) === 'NONE');
check('archived by hand is archived at any time', isHomeworkArchived(hw('h', { archived: true, dueDate: '2027-02-01' }), ist('2026-12-18', '09:00')));
check('IST day is used, not UTC (00:10 IST on the 19th is 18:40 UTC on the 18th)', resolveClock(ist('2026-12-19', '00:10')).today === '2026-12-19');
check('4:59 PM IST is before the cutoff even though UTC is 11:29', !resolveClock(ist('2026-12-18', '16:59')).pastCutoff && resolveClock(ist('2026-12-18', '17:00')).pastCutoff);
check('a plain date string means "before 5 PM that day" (old callers)', homeworkDueState('2026-12-18', '2026-12-18') === 'DUE_TODAY' && homeworkDueState('2026-12-18', '2026-12-19') === 'OVERDUE');
check('expiry instant is 5:00 PM IST on the due date', homeworkExpiryMs('2026-12-18') === ist('2026-12-18', '17:00'));

// Active tab / summary at 5 PM
const list = [
  hw('a', { dueDate: '2026-12-18' }),
  hw('b', { dueDate: '2026-12-20' }),
  hw('c', { dueDate: '2026-12-15' }),
  hw('d', { dueDate: '2026-12-30', archived: true, archivedAt: '2026-12-17T10:00:00.000Z' }),
];
const noParams = (q: any) => parseHomeworkListParams(q, (v) => [v.toLowerCase()]);
const before5 = ist('2026-12-18', '16:00');
const after5 = ist('2026-12-18', '17:30');
const idsOf = (p: any, now: number) => pageHomework(list, noParams(p), now, (h) => h.id).items.map((i: string) => i).sort().join();
check('Active at 4 PM: due-today + future only', idsOf({ pageSize: 50 }, before5) === 'a,b');
check('Active at 5:30 PM: due-today homework has left Active', idsOf({ pageSize: 50 }, after5) === 'b');
check('Archive at 5:30 PM: due-today + past due + hand-archived', idsOf({ when: 'ARCHIVED', pageSize: 50 }, after5) === 'a,c,d');
const s5 = summarizeHomework(list, after5);
check('summary after 5 PM counts the moved homework as archived', s5.active === 1 && s5.dueToday === 0 && s5.archived === 3, JSON.stringify(s5));
const s4 = summarizeHomework(list, before5);
check('summary before 5 PM keeps it as Due today', s4.active === 2 && s4.dueToday === 1 && s4.archived === 2, JSON.stringify(s4));

// ---------------------------------------------------------------- 30-day retention
const expired = hw('old', { dueDate: '2026-11-10' });
const expiry = ist('2026-11-10', '17:00');
check('retention is 30 days', HOMEWORK_RETENTION_DAYS === 30);
check('29 days after expiry: still kept', !isHomeworkPurgeable(expired, expiry + 29 * DAY));
check('30 days after expiry: removed', isHomeworkPurgeable(expired, expiry + 30 * DAY));
check('purge date shown to staff = expiry + 30 days (IST)', homeworkPurgeDate(expired, expiry + DAY) === '2026-12-10', homeworkPurgeDate(expired, expiry + DAY));
const manual = hw('man', { dueDate: '2027-03-01', archived: true, archivedAt: new Date(ist('2026-11-01', '10:00')).toISOString() });
check('archived by hand: 30 days counted from when it was archived', !isHomeworkPurgeable(manual, ist('2026-11-30', '10:00')) && isHomeworkPurgeable(manual, ist('2026-12-01', '10:00')));
check('archivedAt stored as a Date object also works (class-delete archive writes a Date)', isHomeworkPurgeable(hw('dt', { dueDate: '2027-03-01', archived: true, archivedAt: new Date(ist('2026-11-01', '10:00')) }), ist('2026-12-02', '10:00')));
check('active homework is never purgeable', !isHomeworkPurgeable(hw('act', { dueDate: '2027-01-30' }), ist('2027-01-29', '10:00')));
check('archived without any usable date is never removed automatically', !isHomeworkPurgeable({ id: 'z', archived: true, dueDate: '' }, ist('2030-01-01', '10:00')));

const now = ist('2026-12-18', '18:00');
const sweepList = [
  hw('keep-active', { dueDate: '2026-12-25' }),
  hw('expired-fresh', { dueDate: '2026-12-18' }), // expired 1 hour ago -> to archive
  hw('expired-old', { dueDate: '2026-11-01' }), // expired 47 days ago -> to remove
  hw('manual-fresh', { dueDate: '2027-01-30', archived: true, archivedAt: new Date(now - 5 * DAY).toISOString() }),
  hw('manual-old', { dueDate: '2027-01-30', archived: true, archivedAt: new Date(now - 31 * DAY).toISOString() }),
];
const plan = planHomeworkSweep(sweepList, now);
check('sweep removes only homework archived 30+ days', plan.purge.map((h) => h.id).sort().join() === 'expired-old,manual-old', plan.purge.map((h) => h.id).join());
check('sweep archives only newly expired homework, stamped with the expiry time', plan.archive.length === 1 && plan.archive[0].id === 'expired-fresh' && plan.archive[0].archived === true && plan.archive[0].archivedAt === new Date(ist('2026-12-18', '17:00')).toISOString() && plan.archive[0].archivedBy === 'auto-expiry');
check('sweep never touches active or recently archived homework', ![...plan.purge, ...plan.archive].some((h) => ['keep-active', 'manual-fresh'].includes(h.id)));
check('sweep does not mutate its input', sweepList[1].archived === undefined && sweepList.length === 5);
const plan2 = planHomeworkSweep(sweepList.map((h) => plan.archive.find((a) => a.id === h.id) || h).filter((h) => !plan.purge.some((p) => p.id === h.id)), now);
check('sweep is idempotent', plan2.archive.length === 0 && plan2.purge.length === 0);

// ---------------------------------------------------------------- teacher ownership
const t1 = { id: 't-1', name: 'Anita Rai' };
const t2 = { id: 't-2', name: 'Vikram Singh' };
check('teacher owns homework carrying their id', isHomeworkOwnedByTeacher(hw('o', { teacherId: 't-1' }), t1) && !isHomeworkOwnedByTeacher(hw('o', { teacherId: 't-1' }), t2));
check('another teacher of the same class does not own it', !isHomeworkOwnedByTeacher(hw('o', { teacherId: 't-1', classId: 'c-4' }), t2));
check('legacy homework without teacherId falls back to the exact name', isHomeworkOwnedByTeacher({ teacherName: ' anita rai ' }, t1) && !isHomeworkOwnedByTeacher({ teacherName: 'Anita' }, t1));
check('no teacher / no owner => not owned', !isHomeworkOwnedByTeacher(hw('o'), null) && !isHomeworkOwnedByTeacher({ teacherId: '', teacherName: '' }, t1));
const mixed = [hw('m1', { teacherId: 't-1' }), hw('m2', { teacherId: 't-2' }), hw('m3', { teacherId: 't-1' })];
check('teacher scope = filter by ownership', mixed.filter((h) => isHomeworkOwnedByTeacher(h, t1)).map((h) => h.id).join() === 'm1,m3');

// ---------------------------------------------------------------- date-wise filters
const dated = [
  hw('d1', { assignedDate: '2026-12-01', dueDate: '2026-12-05', archived: true, archivedAt: '2026-12-06T00:00:00Z' }),
  hw('d2', { assignedDate: '2026-12-10', dueDate: '2026-12-12' }),
  hw('d3', { assignedDate: '2026-12-15', dueDate: '2026-12-31' }),
];
const at = ist('2026-12-18', '12:00');
const filt = (q: any) => pageHomework(dated, noParams({ when: 'ALL', pageSize: 50, ...q }), at, (h) => h.id).items.sort().join();
check('assigned-date range (inclusive)', filt({ from: '2026-12-10', to: '2026-12-15' }) === 'd2,d3');
check('from only', filt({ from: '2026-12-11' }) === 'd3');
check('to only', filt({ to: '2026-12-01' }) === 'd1');
check('single day (from = to)', filt({ from: '2026-12-10', to: '2026-12-10' }) === 'd2');
check('due-date range', filt({ dateField: 'due', from: '2026-12-05', to: '2026-12-12' }) === 'd1,d2');
check('previous (archived) homework by date', pageHomework(dated, noParams({ when: 'ARCHIVED', from: '2026-12-01', to: '2026-12-05' }), at, (h) => h.id).items.join() === 'd1');
check('no filter = everything', filt({}) === 'd1,d2,d3');
check('inverted range is rejected', validateHomeworkDateRange('2026-12-10', '2026-12-01') !== null && homeworkDateFilterError({ from: '2026-12-10', to: '2026-12-01' }) !== null);
check('impossible date is rejected', validateHomeworkDateRange('2026-02-30', '') !== null && validateHomeworkDateRange('', 'yesterday') !== null);
check('empty / valid ranges are accepted', validateHomeworkDateRange('', '') === null && validateHomeworkDateRange('2026-12-01', '2026-12-01') === null);
check('a bad date never widens the list silently (parse drops it, API answers 400)', noParams({ from: 'junk' }).from === '' && homeworkDateFilterError({ from: 'junk' }) !== null);
check('a record without the date field is excluded when a range is set', !homeworkInDateRange({ dueDate: '' }, 'DUE', '2026-12-01', '2026-12-31') && homeworkInDateRange({ dueDate: '' }, 'DUE', '', ''));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
