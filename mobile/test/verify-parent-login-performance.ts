/**
 * Regression tests for the parent sign-in and dashboard performance work.
 * Uses the real apiService / authStorage / childDataCache with a fake server: no network is touched.
 * Run from the repository root: npx tsx mobile/test/verify-parent-login-performance.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { apiService } from '../src/services/apiService';
import { authStorage } from '../src/services/authStorage';
import { ChildDataCache, childDataCache, childDataKey, loadWithCache, ChildLoadResult } from '../src/utils/childDataCache';

const jwt = (id: string) => `h.${Buffer.from(JSON.stringify({ id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.s`;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let calls: string[] = [];
let server: (path: string, method: string) => Response | Promise<Response> = () => json(200, {});
globalThis.fetch = (async (url: any, init: any) => {
  const u = new URL(String(url));
  const method = init?.method || 'GET';
  calls.push(`${method} ${u.pathname}`);
  return server(u.pathname + u.search, method);
}) as typeof fetch;
console.warn = () => undefined;

const loginBody = (parentId: string) => ({
  success: true,
  token: jwt(parentId),
  user: { id: parentId, role: 'PARENT', name: 'P', activeStudentId: 'c1', studentId: 'c1', linkedStudentIds: ['c1', 'c2'] },
  children: [{ id: 'c1' }, { id: 'c2' }],
  school: { session: '2026-2027' },
});
const signIn = async (parentId = 'p1') => {
  server = () => json(200, loginBody(parentId));
  return apiService.loginParent('9876543210', '10-04-2018', true);
};
const reset = async () => {
  await authStorage.clearSession();
  apiService.clearCache();
  childDataCache.clear();
  calls = [];
};

let failed = 0;
let total = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  total++;
  try {
    await reset();
    await fn();
    console.log(`  PASS ${name}`);
  } catch (e: any) {
    failed++;
    console.log(`  FAIL ${name}\n       ${e?.message}`);
  }
};

/** Drives loadWithCache the way useChildData does. */
async function load<T>(cache: ChildDataCache, key: string, answer: () => Promise<ChildLoadResult<T>>, force = false) {
  const seen: Array<T | null> = [];
  const log = { loading: 0, errors: [] as string[], denied: false, fetches: 0, fresh: false };
  await loadWithCache<T>({
    cache,
    key,
    force,
    load: (o) => {
      log.fetches++;
      log.fresh = o.fresh;
      return answer();
    },
    isCurrent: () => true,
    onLoading: () => log.loading++,
    onData: (d) => seen.push(d),
    onError: (m, denied) => {
      log.errors.push(m);
      log.denied = denied;
    },
  });
  return { seen, ...log };
}
const ok = <T>(data: T) => async (): Promise<ChildLoadResult<T>> => ({ ok: true, data });

(async () => {
  await test('parent login is one POST: no health warm-up first', async () => {
    const res = await signIn();
    assert.equal(res.success, true);
    assert.deepEqual(calls, ['POST /api/auth/login']);
  });

  await test('login is not retried after a network failure or 503', async () => {
    server = () => Promise.reject(new TypeError('offline'));
    assert.equal((await apiService.loginParent('9876543210', 'x')).success, false);
    server = () => json(503, { code: 'SERVER_STARTING', error: 'starting' });
    assert.equal((await apiService.loginParent('9876543210', 'x')).success, false);
    assert.deepEqual(calls, ['POST /api/auth/login', 'POST /api/auth/login']);
  });

  await test('POST/PATCH are never retried by default; GET and opted-in idempotent POST are', async () => {
    server = () => Promise.reject(new TypeError('offline'));
    await apiService.request('/api/x', 'POST', {}, { retries: 3 });
    await apiService.request('/api/x', 'PATCH', {});
    assert.equal(calls.length, 2);
    calls = [];
    await apiService.request('/api/x', 'GET');
    assert.equal(calls.length, 2);
    calls = [];
    await apiService.request('/api/x', 'POST', {}, { idempotent: true });
    assert.equal(calls.length, 2);
  });

  await test('identical concurrent GETs share one request', async () => {
    server = () => json(200, []);
    await Promise.all([apiService.getChildAttendance('c1'), apiService.getChildAttendance('c1')]);
    assert.equal(calls.length, 1);
  });

  await test('login children and school session are reused', async () => {
    await signIn();
    assert.equal(authStorage.isSeedFresh('p1'), true);
    assert.equal(authStorage.getSeedChildren('p1').length, 2);
    assert.equal(authStorage.getSeedSchoolSession('p1'), '2026-2027');
    assert.equal(authStorage.isSeedFresh('p2'), false);
    assert.equal(authStorage.getSeedSchoolSession('p2'), undefined);
    const ctx = fs.readFileSync('mobile/src/parent/ParentChildContext.tsx', 'utf8');
    assert.match(ctx, /if \(!\(seed && authStorage\.isSeedFresh\(user\.id\)\)\) reload\(\);/);
    const portal = fs.readFileSync('mobile/src/parent/ParentPortal.tsx', 'utf8');
    assert.match(portal, /if \(authStorage\.getSeedSchoolSession\(user\.id\)\) return;/);
  });

  await test('cache is keyed by parent AND child', () => {
    const c = new ChildDataCache();
    c.set(childDataKey('p1', 'c1', 'fees')!, 'p1-c1');
    assert.equal(c.peek(childDataKey('p1', 'c2', 'fees')), null);
    assert.equal(c.peek(childDataKey('p2', 'c1', 'fees')), null);
    assert.equal(c.peek(childDataKey('p1', 'c1', 'fees'))!.data, 'p1-c1');
    assert.equal(childDataKey(undefined, 'c1', 'fees'), null);
  });

  await test('switching tabs or back to a child reuses fresh data without a request', async () => {
    const c = new ChildDataCache();
    const a = childDataKey('p1', 'c1', 'fees')!;
    const b = childDataKey('p1', 'c2', 'fees')!;
    await load(c, a, ok('A'));
    const other = await load(c, b, ok('B'));
    assert.deepEqual(other.seen, ['B']);
    const back = await load(c, a, ok('unused'));
    assert.deepEqual([back.seen, back.fetches, back.loading], [['A'], 0, 0]);
  });

  await test('stale data is shown at once, then refreshed from the server', async () => {
    let now = 0;
    const c = new ChildDataCache(() => now);
    const k = childDataKey('p1', 'c1', 'fees')!;
    await load(c, k, ok('old'));
    now = 31_000;
    const r = await load(c, k, ok('new'));
    assert.deepEqual([r.seen, r.fetches, r.fresh, r.loading], [['old', 'new'], 1, true, 0]);
  });

  await test('a failed refresh keeps data; 401/403 wipes the cache', async () => {
    const c = new ChildDataCache();
    const k = childDataKey('p1', 'c1', 'fees')!;
    await load(c, k, ok('keep'));
    const down = await load(c, k, async () => ({ ok: false, status: 0 }), true);
    assert.equal(down.denied, false);
    assert.equal(c.peek(k)!.data, 'keep');
    const denied = await load(c, k, async () => ({ ok: false, status: 403 }), true);
    assert.equal(denied.denied, true);
    assert.equal(c.peek(k), null);
  });

  await test('partial answers and answers overtaken by a logout are not cached', async () => {
    const c = new ChildDataCache();
    const k = childDataKey('p1', 'c1', 'fees')!;
    await load(c, k, async () => ({ ok: true, data: 'partial', cacheable: false }));
    assert.equal(c.peek(k), null);
    await load(c, k, async () => {
      c.clear();
      return { ok: true, data: 'late' };
    });
    assert.equal(c.peek(k), null);
  });

  await test('logout clears child data, seeds and cached responses', async () => {
    await signIn();
    const k = childDataKey('p1', 'c1', 'fees')!;
    childDataCache.set(k, 'secret');
    server = () => json(200, { success: true });
    await apiService.logout();
    assert.equal(childDataCache.peek(k), null);
    assert.equal(authStorage.getSeedChildren('p1').length, 0);
    assert.equal(authStorage.getSeedSchoolSession('p1'), undefined);
    assert.equal(authStorage.getToken(), null);
  });

  await test('signing in as another parent clears the previous data', async () => {
    await signIn('p1');
    const k = childDataKey('p1', 'c1', 'fees')!;
    childDataCache.set(k, 'p1 data');
    await signIn('p2');
    assert.equal(childDataCache.peek(k), null);
    assert.equal(authStorage.getSeedChildren('p1').length, 0);
  });

  await test('403 clears the cache but keeps the session', async () => {
    await signIn();
    const k = childDataKey('p1', 'c1', 'fees')!;
    childDataCache.set(k, 'x');
    server = () => json(403, { error: 'no' });
    await apiService.getChildFeeLedgers('c9');
    assert.equal(childDataCache.peek(k), null);
    assert.ok(authStorage.getToken());
  });

  await test("a previous account's late 401 does not sign out the new one", async () => {
    await signIn('p1');
    let release!: (r: Response) => void;
    server = () => new Promise<Response>((r) => (release = r));
    const late = apiService.getChildAttendance('c1');
    await signIn('p2');
    release(json(401, {}));
    await late;
    assert.equal(authStorage.getUser()?.id, 'p2');
  });

  await test('switching child sends one POST, never retried, and marks cached data stale', async () => {
    await signIn();
    const k = childDataKey('p1', 'c1', 'fees')!;
    childDataCache.set(k, 'c1 fees');
    calls = [];
    server = () => Promise.reject(new TypeError('offline'));
    assert.equal((await apiService.switchChild('c2')).success, false);
    assert.deepEqual(calls, ['POST /api/auth/switch-child']);
    apiService.clearCache();
    assert.equal(childDataCache.peek(k)!.fresh, false);
  });

  console.log(`\n${total - failed}/${total} passed`);
  process.exit(failed ? 1 : 0);
})();
