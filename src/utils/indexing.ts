/**
 * Build-once lookups for big lists.
 *
 * Why: `students.map((st) => bigList.filter((x) => x.studentId === st.id))` compares every student with every record
 * (850 students x 9k bills = 7.6 million checks, again on every render). Group the list ONCE, then each student is a
 * Map lookup. The result is identical to the filter / find it replaces (original order kept, first match wins).
 * No browser imports: unit tested by scripts/verify-indexing.ts.
 */

/** Group items by key, keeping their original order inside each group. */
export function groupBy<T, K>(items: readonly T[] | null | undefined, keyOf: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  if (!items) return map;
  for (const item of items) {
    const key = keyOf(item);
    const group = map.get(key);
    if (group) group.push(item);
    else map.set(key, [item]);
  }
  return map;
}

/** Index items by key. The FIRST item with a key wins, exactly like `Array.prototype.find`. */
export function indexBy<T, K>(items: readonly T[] | null | undefined, keyOf: (item: T) => K): Map<K, T> {
  const map = new Map<K, T>();
  if (!items) return map;
  for (const item of items) {
    const key = keyOf(item);
    if (!map.has(key)) map.set(key, item);
  }
  return map;
}

/** One shared empty list so `map.get(id) ?? NONE` allocates nothing. Never mutate it. */
export const NONE: readonly never[] = Object.freeze([]) as readonly never[];

/** Key for attendance-style records that are unique per student and day. */
export const studentDayKey = (studentId: unknown, date: unknown): string => `${studentId}|${date}`;
