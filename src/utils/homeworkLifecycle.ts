/**
 * Homework lifecycle rules, shared by the server (list / sweep) and the web screens.
 * Pure: no database, no Express, no browser APIs, so scripts/verify-homework-lifecycle.ts can test it offline.
 *
 *  - A homework is ACTIVE until 5:00 PM (India time) on its due date. From 5:00 PM that day it is archived.
 *  - An archived homework (past its due time, or archived by hand) is kept for 30 days and then removed.
 *  - Everything is worked out from the stored dueDate / archivedAt, so old records need no migration.
 */

export const HOMEWORK_ARCHIVE_HOUR_IST = 17; // 5:00 PM
export const HOMEWORK_RETENTION_DAYS = 30;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * "Now" for the rules. A number is an epoch in ms (the real clock, used by the server).
 * A YYYY-MM-DD string means "that school day, before 5:00 PM" (kept so date-only callers and old tests still work).
 */
export type HomeworkClock = string | number;

export interface ResolvedClock {
  /** School calendar date (Asia/Kolkata), YYYY-MM-DD. */
  today: string;
  /** True from 5:00 PM India time on `today`. */
  pastCutoff: boolean;
  /** Epoch ms, or null when only a date was given. */
  nowMs: number | null;
}

export function resolveClock(clock: HomeworkClock): ResolvedClock {
  if (typeof clock === 'number' && Number.isFinite(clock)) {
    const d = new Date(clock + IST_OFFSET_MS);
    const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
    return { today: d.toISOString().slice(0, 10), pastCutoff: minutes >= HOMEWORK_ARCHIVE_HOUR_IST * 60, nowMs: clock };
  }
  return { today: String(clock || '').slice(0, 10), pastCutoff: false, nowMs: null };
}

export function isIsoDateString(v: unknown): v is string {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const ymd = (v: unknown): string => {
  const s = String(v ?? '').slice(0, 10);
  return DATE_RE.test(s) ? s : '';
};

export type DueState = 'DUE_TODAY' | 'ACTIVE' | 'OVERDUE' | 'NONE';

/** OVERDUE = past its archive time (a due date before today, or today after 5:00 PM). */
export function homeworkDueState(dueDate: unknown, clock: HomeworkClock): DueState {
  const due = ymd(dueDate);
  if (!due) return 'NONE';
  const c = resolveClock(clock);
  if (due === c.today) return c.pastCutoff ? 'OVERDUE' : 'DUE_TODAY';
  return due > c.today ? 'ACTIVE' : 'OVERDUE';
}

export const isHomeworkExpired = (h: any, clock: HomeworkClock): boolean => homeworkDueState(h?.dueDate, clock) === 'OVERDUE';

/** Archived = archived by hand OR past its due time. Nothing needs to be stored for the second case. */
export const isHomeworkArchived = (h: any, clock: HomeworkClock): boolean => h?.archived === true || isHomeworkExpired(h, clock);

/** The moment a homework expires: 5:00 PM India time on its due date (epoch ms), or null without a valid due date. */
export function homeworkExpiryMs(dueDate: unknown): number | null {
  const due = ymd(dueDate);
  if (!due) return null;
  const t = Date.parse(`${due}T${String(HOMEWORK_ARCHIVE_HOUR_IST).padStart(2, '0')}:00:00+05:30`);
  return Number.isFinite(t) ? t : null;
}

const toMs = (v: unknown): number | null => {
  if (v === undefined || v === null || v === '') return null;
  const t = v instanceof Date ? v.getTime() : new Date(v as any).getTime();
  return Number.isFinite(t) ? t : null;
};

/**
 * When the homework entered the archive (epoch ms): the time it was archived by hand, otherwise the time it
 * expired. Null when that cannot be known (so such a record is never removed automatically).
 */
export function homeworkArchivedAtMs(h: any): number | null {
  if (h?.archived === true) {
    const t = toMs(h.archivedAt);
    if (t !== null) return t;
  }
  return homeworkExpiryMs(h?.dueDate);
}

/** Epoch ms from which an archived homework is removed, or null when it is not archived. */
export function homeworkPurgeAtMs(h: any, nowMs: number): number | null {
  if (!isHomeworkArchived(h, nowMs)) return null;
  const at = homeworkArchivedAtMs(h);
  return at === null ? null : at + HOMEWORK_RETENTION_DAYS * DAY_MS;
}

export function isHomeworkPurgeable(h: any, nowMs: number): boolean {
  const at = homeworkPurgeAtMs(h, nowMs);
  return at !== null && nowMs >= at;
}

/** School-calendar date (YYYY-MM-DD, India) on which an archived homework will be removed; '' when not archived. */
export function homeworkPurgeDate(h: any, nowMs: number): string {
  const at = homeworkPurgeAtMs(h, nowMs);
  return at === null ? '' : new Date(at + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export type HomeworkRowState = 'ACTIVE' | 'DUE_TODAY' | 'ARCHIVED';

export function homeworkRowState(h: any, clock: HomeworkClock): HomeworkRowState {
  if (isHomeworkArchived(h, clock)) return 'ARCHIVED';
  return homeworkDueState(h?.dueDate, clock) === 'DUE_TODAY' ? 'DUE_TODAY' : 'ACTIVE';
}

/** A teacher owns the homework they created (by id; very old records without an id fall back to the name). */
export function isHomeworkOwnedByTeacher(h: any, teacher: { id?: string; name?: string } | null | undefined): boolean {
  if (!h || !teacher) return false;
  if (h.teacherId) return !!teacher.id && String(h.teacherId) === String(teacher.id);
  const a = String(h.teacherName || '').trim().toLowerCase();
  return !!a && a === String(teacher.name || '').trim().toLowerCase();
}

// ---------- Date-wise filters ----------

export type HomeworkDateField = 'ASSIGNED' | 'DUE';

/** Returns an error message for a bad date filter, or null. Missing values are fine. */
export function validateHomeworkDateRange(from: unknown, to: unknown): string | null {
  const f = String(from ?? '').trim();
  const t = String(to ?? '').trim();
  if (f && !isIsoDateString(f)) return 'From date is not a valid date (use YYYY-MM-DD).';
  if (t && !isIsoDateString(t)) return 'To date is not a valid date (use YYYY-MM-DD).';
  if (f && t && f > t) return 'From date cannot be after the To date.';
  return null;
}

/** True when the homework's assigned (or due) date is inside [from, to]; an empty bound is open. */
export function homeworkInDateRange(h: any, field: HomeworkDateField, from: string, to: string): boolean {
  if (!from && !to) return true;
  const d = ymd(field === 'DUE' ? h?.dueDate : h?.assignedDate);
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

// ---------- Sweep (what the scheduled job writes) ----------

export interface HomeworkSweepPlan {
  /** Expired but not yet flagged: to be stored as archived (archivedAt = the moment it expired). */
  archive: any[];
  /** Archived for 30 days or more: to be removed. */
  purge: any[];
}

export function planHomeworkSweep(list: any[], nowMs: number): HomeworkSweepPlan {
  const plan: HomeworkSweepPlan = { archive: [], purge: [] };
  for (const h of list) {
    if (!h || !h.id) continue;
    if (isHomeworkPurgeable(h, nowMs)) {
      plan.purge.push(h);
      continue;
    }
    if (h.archived !== true && isHomeworkExpired(h, nowMs)) {
      const expiry = homeworkExpiryMs(h.dueDate);
      plan.archive.push({
        ...h,
        archived: true,
        archivedAt: new Date(expiry ?? nowMs).toISOString(),
        archivedBy: 'auto-expiry',
      });
    }
  }
  return plan;
}
