/**
 * Read-only helpers for the paginated Homework list (web table + mobile cards).
 *
 * Nothing here writes or reshapes stored homework: it only filters, sorts and slices a list that the
 * caller has ALREADY scoped to what the signed-in user may see (RBAC stays in server.ts).
 * Old records (no `archived` field, duplicated className / subjectName, etc.) work unchanged.
 */

export type HomeworkWhen = 'CURRENT' | 'ALL' | 'ARCHIVED';
export type HomeworkStatusFilter = '' | 'ACTIVE' | 'DUE_TODAY' | 'COMPLETED';

export interface HomeworkListParams {
  page: number;
  pageSize: number;
  when: HomeworkWhen;
  status: HomeworkStatusFilter;
  classKeys: string[]; // lower-cased class id / name aliases; empty = any
  section: string; // upper-case; '' = any
  subject: string; // lower-case subject id or name; '' = any
  search: string; // lower-case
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
  const status: HomeworkStatusFilter = ['ACTIVE', 'DUE_TODAY', 'COMPLETED'].includes(s) ? (s as HomeworkStatusFilter) : '';
  const classId = one(q.classId);
  return {
    page,
    pageSize,
    when,
    status,
    classKeys: classId ? classKeysFor(classId) : [],
    section: one(q.section).toUpperCase(),
    subject: one(q.subjectId).toLowerCase(),
    search: one(q.search || q.q).toLowerCase().slice(0, 100),
  };
}

export type DueState = 'DUE_TODAY' | 'ACTIVE' | 'OVERDUE' | 'NONE';

/** Due-date state in the school calendar (YYYY-MM-DD, Asia/Kolkata). */
export function dueState(dueDate: any, today: string): DueState {
  const d = String(dueDate || '').substring(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return 'NONE';
  if (d === today) return 'DUE_TODAY';
  return d > today ? 'ACTIVE' : 'OVERDUE';
}

/**
 * Archived = archived by hand OR past its due date. A homework whose due date has passed moves to the
 * Archive automatically; nothing is written to the database for that, it is worked out when listing, so the
 * stored records stay exactly as they are and the move happens at midnight (school calendar) by itself.
 */
export const isArchivedHomework = (h: any, today: string): boolean => h?.archived === true || dueState(h?.dueDate, today) === 'OVERDUE';

export interface HomeworkSummary {
  active: number;
  dueToday: number;
  archived: number;
}

/** One pass over the scoped list: counts for the summary cards (not affected by filters or search). */
export function summarizeHomework(scoped: any[], today: string): HomeworkSummary {
  const out: HomeworkSummary = { active: 0, dueToday: 0, archived: 0 };
  for (const h of scoped) {
    if (isArchivedHomework(h, today)) {
      out.archived++;
      continue;
    }
    out.active++;
    if (dueState(h.dueDate, today) === 'DUE_TODAY') out.dueToday++;
  }
  return out;
}

function matches(h: any, p: HomeworkListParams, today: string): boolean {
  const arch = isArchivedHomework(h, today);
  // CURRENT = not archived; ARCHIVED = archived or past due; ALL = everything.
  const wantArchived = p.when === 'ARCHIVED' || p.status === 'COMPLETED';
  if (wantArchived) {
    if (!arch) return false;
  } else if (p.when === 'CURRENT' && arch) {
    return false;
  }
  const s = dueState(h.dueDate, today);
  if (p.status === 'ACTIVE' && arch) return false;
  if (p.status === 'DUE_TODAY' && s !== 'DUE_TODAY') return false;
  if (p.classKeys.length) {
    const a = String(h.classId || '').toLowerCase();
    const b = String(h.className || '').toLowerCase();
    if (!p.classKeys.includes(a) && !p.classKeys.includes(b)) return false;
  }
  if (p.section && String(h.section || '').toUpperCase() !== p.section) return false;
  if (p.subject && String(h.subjectId || '').toLowerCase() !== p.subject && String(h.subjectName || '').toLowerCase() !== p.subject) return false;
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

export function pageHomework<T = any>(scoped: any[], p: HomeworkListParams, today: string, project: (h: any) => T): HomeworkPage<T> {
  const filtered = scoped.filter((h) => matches(h, p, today)).sort(byAssignedDesc);
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / p.pageSize));
  const page = Math.min(p.page, totalPages);
  const start = (page - 1) * p.pageSize;
  const items = filtered.slice(start, start + p.pageSize).map(project);
  return { items, page, pageSize: p.pageSize, total, totalPages, hasMore: page < totalPages };
}
