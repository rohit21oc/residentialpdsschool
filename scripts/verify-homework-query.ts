/**
 * Pure checks for the paginated Homework list (server/services/homeworkQuery.ts). No server, no database.
 * Proves old records (no `archived` field, legacy `description`, duplicated names) still list correctly.
 *   npx tsx scripts/verify-homework-query.ts
 */
import { dueState, isArchivedHomework, pageHomework, parseHomeworkListParams, summarizeHomework, wantsPagedHomework } from '../server/services/homeworkQuery.ts';

let pass = 0, fail = 0;
const check = (n: string, ok: boolean, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); };
const keys = (v: string) => [v.toLowerCase()];
const today = '2026-12-06';
const mk = (i: number, o: any = {}) => ({
  id: `h${i}`, classId: 'c-4', className: 'Class 4', section: 'A', subjectId: 's-1', subjectName: 'Mathematics',
  title: `Task ${i}`, description: `Do ${i}`, assignedDate: '2026-12-01', dueDate: '2026-12-08', ...o,
});

// legacy documents: no `archived`, no `instructions`
const list = [
  mk(1, { dueDate: '2026-12-06', title: 'Money' }),
  mk(2, { dueDate: '2026-12-09', classId: 'c-2', className: 'Class 2', section: 'B', subjectId: 's-2', subjectName: 'EVS', title: 'Plants around us' }),
  mk(3, { dueDate: '2026-12-01' }),
  mk(4, { archived: true, dueDate: '2026-12-20' }),
  ...Array.from({ length: 30 }, (_, i) => mk(10 + i, { assignedDate: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`, dueDate: '2026-12-15' })),
];
const P = (q: any) => parseHomeworkListParams(q, keys);

check('wantsPaged: page/pageSize/limit only', wantsPagedHomework({ page: '1' }) && wantsPagedHomework({ limit: '5' }) && !wantsPagedHomework({ classId: 'c-1' }) && !wantsPagedHomework({}));
check('dueState', dueState('2026-12-06', today) === 'DUE_TODAY' && dueState('2026-12-07', today) === 'ACTIVE' && dueState('2026-12-05', today) === 'OVERDUE' && dueState('', today) === 'NONE');

const sum = summarizeHomework(list, today);
// h3 is past due and h4 is archived by hand: both are in the archive. The 30 bulk rows + h1 + h2 are active.
check('summary: active / due today / archived (past due counts as archived)', sum.dueToday === 1 && sum.archived === 2 && sum.active === list.length - 2 && !('overdue' in sum), JSON.stringify(sum));
check('summary: total, pending and completed add up', sum.total === list.length && sum.pending === sum.active - sum.dueToday && sum.completed === 1 && sum.active + sum.archived === sum.total, JSON.stringify(sum));
check('isArchivedHomework: by hand OR due date passed', isArchivedHomework(list[2], today) && isArchivedHomework(list[3], today) && !isArchivedHomework(list[0], today));

const cur = pageHomework(list, P({ page: 1, pageSize: 10 }), today, (h) => h);
check('Current hides past-due and hand-archived', cur.total === list.length - 2 && !cur.items.some((h: any) => h.archived || h.id === 'h3'), `total ${cur.total}`);
check('pagination slices pageSize', cur.items.length === 10 && cur.totalPages === Math.ceil(cur.total / 10) && cur.hasMore);
const all = new Set<string>();
for (let p = 1; p <= cur.totalPages; p++) pageHomework(list, P({ page: p, pageSize: 10 }), today, (h) => h).items.forEach((h: any) => all.add(h.id));
check('pages are disjoint and cover every row', all.size === cur.total);
check('page beyond the end is clamped', pageHomework(list, P({ page: 999, pageSize: 10 }), today, (h) => h).page === cur.totalPages);
check('pageSize capped at 50, floor 1', P({ pageSize: 9999 }).pageSize === 50 && P({ pageSize: 0 }).pageSize === 10 && P({ pageSize: -3 }).pageSize === 1);
check('When=ALL includes everything', pageHomework(list, P({ when: 'ALL', pageSize: 50 }), today, (h) => h).total === list.length);
check('When=ARCHIVED = past-due + hand-archived', pageHomework(list, P({ when: 'ARCHIVED' }), today, (h) => h).items.map((h: any) => h.id).sort().join() === 'h3,h4');
check('status COMPLETED = due time reached (automatic); archived by hand is not completed', pageHomework(list, P({ status: 'COMPLETED' }), today, (h) => h).items.map((h: any) => h.id).join() === 'h3');
check('status PENDING = open and due after today', pageHomework(list, P({ status: 'PENDING', pageSize: 50 }), today, (h) => h).total === list.length - 3 && !pageHomework(list, P({ status: 'PENDING', pageSize: 50 }), today, (h) => h).items.some((h: any) => h.id === 'h1'));
check('Due today turns Completed from 5:00 PM India time', pageHomework(list, P({ status: 'COMPLETED' }), Date.parse('2026-12-06T17:00:00+05:30'), (h) => h).items.some((h: any) => h.id === 'h1') && pageHomework(list, P({ status: 'DUE_TODAY' }), Date.parse('2026-12-06T16:59:00+05:30'), (h) => h).total === 1);
check('status DUE_TODAY', pageHomework(list, P({ status: 'DUE_TODAY' }), today, (h) => h).items.map((h: any) => h.id).join() === 'h1');
check('unknown status (old OVERDUE) is ignored, not an error', P({ status: 'OVERDUE' }).status === '');
check('status ACTIVE excludes archived', pageHomework(list, P({ status: 'ACTIVE', when: 'ALL', pageSize: 50 }), today, (h) => h).items.every((h: any) => h.id !== 'h3' && h.id !== 'h4'));
check('a homework moves to the archive the day after its due date', !isArchivedHomework(list[0], today) && isArchivedHomework(list[0], '2026-12-07'));
check('class + section + subject filters', pageHomework(list, P({ classId: 'c-2', section: 'b', subjectId: 'evs' }), today, (h) => h).items.map((h: any) => h.id).join() === 'h2');
check('search matches title, subject, legacy description', pageHomework(list, P({ search: 'plants' }), today, (h) => h).total === 1 && pageHomework(list, P({ search: 'do 1', when: 'ALL' }), today, (h) => h).total >= 1 && pageHomework(list, P({ search: 'evs' }), today, (h) => h).total === 1);
const sorted = pageHomework(list, P({ when: 'ALL', pageSize: 50 }), today, (h) => h).items;
check('sorted newest assigned first, stable', sorted.every((h: any, i: number) => i === 0 || String(sorted[i - 1].assignedDate) >= String(h.assignedDate)));
check('input list is not mutated', list[0].id === 'h1' && list.length === 34);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
