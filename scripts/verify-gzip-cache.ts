/** npx tsx scripts/verify-gzip-cache.ts */
import zlib from 'zlib';
import { GzipCache } from '../server/services/gzipCache.ts';

let fail = 0;
const check = (n: string, ok: boolean, got?: unknown) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  -> ' + JSON.stringify(got)}`); };
const body = (s: string) => Buffer.from(JSON.stringify({ s: s.repeat(5000) }));

const c = new GzipCache(1_000_000, 100);
const a = body('a'), b = body('b');
const ka = GzipCache.keyOf(a);
check('same body, same key; different body, different key', ka === GzipCache.keyOf(Buffer.from(a)) && ka !== GzipCache.keyOf(b));
check('a changed body is never served from a stale entry', (() => { c.set(ka, zlib.gzipSync(a)); return c.get(GzipCache.keyOf(b)) === undefined; })());
check('a hit returns the exact gzip, which decompresses to the same body', (() => { const z = c.get(ka)!; return !!z && zlib.gunzipSync(z).equals(a); })());
check('small bodies are not worth caching', !new GzipCache(1_000_000, 100_000).worthCaching(Buffer.alloc(10)));
const small = new GzipCache(300, 1);
small.set('1', Buffer.alloc(100)); small.set('2', Buffer.alloc(100)); small.get('1'); small.set('3', Buffer.alloc(150));
check('over the byte cap the least recently used entry is dropped first', small.get('2') === undefined && !!small.get('1') && !!small.get('3') && small.totalBytes <= 300, small.totalBytes);
const huge = new GzipCache(100, 1); huge.set('x', Buffer.alloc(80));
check('an entry bigger than half the cap is not stored', huge.size === 0);
console.log(fail === 0 ? '\nALL GZIP-CACHE CHECKS PASSED' : `\n${fail} CHECK(S) FAILED`);
process.exit(fail ? 1 : 0);
