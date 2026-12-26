/**
 * Memory-only cache for one parent's child-specific screen data.
 * Keys always carry the signed-in parent ID and the child ID, so one child's (or parent's) data is never shown
 * for another. Nothing is written to the phone; the server (MongoDB) stays the source of truth.
 * No React or React Native imports: unit tested by test/verify-parent-login-performance.ts.
 */
export const CHILD_DATA_FRESH_MS = 30_000;

export const childDataKey = (parentId: string | undefined, childId: string, resource: string | undefined, extra = ''): string | null =>
  parentId && childId && resource ? JSON.stringify([parentId, childId, resource, extra]) : null;

export class ChildDataCache {
  private entries = new Map<string, { data: unknown; at: number }>();
  /** Changes on every invalidation, so a load that started earlier cannot write its old answer back. */
  private version = 0;

  constructor(private readonly now: () => number = Date.now) {}

  peek<T>(key: string | null): { data: T; fresh: boolean } | null {
    const e = key ? this.entries.get(key) : undefined;
    return e ? { data: e.data as T, fresh: this.now() - e.at < CHILD_DATA_FRESH_MS } : null;
  }

  getVersion(): number {
    return this.version;
  }

  set(key: string, data: unknown, version = this.version): void {
    if (version === this.version) this.entries.set(key, { data, at: this.now() });
  }

  /** Keep the data for instant display, but refresh it the next time it is used. */
  markStale(): void {
    this.version++;
    this.entries.forEach((e) => (e.at = 0));
  }

  /** Logout, account switch or authorization failure: forget everything. */
  clear(): void {
    this.version++;
    this.entries.clear();
  }
}

export const childDataCache = new ChildDataCache();

export interface ChildLoadResult<T> {
  ok: boolean;
  status?: number;
  data?: T;
  error?: string;
  /** false for a partial answer: show it, but do not keep it. */
  cacheable?: boolean;
}

/**
 * Stale-while-revalidate: cached data is shown at once; it is re-fetched only when stale or forced.
 * A failed refresh keeps what is on screen, except after 401/403.
 */
export async function loadWithCache<T>(o: {
  cache: ChildDataCache;
  key: string | null;
  force: boolean;
  load: (opts: { fresh: boolean }) => Promise<ChildLoadResult<T>>;
  isCurrent: () => boolean;
  onLoading: () => void;
  onData: (data: T | null) => void;
  onError: (message: string, denied: boolean) => void;
}): Promise<void> {
  const cached = o.cache.peek<T>(o.key);
  if (cached) o.onData(cached.data);
  else if (!o.force) o.onLoading();
  if (cached?.fresh && !o.force) return;

  const version = o.cache.getVersion();
  try {
    // A stale entry is revalidated against the server, not against the short request cache.
    const res = await o.load({ fresh: o.force || !!cached });
    if (!o.isCurrent()) return;
    if (res.ok) {
      const data = (res.data ?? null) as T | null;
      if (o.key && res.cacheable !== false) o.cache.set(o.key, data, version);
      o.onData(data);
      return;
    }
    const denied = res.status === 401 || res.status === 403;
    if (denied) o.cache.clear();
    o.onError(res.status === 401 ? 'Your session has expired. Please sign in again.' : res.error || 'Could not load this information.', denied);
  } catch {
    if (o.isCurrent()) o.onError('Could not reach the school server. Please check your connection.', false);
  }
}
