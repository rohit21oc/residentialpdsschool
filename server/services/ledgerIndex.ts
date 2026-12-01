/**
 * Small lookup helpers used by the fee engine and the audit.
 *
 * Why: both used to call `array.find()` / `array.some()` over ALL students / ALL ledgers inside a loop
 * (O(students x months x ledgers) = billions of comparisons at 850 students). One Map built per run makes the same
 * lookups O(1). The results are identical to the array scans they replace (first match wins, same key).
 */

/** Group items by `studentId`, keeping their original order. */
export function groupByStudentId<T extends { studentId?: string }>(items: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = item?.studentId as string;
    const bucket = map.get(key);
    if (bucket) bucket.push(item);
    else map.set(key, [item]);
  }
  return map;
}

/** Add one item to a bucket map created by groupByStudentId (used when the engine creates a new ledger). */
export function addToBucket<T extends { studentId?: string }>(map: Map<string, T[]>, item: T): void {
  const key = item?.studentId as string;
  const bucket = map.get(key);
  if (bucket) bucket.push(item);
  else map.set(key, [item]);
}

/** Index by `id`. The FIRST item with an id wins, exactly like `Array.prototype.find`. */
export function indexById<T extends { id?: string }>(items: readonly T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    const key = item?.id as string;
    if (!map.has(key)) map.set(key, item);
  }
  return map;
}
