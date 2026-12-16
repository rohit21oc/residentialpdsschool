/**
 * Merges CONCURRENT identical GET requests to the school API into one network call.
 *
 * Several screens ask for the same list at the same moment (for example the app shell and the page that just opened
 * both load students). Without this, each one makes its own request and downloads the same body again.
 *
 * Deliberately conservative, so behaviour never changes:
 *  - only GET requests to /api/ made with a plain string URL;
 *  - only while the first request is still in flight: nothing is cached afterwards, so data is never stale;
 *  - the key is the URL plus every request header, so two different users/tokens are never mixed;
 *  - calls that bring their own AbortSignal, event streams and file/media endpoints are left alone;
 *  - every caller gets a response it can read independently (clones are made only when there are duplicates).
 */
type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const SKIPPED_API_PATHS = /\/api\/(realtime|files|mock-r2-storage)\b/;

function headerKey(h: HeadersInit | undefined): string {
  if (!h) return '';
  const pairs: [string, string][] = [];
  if (h instanceof Headers) h.forEach((v, k) => pairs.push([k.toLowerCase(), v]));
  else if (Array.isArray(h)) h.forEach(([k, v]) => pairs.push([String(k).toLowerCase(), String(v)]));
  else Object.entries(h).forEach(([k, v]) => pairs.push([k.toLowerCase(), String(v)]));
  return pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([k, v]) => `${k}:${v}`).join('\n');
}

export function dedupeConcurrentGets(nativeFetch: FetchFn): FetchFn & { inFlight: () => number } {
  interface Entry { promise: Promise<Response>; waiting: number; served: number }
  const inFlight = new Map<string, Entry>();

  const wrapped = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input !== 'string') return nativeFetch(input, init);
    const method = String(init?.method || 'GET').toUpperCase();
    if (
      method !== 'GET' ||
      !/\/api\//.test(input) ||
      SKIPPED_API_PATHS.test(input) ||
      init?.signal ||
      init?.body ||
      /text\/event-stream/i.test(headerKey(init?.headers))
    ) {
      return nativeFetch(input, init);
    }

    const key = `${input}\n${headerKey(init?.headers)}\n${init?.credentials || ''}|${init?.cache || ''}`;
    let entry = inFlight.get(key);
    if (!entry) {
      // The entry leaves the map the instant the response (or error) arrives, BEFORE any caller's callback runs,
      // so the number of waiting callers is final by then and a later request always starts a fresh call.
      const created: Entry = { waiting: 0, served: 0, promise: undefined as unknown as Promise<Response> };
      created.promise = nativeFetch(input, init).then(
        (res) => { inFlight.delete(key); return res; },
        (err) => { inFlight.delete(key); throw err; }
      );
      inFlight.set(key, created);
      entry = created;
    }
    const e = entry;
    e.waiting++;
    // A lone caller gets the original response; with duplicates, everyone but the last gets a clone and the last
    // takes the original, so nothing is buffered twice and nothing is left unread.
    return e.promise.then((res) => (++e.served === e.waiting ? res : res.clone()));
  }) as FetchFn & { inFlight: () => number };

  wrapped.inFlight = () => inFlight.size;
  return wrapped;
}

/** Installs the wrapper on window.fetch (once). Call AFTER installApiFetchTimeout so both wrap the same chain. */
export function installApiGetDedupe(): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const flagged = window as unknown as { __apiGetDedupeInstalled?: boolean };
  if (flagged.__apiGetDedupeInstalled) return;
  flagged.__apiGetDedupeInstalled = true;
  window.fetch = dedupeConcurrentGets(window.fetch.bind(window));
}
