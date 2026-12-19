/**
 * Read-only helpers for the paginated Homework list (web table + mobile cards).
 *
 * Nothing here writes or reshapes stored homework: it only filters, sorts and slices a list that the
 * caller has ALREADY scoped to what the signed-in user may see (RBAC stays in server.ts).
 * Old records (no `archived` field, duplicated className / subjectName, etc.) work unchanged.
 */

import {
  homeworkDueState,
  homeworkInDateRange,
  isHomeworkArchived,
  isHomeworkExpired,
  isIsoDateString,
  validateHomeworkDateRange,
  type DueState,
  type HomeworkClock,
  type HomeworkDateField,
} from '../../src/utils/homeworkLifecycle.ts';

export type { DueState, HomeworkClock, HomeworkDateField };

/** "CURRENT" is the Active tab: homework that has not expired (before 5:00 PM on its due date) and is not archived. */
export type HomeworkWhen = 'CURRENT' | 'ALL' | 'ARCHIVED';
/**
 * ACTIVE    = open (due today or later).
 * PENDING   = open and due after today (the work is still to come).
 * DUE_TODAY = open and due today (until 5:00 PM India time).
 * COMPLETED = the due time has been reached (automatic); it sits in the archive.
 */
export type HomeworkStatusFilter = '' | 'ACTIVE' | 'PENDING' | 'DUE_TODAY' | 'COMPLETED';

export interface HomeworkListParams {
  page: number;
  pageSize: number;
  when: HomeworkWhen;
  status: HomeworkStatusFilter;
  classKeys: string[]; // lower-cased class id / name aliases; empty = any
  section: string; // upper-case; '' = any
  subject: string; // lower-case subject id or name; '' = any
  search: string; // lower-case
  /** Date-wise filter: which date to compare, and the inclusive range ('' = open). */
  dateField: HomeworkDateField;
  from: string;
  to: string;
}

export const MAX_PAGE_SIZE = 50;
export const DEFAULT_PAGE_SIZE = 10;

/** True when the request asks for the paginated envelope (otherwise the legacy array is returned). */
export function wantsPagedHomework(q: Record<string, any>): boolean {
  return q.page !== undefined || q.pageSize !== undefined || q.limit !== undefined || q.paged === '1';
}

const one = (v: any): string => String(Array.isArray(v) ? v[0] : v ?? '').trim();

export function parseHomeworkListParams(q: Record<string, any>, classKeysFor: (v: string) => string[]): HomeworkListParams {
  const page = Math.max(1, Math.floor(Number(one(q.page))) || 1);
  const rawSize = Math.floor(Number(one(q.pageSize || q.limit))) || DEFAULT_PAGE_SIZE;
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, rawSize));
  const w = one(q.when).toUpperCase();
  const when: HomeworkWhen = w === 'ALL' || w === 'ARCHIVED' ? (w as HomeworkWhen) : 'CURRENT';
  const s = one(q.status).toUpperCase();
  const status: HomeworkStatusFilter = ['ACTIVE', 'PENDING', 'DUE_TODAY', 'COMPLETED'].includes(s) ? (s as HomeworkStatusFilter) : '';
  const classId = one(q.classId);
  const from = one(q.from);
  const to = one(q.to);
  const dateOk = validateHomeworkDateRange(from, to) === null;
  return {
    page,
    pageSize,
    when,
    status,
    classKeys: classId ? classKeysFor(classId) : [],
    section: one(q.section).toUpperCase(),
    subject: one(q.subjectId).toLowerCase(),
    search: one(q.search || q.q).toLowerCase().slice(0, 100),
    dateField: one(q.dateField).toUpperCase() === 'DUE' ? 'DUE' : 'ASSIGNED',
    from: dateOk && isIsoDateString(from) ? from : '',
    to: dateOk && isIsoDateString(to) ? to : '',
  };
}

/** Error message when the request carries a bad date filter (the API answers 400), otherwise null. */
export function homeworkDateFilterError(q: Record<string, any>): string | null {
  return validateHomeworkDateRange(one(q.from), one(q.to));
}

/** Due-date state in the school calendar (Asia/Kolkata). A date string means "that day, before 5:00 PM". */
export const dueState = (dueDate: any, clock: HomeworkClock): DueState => homeworkDueState(dueDate, clock);

/**
 * Archived = archived by hand OR past its due time (5:00 PM India time on the due date). Nothing is written to
 * the database for that, it is worked out when listing; the scheduled sweep later stores the flag.
 */
export const isArchivedHomework = (h: any, clock: HomeworkClock): boolean => isHomeworkArchived(h, clock);

export interface HomeworkSummary {
  /** Everything the caller can see (open + archive). */
  total: number;
  /** Open homework (due today or later). */
  active: number;
  /** Open homework due after today. */
  pending: number;
  dueToday: number;
  /** Homework whose due time has been reached (automatically completed). */
  completed: number;
  /** Everything in the archive: completed homework plus homework archived by hand. */
  archived: number;
}

/** One pass over the scoped list: counts for the summary cards (not affected by filters or search). */
export function summarizeHomework(scoped: any[], today: HomeworkClock): HomeworkSummary {
  const out: HomeworkSummary = { total: 0, active: 0, pending: 0, dueToday: 0, completed: 0, archived: 0 };
  for (const h of scoped) {
    out.total++;
    if (isArchivedHomework(h, today)) {
      out.archived++;
      if (isHomeworkExpired(h, today)) out.completed++;
      continue;
    }
    out.active++;
    if (dueState(h.dueDate, today) === 'DUE_TODAY') out.dueToday++;
    else out.pending++;
  }
  return out;
}

function matches(h: any, p: HomeworkListParams, today: HomeworkClock): boolean {
  const arch = isArchivedHomework(h, today);
  // CURRENT = not archived; ARCHIVED = archived or past due; ALL = everything.
  const wantArchived = p.when === 'ARCHIVED' || p.status === 'COMPLETED';
  if (wantArchived) {
    if (!arch) return false;
  } else if (p.when === 'CURRENT' && arch) {
    return false;
  }
  const s = dueState(h.dueDate, today);
  if (p.status === 'COMPLETED' && !isHomeworkExpired(h, today)) return false; // archived by hand is not "completed"
  if ((p.status === 'ACTIVE' || p.status === 'PENDING') && arch) return false;
  if (p.status === 'PENDING' && s !== 'ACTIVE') return false;
  if (p.status === 'DUE_TODAY' && (arch || s !== 'DUE_TODAY')) return false;
  if (p.classKeys.length) {
    const a = String(h.classId || '').toLowerCase();
    const b = String(h.className || '').toLowerCase();
    if (!p.classKeys.includes(a) && !p.classKeys.includes(b)) return false;
  }
  if (p.section && String(h.section || '').toUpperCase() !== p.section) return false;
  if (p.subject && String(h.subjectId || '').toLowerCase() !== p.subject && String(h.subjectName || '').toLowerCase() !== p.subject) return false;
  if (!homeworkInDateRange(h, p.dateField, p.from, p.to)) return false;
  if (p.search) {
    const hay = `${h.title || ''} ${h.subjectName || ''} ${h.className || ''} ${h.instructions ?? h.description ?? ''}`.toLowerCase();
    if (!hay.includes(p.search)) return false;
  }
  return true;
}

/** Newest assigned first; ties broken by due date then id so paging is stable. */
function byAssignedDesc(a: any, b: any): number {
  return (
    String(b.assignedDate || '').localeCompare(String(a.assignedDate || '')) ||
    String(b.dueDate || '').localeCompare(String(a.dueDate || '')) ||
    String(a.id || '').localeCompare(String(b.id || ''))
  );
}

export interface HomeworkPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export function pageHomework<T = any>(scoped: any[], p: HomeworkListParams, today: HomeworkClock, project: (h: any) => T): HomeworkPage<T> {
  const filtered = scoped.filter((h) => matches(h, p, today)).sort(byAssignedDesc);
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / p.pageSize));
  const page = Math.min(p.page, totalPages);
  const start = (page - 1) * p.pageSize;
  const items = filtered.slice(start, start + p.pageSize).map(project);
  return { items, page, pageSize: p.pageSize, total, totalPages, hasMore: page < totalPages };
}
