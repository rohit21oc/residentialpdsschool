/**
 * Fetches every page of a paginated list. Page 1 is requested first (it says how many pages exist); the remaining
 * pages are then requested at the same time instead of one after the other, and joined in page order, so the result
 * is the same list the sequential loop produced, only sooner.
 * Any failed page fails the whole load and returns what was collected before it (page order), like the old loop.
 */
export interface PageResult<T> {
  ok: boolean;
  status: number;
  data: T[];
  totalPages: number;
  error?: string;
}

export async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<PageResult<T>>,
  maxPages = 30
): Promise<{ ok: boolean; status: number; data: T[]; error?: string }> {
  const first = await fetchPage(1);
  if (!first.ok) return { ok: false, status: first.status, data: [], error: first.error };
  const out: T[] = [...first.data];
  const last = Math.min(Math.max(first.totalPages || 1, 1), maxPages);
  if (last <= 1) return { ok: true, status: 200, data: out };

  const rest = await Promise.all(Array.from({ length: last - 1 }, (_, i) => fetchPage(i + 2)));
  for (const r of rest) {
    if (!r.ok) return { ok: false, status: r.status, data: out, error: r.error };
    out.push(...r.data);
  }
  return { ok: true, status: 200, data: out };
}
