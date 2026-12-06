/**
 * Cache-first class roster + send-later queue (utils/rosterCache.ts). No phone, network or database needed.
 * Run: npx tsx test/verify-attendance-roster-cache.ts
 */
import {
  PendingQueue,
  RosterCache,
  chunkedStore,
  classifySaveResult,
  createRequestId,
  entryFromServer,
  memoryStore,
  mergeServerMarks,
  type KeyValueStore,
  type PendingSave,
} from '../src/utils/rosterCache';

let failures = 0;
const check = (name: string, ok: boolean, info = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !info ? '' : `  (${info})`}`);
};

/** A store that counts keys, to see exactly what was written. */
const countingStore = (): KeyValueStore & { keys: () => string[]; maxValue: () => number } => {
  const m = new Map<string, string>();
  return {
    async get(k) { return m.has(k) ? (m.get(k) as string) : null; },
    async set(k, v) { m.set(k, v); },
    async remove(k) { m.delete(k); },
    keys: () => [...m.keys()],
    maxValue: () => Math.max(0, ...[...m.values()].map((v) => v.length)),
  };
};

const students = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `st-${i + 1}`, name: `Student Number ${i + 1}`, rollNumber: String(i + 1), admissionNumber: `ADM-${1000 + i}` }));
const marks = (n: number) => Array.from({ length: n }, (_, i) => ({ studentId: `st-${i + 1}`, status: i % 9 === 0 ? 'ABSENT' : 'PRESENT', checkInTime: '08:05 AM', markedAt: '2026-12-01T02:35:00.000Z' }));

(async () => {
  // ---- chunked store
  {
    const base = countingStore();
    const cs = chunkedStore(base, 100);
    const long = 'x'.repeat(950) + 'END';
    await cs.set('k', long);
    check('chunked: long value round-trips', (await cs.get('k')) === long);
    check('chunked: no stored piece is bigger than the chunk size', base.maxValue() <= 100, String(base.maxValue()));
    await cs.set('k', 'short');
    check('chunked: a shorter value leaves no old pieces behind', (await cs.get('k')) === 'short' && base.keys().length === 2, base.keys().join());
    await base.remove('k.0');
    check('chunked: a missing piece reads as "nothing saved", never half a value', (await cs.get('k')) === null);
    await cs.set('k2', 'abc');
    await cs.remove('k2');
    check('chunked: remove deletes every piece', (await cs.get('k2')) === null && !base.keys().some((x) => x.startsWith('k2')));
    check('chunked: unknown key -> null', (await cs.get('nope')) === null);
  }

  // ---- roster cache for 35 / 50 / 100 students
  for (const n of [35, 50, 100]) {
    const base = countingStore();
    const cache = new RosterCache(chunkedStore(base, 1800), () => 1_700_000_000_000);
    await cache.write('t1', entryFromServer({ classId: 'c-2', section: 'b', date: '2026-12-01', rev: 'r1', students: students(n), attendance: marks(n) }));
    const fresh = new RosterCache(chunkedStore(base, 1800)); // a new app start: nothing in memory, only the store
    const t0 = performance.now();
    const got = await fresh.read('t1', 'c-2', 'B', '2026-12-01');
    const ms = performance.now() - t0;
    check(`${n} students: saved roster is read back after an app restart`, !!got && got.students.length === n && got.attendance.length === n && got.rev === 'r1', got ? String(got.students.length) : 'null');
    const pieces = base.keys().filter((k) => k.includes('.n') && !k.includes('index')).length;
    console.log(`      ${n} students -> ${(JSON.stringify(got).length / 1024).toFixed(1)} KB, read from the phone store in ${ms.toFixed(1)} ms`);
    const again = performance.now();
    await fresh.read('t1', 'c-2', 'B', '2026-12-01');
    check(`${n} students: second open comes from memory`, performance.now() - again < 5);
    check(`${n} students: section is case-insensitive`, (await fresh.read('t1', 'c-2', 'b', '2026-12-01')) !== null);
    check(`${n} students: another date is not served from this entry`, (await fresh.read('t1', 'c-2', 'B', '2026-12-02')) === null);
    check(`${n} students: another teacher does not see it`, (await fresh.read('t2', 'c-2', 'B', '2026-12-01')) === null);
    void pieces;
  }

  // ---- keeps only the last 6 rosters; clear wipes a teacher
  {
    const base = countingStore();
    const cache = new RosterCache(chunkedStore(base));
    for (let i = 1; i <= 8; i++) await cache.write('t1', entryFromServer({ classId: `c-${i}`, section: 'A', date: '2026-12-01', rev: 'r', students: students(3), attendance: [] }));
    const fresh = new RosterCache(chunkedStore(base));
    check('cache keeps the 6 newest rosters', (await fresh.read('t1', 'c-8', 'A', '2026-12-01')) !== null && (await fresh.read('t1', 'c-3', 'A', '2026-12-01')) !== null);
    check('cache drops the oldest ones (and their stored pieces)', (await fresh.read('t1', 'c-1', 'A', '2026-12-01')) === null && !base.keys().some((k) => k.includes('.c-1.')));
    await cache.write('t2', entryFromServer({ classId: 'c-1', section: 'A', date: '2026-12-01', rev: 'r', students: students(2), attendance: [] }));
    await cache.clear('t1');
    const after = new RosterCache(chunkedStore(base));
    check('clear (logout) wipes every roster of that teacher', (await after.read('t1', 'c-8', 'A', '2026-12-01')) === null && !base.keys().some((k) => k.includes('pds.roster.t1.')));
    check('clear does not touch another teacher', (await after.read('t2', 'c-1', 'A', '2026-12-01')) !== null);
  }

  // ---- a broken / failing store never breaks the screen
  {
    const bad: KeyValueStore = { async get() { throw new Error('keystore'); }, async set() { throw new Error('keystore'); }, async remove() { throw new Error('keystore'); } };
    const cache = new RosterCache(bad);
    await cache.write('t1', entryFromServer({ classId: 'c-1', section: 'A', date: '2026-12-01', rev: 'r', students: students(2), attendance: [] }));
    check('failing store: write does not throw and the session copy still works', (await cache.read('t1', 'c-1', 'A', '2026-12-01'))?.students.length === 2);
    check('failing store: read of an unknown roster is null, not an error', (await new RosterCache(bad).read('t1', 'c-9', 'A', '2026-12-01')) === null);
  }

  // ---- merge: the refresh never overwrites what the teacher already touched
  {
    const st = students(4);
    const current = { 'st-1': 'ABSENT', 'st-2': 'PRESENT', 'st-4': 'LATE' };
    const server = [{ studentId: 'st-1', status: 'PRESENT' }, { studentId: 'st-3', status: 'ABSENT' }, { studentId: 'gone', status: 'PRESENT' }];
    const m = mergeServerMarks(current, server, st, new Set(['st-1']));
    check('merge: a student the teacher touched keeps her choice', m.map['st-1'] === 'ABSENT');
    check('merge: untouched students show the saved status', m.map['st-3'] === 'ABSENT' && m.savedIds.includes('st-3'));
    check('merge: untouched, unsaved marks from the cache paint are replaced by the server state', m.map['st-2'] === undefined && m.map['st-4'] === undefined);
    check('merge: a mark for a student not on the roster is ignored', !('gone' in m.map));
  }

  // ---- send-later queue
  {
    const base = countingStore();
    const q = new PendingQueue(chunkedStore(base));
    const mk = (id: string, status = 'PRESENT'): PendingSave => ({ requestId: id, classId: 'c-2', section: 'B', date: '2026-12-01', records: students(100).map((s) => ({ studentId: s.id, status })), createdAt: 1 });
    await q.put('t1', mk('att-aaaaaaaa'));
    check('queue: a waiting save of 100 students is stored and listed', (await q.list('t1')).length === 1 && (await q.list('t1'))[0].records.length === 100);
    check('queue: it survives an app restart', (await new PendingQueue(chunkedStore(base)).list('t1')).length === 1);
    await q.put('t1', mk('att-bbbbbbbb', 'ABSENT'));
    const l = await q.list('t1');
    check('queue: a newer save for the same class day REPLACES the older one (one waiting save per class day)', l.length === 1 && l[0].requestId === 'att-bbbbbbbb' && l[0].records[0].status === 'ABSENT');
    await q.remove('t1', { classId: 'c-2', section: 'B', date: '2026-12-01', requestId: 'att-aaaaaaaa' });
    check('queue: removing an OLD attempt does not remove the newer waiting save', (await q.list('t1')).length === 1);
    await q.remove('t1', { classId: 'c-2', section: 'b', date: '2026-12-01', requestId: 'att-bbbbbbbb' });
    check('queue: removing the sent attempt empties the queue', (await q.list('t1')).length === 0 && base.keys().length === 0, base.keys().join());
    check('queue: another teacher has her own queue', (await q.list('t2')).length === 0);
    check('queue: get() finds the waiting save of a class day', (await (async () => { await q.put('t1', mk('att-cccccccc')); return (await q.get('t1', 'c-2', 'b', '2026-12-01'))?.requestId; })()) === 'att-cccccccc');
  }

  // ---- outcome rules
  check('save answer 200 -> SAVED', classifySaveResult({ ok: true, status: 200 }) === 'SAVED');
  check('no answer (offline / timeout, status 0) -> QUEUE', classifySaveResult({ ok: false, status: 0 }) === 'QUEUE');
  check('server fault 502/503 -> QUEUE', classifySaveResult({ ok: false, status: 503 }) === 'QUEUE' && classifySaveResult({ ok: false, status: 502 }) === 'QUEUE');
  check('too many requests 429 / timeout 408 -> QUEUE', classifySaveResult({ ok: false, status: 429 }) === 'QUEUE' && classifySaveResult({ ok: false, status: 408 }) === 'QUEUE');
  check('403 (not allowed) -> REJECTED, never retried', classifySaveResult({ ok: false, status: 403 }) === 'REJECTED');
  check('400 (holiday / not marked) -> REJECTED', classifySaveResult({ ok: false, status: 400 }) === 'REJECTED');
  check('401 (session ended) -> REJECTED', classifySaveResult({ ok: false, status: 401 }) === 'REJECTED');

  // ---- request ids
  {
    const ids = new Set(Array.from({ length: 2000 }, () => createRequestId()));
    check('requestId: 2000 ids, all different', ids.size === 2000);
    check('requestId: matches what the server accepts (8-80 chars, A-Za-z0-9._:-)', [...ids].every((x) => /^[A-Za-z0-9._:-]{8,80}$/.test(x)));
  }

  // ---- plain memory store
  {
    const m = memoryStore();
    await m.set('a', '1');
    check('memory store works', (await m.get('a')) === '1' && ((await m.remove('a')), (await m.get('a'))) === null);
  }

  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
