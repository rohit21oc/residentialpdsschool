/**
 * Gives every `fetch()` GET to the school API a "server must start answering" deadline.
 *
 * The web app calls fetch() directly in ~100 places and none of them has a timeout, so when the server hangs or the
 * network drops half-way a page can sit on its loading state forever. After the deadline the request is aborted and
 * rejects with an AbortError, which callers already handle like any other network failure (error state / cached data).
 *
 * Deliberately narrow, to avoid turning slow-but-working requests into failures:
 *  - only GET requests to /api/ (never uploads, saves, logins or exports);
 *  - the timer only covers the wait for the response HEADERS and is cleared as soon as they arrive, so a big payload
 *    that is still downloading on a slow mobile connection is never cut off;
 *  - event streams and file/media downloads are skipped, and so are calls that bring their own AbortSignal.
 */
export const API_GET_HEADERS_TIMEOUT_MS = 60_000;

const SKIPPED_API_PATHS = /\/api\/(realtime|files|mock-r2-storage)\b/;

export function installApiFetchTimeout(timeoutMs: number = API_GET_HEADERS_TIMEOUT_MS): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const flagged = window as unknown as { __apiFetchTimeoutInstalled?: boolean };
  if (flagged.__apiFetchTimeoutInstalled) return;
  flagged.__apiFetchTimeoutInstalled = true;

  const nativeFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      // The app always passes a URL string; leave Request objects (which carry their own signal) untouched.
      if (typeof input !== 'string' && !(input instanceof URL)) return nativeFetch(input, init);
      const url = typeof input === 'string' ? input : input.href;
      const method = String(init?.method || 'GET').toUpperCase();

      if (method !== 'GET' || !/\/api\//.test(url) || SKIPPED_API_PATHS.test(url) || init?.signal) {
        return nativeFetch(input, init);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      return nativeFetch(input, { ...init, signal: controller.signal }).then(
        (res) => {
          clearTimeout(timer);
          return res;
        },
        (err) => {
          clearTimeout(timer);
          throw err;
        }
      );
    } catch {
      return nativeFetch(input, init);
    }
  };
}
