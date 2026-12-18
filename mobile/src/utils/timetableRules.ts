/**
 * Timetable rules for the mobile app. Identical copy of src/utils/timetableRules.ts (used by the server and the website);
 * Metro cannot import from outside mobile/, so the file is duplicated
 * (scripts/verify-timetable-periods.ts checks that both give the same answers).
 * No browser or node imports, so every runtime can load it.
 *
 * Rules
 *  - One slot per class + section + day + period (+ session). A second row for the same cell is a duplicate.
 *  - The period list configured in the ERP (Timetable > period settings) is the only source of period names,
 *    order, timings and breaks. The stored `periodNumber` is just the id of a configured period, never a label.
 */

export interface SlotLike {
  id?: string;
  classId?: string;
  className?: string;
  section?: string;
  dayOfWeek?: string;
  day?: string;
  periodNumber?: number;
  period?: number;
  startTime?: string;
  endTime?: string;
  academicSession?: string;
  updatedAt?: string | number | Date;
  createdAt?: string | number | Date;
}

export interface PeriodLike {
  periodNumber: number;
  name?: string;
  label?: string;
  startTime?: string;
  endTime?: string;
  isBreak?: boolean;
  breakType?: string;
  breakLabel?: string;
}

const DAY_NAMES: Record<string, string> = {
  mon: 'Monday', monday: 'Monday',
  tue: 'Tuesday', tues: 'Tuesday', tuesday: 'Tuesday',
  wed: 'Wednesday', wednesday: 'Wednesday',
  thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', thursday: 'Thursday',
  fri: 'Friday', friday: 'Friday',
  sat: 'Saturday', saturday: 'Saturday',
  sun: 'Sunday', sunday: 'Sunday',
};

export function normalizeDay(day?: string | null): string {
  const raw = String(day ?? '').trim();
  if (!raw) return '';
  const hit = DAY_NAMES[raw.toLowerCase()];
  return hit || raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

/** Start year of a session ("2026-2027", "2026-27" and "Session-2026-2027" are all "2026"). */
export function sessionKey(name?: string | null): string {
  const raw = String(name ?? '').trim().replace(/^session-/i, '');
  const m = raw.match(/(\d{4})/);
  return m ? m[1] : raw.toLowerCase().replace(/\s+/g, '');
}

/** A record without a session belongs to every session (same rule as the rest of the ERP). */
export function inSession(slot: { academicSession?: string | null }, session?: string | null): boolean {
  if (!session || !slot.academicSession) return true;
  return sessionKey(slot.academicSession) === sessionKey(session);
}

export const slotDay = (s: SlotLike): string => normalizeDay(s.dayOfWeek || s.day);
export const slotPeriod = (s: SlotLike): number => Number(s.periodNumber ?? s.period);
export const slotSection = (s: SlotLike): string => String(s.section ?? '').trim().toUpperCase();

/** Identity of one timetable cell. The session is part of it unless the caller already filtered to one session. */
export function cellKey(s: SlotLike, withSession: boolean): string {
  return [
    String(s.classId || s.className || '').trim().toLowerCase(),
    slotSection(s),
    slotDay(s).toLowerCase(),
    slotPeriod(s),
    withSession ? sessionKey(s.academicSession) : '',
  ].join('|');
}

const stamp = (s: SlotLike): number => {
  const t = Date.parse(String(s.updatedAt ?? s.createdAt ?? ''));
  return Number.isFinite(t) ? t : 0;
};

/** true when `b` should replace `a` for the same cell: newer, else the one with an explicit session, else the later row. */
function replaces(a: SlotLike, b: SlotLike): boolean {
  const ta = stamp(a);
  const tb = stamp(b);
  if (ta !== tb) return tb > ta;
  if (!!a.academicSession !== !!b.academicSession) return !!b.academicSession;
  return true;
}

export interface DedupeResult<T> {
  /** One slot per cell, in the original order. */
  slots: T[];
  /** The rows that were dropped as duplicates. */
  removed: T[];
}

/**
 * Keeps one slot per class + section + day + period.
 * With `session`, slots of other sessions are dropped first (slots with no session stay) and the session is
 * ignored in the key; without it, the session is part of the key so different sessions never collapse.
 */
export function dedupeTimetableSlots<T extends SlotLike>(list: T[] | null | undefined, opts: { session?: string | null } = {}): DedupeResult<T> {
  const withSession = !opts.session;
  const winners = new Map<string, { slot: T; index: number }>();
  const removed: T[] = [];
  (list || []).forEach((slot, index) => {
    if (!slot || typeof slot !== 'object') return;
    if (opts.session && !inSession(slot, opts.session)) return;
    // A row whose period cannot be read has no cell to collide on; leave it alone.
    const key = Number.isFinite(slotPeriod(slot)) ? cellKey(slot, withSession) : `unreadable|${index}`;
    const cur = winners.get(key);
    if (!cur) {
      winners.set(key, { slot, index });
    } else if (replaces(cur.slot, slot)) {
      removed.push(cur.slot);
      winners.set(key, { slot, index: cur.index });
    } else {
      removed.push(slot);
    }
  });
  const slots = [...winners.values()].sort((a, b) => a.index - b.index).map((w) => w.slot);
  return { slots, removed };
}

/** The configured name of a period: "Assembly", "Period 3", "Lunch" ... Never invented from the stored number. */
export function periodName(p: PeriodLike | undefined | null): string {
  if (!p) return '';
  return String(p.name || p.label || '').trim();
}

export function periodTypeLabel(p: PeriodLike): string {
  return String(p.breakLabel || p.breakType || '').trim();
}

/** Position of every configured period, in the order the ERP returns them (the web timetable columns). */
export function periodOrderMap(periods: PeriodLike[] | null | undefined): Map<number, number> {
  const m = new Map<number, number>();
  (periods || []).forEach((p, i) => {
    const n = Number(p?.periodNumber);
    if (Number.isFinite(n) && !m.has(n)) m.set(n, i);
  });
  return m;
}

/** Adds `periodName` and `periodOrder` from the configured periods to each slot (other fields untouched). */
export function withPeriodNames<T extends SlotLike>(slots: T[], periods: PeriodLike[] | null | undefined): Array<T & { periodName?: string; periodOrder?: number }> {
  const byNum = new Map<number, PeriodLike>((periods || []).map((p) => [Number(p.periodNumber), p]));
  const order = periodOrderMap(periods);
  return slots.map((s) => {
    const n = slotPeriod(s);
    const p = byNum.get(n);
    const name = periodName(p);
    return { ...s, ...(name ? { periodName: name } : {}), ...(order.has(n) ? { periodOrder: order.get(n) } : {}) };
  });
}

export type ScheduleRowKind = 'period' | 'break' | 'free';

export interface ScheduleRow<T extends SlotLike = SlotLike> {
  key: string;
  kind: ScheduleRowKind;
  periodNumber: number;
  /** Configured name, e.g. "Assembly", "Period 4", "Lunch". */
  label: string;
  /** "RECESS" / "LUNCH" for breaks. */
  breakType: string;
  startTime: string;
  endTime: string;
  slots: T[];
}

/**
 * One day, in the configured order: every configured period becomes a row - a class period, a break
 * (Recess/Lunch...) or a free period - exactly like the columns of the web timetable.
 * Slots whose period is no longer configured are not shown (the web grid does not show them either).
 */
export function buildDaySchedule<T extends SlotLike>(periods: PeriodLike[] | null | undefined, daySlots: T[]): ScheduleRow<T>[] {
  return (periods || []).map((p) => {
    const n = Number(p.periodNumber);
    const mine = p.isBreak ? [] : daySlots.filter((s) => slotPeriod(s) === n);
    return {
      key: `p${n}`,
      kind: (p.isBreak ? 'break' : mine.length ? 'period' : 'free') as ScheduleRowKind,
      periodNumber: n,
      label: periodName(p),
      breakType: p.isBreak ? periodTypeLabel(p) || 'BREAK' : '',
      startTime: String(p.startTime || ''),
      endTime: String(p.endTime || ''),
      slots: mine,
    };
  });
}

/** Number of assigned class periods in a schedule (breaks and free periods are not counted). */
export const countAssigned = (rows: ScheduleRow[]): number => rows.reduce((n, r) => n + r.slots.length, 0);

// ---------------------------------------------------------------------------------------------------------------
// Mobile only: grouping for the "All classes / All sections" views.
// ---------------------------------------------------------------------------------------------------------------

export interface SectionGroup<T extends SlotLike> {
  key: string;
  classId: string;
  className: string;
  section: string;
  /** "Class 2 - Section A" */
  title: string;
  slots: T[];
}

const naturalCompare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Splits slots into one group per class + section, so two sections are never interleaved in one list. */
export function groupSlotsByClassSection<T extends SlotLike>(slots: T[]): SectionGroup<T>[] {
  const groups = new Map<string, SectionGroup<T>>();
  for (const s of slots) {
    const classId = String(s.classId || s.className || '');
    const section = slotSection(s);
    const key = `${classId}|${section}`;
    let g = groups.get(key);
    if (!g) {
      const className = String(s.className || s.classId || 'Class');
      g = { key, classId, className, section, title: section ? `${className} - Section ${section}` : className, slots: [] };
      groups.set(key, g);
    }
    g.slots.push(s);
  }
  return [...groups.values()].sort((a, b) => naturalCompare(a.className, b.className) || naturalCompare(a.section, b.section));
}

const minutesOfTime = (t?: string): number | null => {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})\s*([AP]M)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const ap = m[3]?.toUpperCase();
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return h * 60 + Number(m[2]);
};

export { minutesOfTime };

/**
 * Only for when the ERP period list could not be loaded (offline, server error): the periods are rebuilt from the
 * slots themselves and ordered by start time. They carry NO name, so the app shows the time and never a made-up
 * "Period N".
 */
export function periodsFromSlots<T extends SlotLike>(slots: T[]): PeriodLike[] {
  const seen = new Map<number, PeriodLike>();
  for (const s of slots) {
    const n = slotPeriod(s);
    if (Number.isFinite(n) && !seen.has(n)) seen.set(n, { periodNumber: n, name: '', startTime: s.startTime, endTime: s.endTime });
  }
  return [...seen.values()].sort(
    (a, b) => (minutesOfTime(a.startTime) ?? 9999) - (minutesOfTime(b.startTime) ?? 9999) || a.periodNumber - b.periodNumber
  );
}
