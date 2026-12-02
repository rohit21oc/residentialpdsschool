/**
 * What the website keeps in the browser's localStorage, and when it saves.
 *
 * Why: persist() used to JSON.stringify the WHOLE cache (32 MB at 850 students) after every change, hit the ~5 MB
 * localStorage limit, and then stringified it AGAIN without the big lists, about 1.5 s after every edit. The big lists
 * (attendance, bills, marks, payments, audit logs) are always reloaded from the server at login, so they are never
 * stored; only the small data is. Saving is also batched longer and runs when the browser is idle.
 * No browser imports at load time: unit tested by scripts/verify-persist-cache.ts.
 */

/** Cache keys that are large and always reloaded from the server: never written to localStorage. */
export const HEAVY_CACHE_KEYS = ['attendance', 'staffAttendance', 'feeLedgers', 'examMarks', 'feePayments', 'auditLogs'] as const;

const HEAVY = new Set<string>(HEAVY_CACHE_KEYS);

/** Shallow copy of the cache without the heavy lists. Never touches (or stringifies) the heavy lists. */
export function buildPersistSnapshot<T extends Record<string, unknown>>(cache: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(cache)) {
    if (!HEAVY.has(key)) out[key] = cache[key];
  }
  return out as Partial<T>;
}

/** Remove the heavy lists from data read back from storage (older versions of the site saved them). */
export function dropHeavyKeys<T extends Record<string, unknown>>(stored: T): T {
  for (const key of HEAVY_CACHE_KEYS) delete (stored as Record<string, unknown>)[key];
  return stored;
}

export interface PersistSchedulerDeps {
  setTimeoutFn: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn: (handle: unknown) => void;
  /** requestIdleCallback when the browser has it; undefined means run straight from the timer. */
  requestIdle?: (fn: () => void, opts: { timeout: number }) => unknown;
  cancelIdle?: (handle: unknown) => void;
}

/**
 * Debounced saver. schedule() batches a burst of changes into ONE save `delayMs` after the first change, run in an idle
 * period (at most `idleTimeoutMs` later). flushNow() saves immediately (tab hidden / closing) and cancels anything pending.
 */
export function createPersistScheduler(
  save: () => void,
  deps: PersistSchedulerDeps,
  delayMs = 4000,
  idleTimeoutMs = 3000,
) {
  let timer: unknown = null;
  let idle: unknown = null;

  const run = () => {
    timer = null;
    idle = null;
    save();
  };

  return {
    schedule() {
      if (timer !== null || idle !== null) return; // a save is already queued and will include this change
      timer = deps.setTimeoutFn(() => {
        timer = null;
        if (deps.requestIdle) idle = deps.requestIdle(run, { timeout: idleTimeoutMs });
        else run();
      }, delayMs);
    },
    flushNow() {
      const pending = timer !== null || idle !== null;
      if (timer !== null) deps.clearTimeoutFn(timer);
      if (idle !== null && deps.cancelIdle) deps.cancelIdle(idle);
      timer = null;
      idle = null;
      if (pending) save();
    },
    get pending() { return timer !== null || idle !== null; },
  };
}
