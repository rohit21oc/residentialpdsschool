/** Pure helpers for the background incremental attendance sync (kept out of server.ts so they can be unit-tested). */

type Rec = { id: string; studentId: string; date: string; updatedAt?: unknown };

export const toMs = (v: unknown): number => {
  const t = v instanceof Date ? v.getTime() : typeof v === 'string' || typeof v === 'number' ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : NaN;
};

/** Newest updatedAt (ms) in the list, NaN when no record has one. */
export function maxUpdatedMs(list: readonly Rec[]): number {
  let max = NaN;
  for (const a of list) { const t = toMs(a?.updatedAt); if (Number.isFinite(t) && !(t <= max)) max = t; }
  return max;
}

/**
 * Merge changed records into `list` IN PLACE: a record replaces the one with the same id, else the one for the same
 * student+date, else it is appended. Returns how many were merged.
 *
 * Cost: one cheap pass over `list` (a Set lookup per record) and Maps only for the DATES present in the delta
 * (normally 1-3 days = ~1-2k records), never 80k string keys. A record's date does not change after it is created,
 * so a same-id record always lies on one of those dates.
 */
export function mergeAttendanceDelta<T extends Rec>(list: T[], delta: readonly T[]): number {
  if (delta.length === 0) return 0;
  const dates = new Set<string>();
  for (const d of delta) dates.add(d.date);
  const byId = new Map<string, number>();
  const byStudentDate = new Map<string, number>();
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!dates.has(a.date)) continue;
    byId.set(a.id, i);
    byStudentDate.set(`${a.studentId}|${a.date}`, i);
  }
  for (const rec of delta) {
    const idx = byId.has(rec.id) ? byId.get(rec.id)! : byStudentDate.get(`${rec.studentId}|${rec.date}`) ?? -1;
    if (idx >= 0) {
      list[idx] = rec;
    } else {
      list.push(rec);
      byId.set(rec.id, list.length - 1);
      byStudentDate.set(`${rec.studentId}|${rec.date}`, list.length - 1);
    }
  }
  return delta.length;
}
