/**
 * Regression checks for the website performance work (no browser, no database needed):
 *   npm run verify:frontend-performance
 */
import { dedupeConcurrentGets } from '../src/services/fetchDedupe.ts';
import { VIEW_LOADERS, MODULE_TO_VIEW, preloadForRoute, prefetchModule } from '../src/utils/viewChunks.ts';
import { NAV_ITEMS } from '../src/components/Sidebar.tsx';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { lazyNamed } from '../src/utils/lazyComponent.tsx';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  -> ${detail}`}`);
};
const tick = () => new Promise((r) => setTimeout(r, 0));

// ───────── de-duplication of concurrent GETs ─────────
function fakeFetch() {
  const calls: { url: string; init?: RequestInit }[] = [];
  let release: (() => void)[] = [];
  const fn = ((url: any, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Promise<Response>((resolve, reject) => {
      release.push(() => (String(url).includes('/boom') ? reject(new Error('network down')) : resolve(new Response(JSON.stringify({ url: String(url), n: calls.length }), { status: 200, headers: { 'content-type': 'application/json' } }))));
    });
  }) as typeof fetch;
  return { fn, calls, flush: () => { const r = release; release = []; r.forEach((f) => f()); } };
}

{
  const f = fakeFetch(); const d = dedupeConcurrentGets(f.fn);
  const h = { Authorization: 'Bearer A' };
  const p = [d('/api/students', { headers: h }), d('/api/students', { headers: h }), d('/api/students', { headers: { authorization: 'Bearer A' } })];
  check('3 simultaneous identical GETs make 1 network call', f.calls.length === 1, `calls=${f.calls.length}`);
  f.flush();
  const bodies = await Promise.all((await Promise.all(p)).map((r) => r.json()));
  check('every caller can read its own full body', bodies.length === 3 && bodies.every((b: any) => b.url === '/api/students'));
  check('entry is released after completion', d.inFlight() === 0);
  const again = d('/api/students', { headers: h }); f.flush(); await again;
  check('a later request is a fresh network call (nothing is cached)', f.calls.length === 2);
}
{
  const f = fakeFetch(); const d = dedupeConcurrentGets(f.fn);
  const p = d('/api/students', { headers: { Authorization: 'Bearer A' } }); f.flush();
  const r = await p;
  check('a lone caller gets the original response (no clone, no double buffering)', r.bodyUsed === false && (await r.json()).url === '/api/students');
}
{
  const f = fakeFetch(); const d = dedupeConcurrentGets(f.fn);
  d('/api/students', { headers: { Authorization: 'Bearer A' } }); d('/api/students', { headers: { Authorization: 'Bearer B' } });
  check('different users/tokens are never merged', f.calls.length === 2);
  d('/api/students?page=2'); d('/api/students?page=3');
  check('different URLs are never merged', f.calls.length === 4);
}
{
  const f = fakeFetch(); const d = dedupeConcurrentGets(f.fn);
  d('/api/fees', { method: 'POST', body: '{}' }); d('/api/fees', { method: 'POST', body: '{}' });
  check('POST requests are never merged', f.calls.length === 2);
  d('/api/x', { method: 'PUT' }); d('/api/x', { method: 'PUT' }); d('/api/x', { method: 'DELETE' }); d('/api/x', { method: 'DELETE' });
  check('PUT / DELETE are never merged', f.calls.length === 6);
  const ac = new AbortController();
  d('/api/y', { signal: ac.signal }); d('/api/y', { signal: ac.signal });
  check('calls with their own AbortSignal are left alone', f.calls.length === 8);
  d('/api/realtime/stream'); d('/api/realtime/stream'); d('/api/files/content?key=a'); d('/api/files/content?key=a');
  check('event-stream and file endpoints are left alone', f.calls.length === 12);
  d('/api/sse', { headers: { Accept: 'text/event-stream' } }); d('/api/sse', { headers: { Accept: 'text/event-stream' } });
  check('requests asking for text/event-stream are left alone', f.calls.length === 14);
  d('https://example.com/page'); d('https://example.com/page');
  check('non-API URLs are left alone', f.calls.length === 16);
}
{
  const f = fakeFetch(); const d = dedupeConcurrentGets(f.fn);
  const a = d('/api/boom').then(() => 'ok', (e) => e.message); const b = d('/api/boom').then(() => 'ok', (e) => e.message);
  check('duplicate calls shared one request even for a failing endpoint', f.calls.length === 1);
  f.flush();
  check('every waiting caller sees the failure', (await a) === 'network down' && (await b) === 'network down');
  check('a failure does not poison later requests', d.inFlight() === 0);
}

// ───────── route → chunk mapping ─────────
const unmapped = NAV_ITEMS.map((n) => n.id).filter((id) => !(id in MODULE_TO_VIEW) && !['dashboard'].includes(id));
check('every sidebar module maps to a lazy view', unmapped.length === 0, unmapped.join(', '));
check('every mapped view has a loader', Object.values(MODULE_TO_VIEW).every((k) => typeof (VIEW_LOADERS as any)[k] === 'function'));

const hits: string[] = [];
for (const k of Object.keys(VIEW_LOADERS)) (VIEW_LOADERS as any)[k] = () => { hits.push(k); return Promise.resolve({}); };
const run = async (route: any) => { hits.length = 0; preloadForRoute(route); await tick(); return hits.slice(); };
const eq = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);
check('/login preloads only the login screen', eq(await run({ type: 'auth', view: 'login', module: 'login' }), ['login']));
check('/reset-password preloads the reset page', eq(await run({ type: 'auth', view: 'reset-password', module: 'reset-password' }), ['resetPassword']));
check('/results preloads the results page', eq(await run({ type: 'public', view: 'results', module: 'results' }), ['publicResults']));
check('/notices preloads the notices page', eq(await run({ type: 'public', view: 'notices', module: 'notices' }), ['publicNotices']));
check('/privacy-policy preloads the legal page', eq(await run({ type: 'public', view: 'privacy', module: 'privacy' }), ['publicLegal']));
check('the public home page preloads the landing page', eq(await run({ type: 'public', view: 'website', module: 'dashboard' }), ['publicLanding']));
check('/students preloads the Students view', eq(await run({ type: 'portal', view: 'portal', module: 'students' }), ['students']));
check('/fees preloads the Fees view', eq(await run({ type: 'portal', view: 'portal', module: 'fees' }), ['fees']));
check('an unknown module preloads nothing', eq(await run({ type: 'portal', view: 'portal', module: 'nope' }), []));
hits.length = 0; prefetchModule('reports'); prefetchModule('reports'); prefetchModule('reports'); await tick();
check('prefetching the same view three times downloads it once', eq(hits, ['reports']), hits.join(','));


// ───────── lazyNamed: own fallback, then the real component ─────────
{
  let loads = 0;
  const Real: React.FC<{ name: string }> = ({ name }) => React.createElement('b', null, `Hello ${name}`);
  const Lazy = lazyNamed(() => { loads++; return Promise.resolve({ Real }); }, 'Real', React.createElement('i', null, 'spinner'));
  const first = renderToString(React.createElement('div', null, React.createElement(Lazy, { name: 'Asha' })));
  check('before the code arrives, only that spot shows its own fallback', first.includes('spinner') && !first.includes('Hello'));
  await tick(); await tick();
  const second = renderToString(React.createElement('div', null, React.createElement(Lazy, { name: 'Asha' })));
  check('once loaded, it renders the real component with its props', second.includes('Hello Asha') && !second.includes('spinner'), second);
  check('the module is downloaded once, not per render', loads === 1, `loads=${loads}`);
  const Quiet = lazyNamed(() => Promise.resolve({ Real }), 'Real');
  const quietHtml = renderToString(React.createElement('div', null, React.createElement(Quiet, { name: 'x' })));
  check('modals default to no fallback (nothing flashes on screen)', !quietHtml.includes('spinner') && !quietHtml.includes('Hello') && !quietHtml.includes('Loading'), quietHtml);
  let preloaded = 0; const P = lazyNamed(() => { preloaded++; return Promise.resolve({ Real }); }, 'Real');
  await P.preload();
  check('preload() fetches the code ahead of time', preloaded === 1);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
