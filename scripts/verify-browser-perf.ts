/**
 * Part 3 (browser) checks. Run: npx tsx scripts/verify-browser-perf.ts
 *  1. persist: the heavy lists are never read, stringified or stored; only small data is
 *  2. scheduler: a burst of changes = ONE save, run when idle; flush on hide saves once; nothing pending = no save
 *  3. indexing: groupBy / indexBy == the filter / find they replace (random data), and are far faster at school scale
 */
import assert from 'node:assert/strict';
import { buildPersistSnapshot, dropHeavyKeys, createPersistScheduler, HEAVY_CACHE_KEYS } from '../src/services/persistCache.ts';
import { groupBy, indexBy, studentDayKey, NONE } from '../src/utils/indexing.ts';

// ---------- 1. snapshot ----------
{
  const trap = () => { throw new Error('a heavy list was touched'); };
  const cache: Record<string, unknown> = { settings: { name: 'School' }, students: [{ id: 's1' }], classes: [{ id: 'c1' }], currentUser: { id: 'u1' } };
  for (const key of HEAVY_CACHE_KEYS) Object.defineProperty(cache, key, { enumerable: true, get: trap }); // reading it throws
  const snap = buildPersistSnapshot(cache);
  assert.deepEqual(Object.keys(snap).sort(), ['classes', 'currentUser', 'settings', 'students']);
  assert.doesNotThrow(() => JSON.stringify(snap));
  for (const key of ['attendance', 'staffAttendance', 'feeLedgers', 'examMarks', 'feePayments', 'auditLogs']) assert.ok(!(key in snap), key);
  assert.ok(HEAVY_CACHE_KEYS.includes('examMarks' as never), 'marks are stored under examMarks (the old list said "marks")');
  assert.ok(!HEAVY_CACHE_KEYS.includes('marks' as never));

  // the cache is not changed by building a snapshot
  const plain: any = { students: [1], attendance: [1, 2, 3] };
  buildPersistSnapshot(plain);
  assert.deepEqual(plain.attendance, [1, 2, 3]);

  // older versions saved the big lists: they are ignored on load
  const stored: any = { students: [{ id: 'a' }], attendance: [{ id: 'x' }], feeLedgers: [{ id: 'y' }], examMarks: [], auditLogs: [1] };
  dropHeavyKeys(stored);
  assert.deepEqual(Object.keys(stored), ['students']);

  // size / time: a 32 MB-style cache stores only the small part
  const big: any = { settings: { a: 1 }, students: Array.from({ length: 850 }, (_, i) => ({ id: `s${i}`, name: `Student ${i}`, address: 'x'.repeat(200) })) };
  big.attendance = Array.from({ length: 80500 }, (_, i) => ({ id: `a${i}`, studentId: `s${i % 850}`, date: '2026-04-01', status: 'PRESENT', remarks: 'y'.repeat(60) }));
  big.feeLedgers = Array.from({ length: 8900 }, (_, i) => ({ id: `l${i}`, studentId: `s${i % 850}`, total: 1500, breakdown: [{ head: 'Tuition', amount: 1500 }] }));
  const t0 = performance.now(); const fullBytes = JSON.stringify(big).length; const fullMs = performance.now() - t0;
  const t1 = performance.now(); const smallBytes = JSON.stringify(buildPersistSnapshot(big)).length; const smallMs = performance.now() - t1;
  assert.ok(smallBytes < 1_000_000 && smallBytes < fullBytes / 10, `stored ${smallBytes} bytes`);
  console.log(`ok  persist snapshot: heavy lists never touched; ${(fullBytes / 1e6).toFixed(1)} MB (${fullMs.toFixed(0)} ms) -> ${(smallBytes / 1e6).toFixed(2)} MB (${smallMs.toFixed(1)} ms)`);
}

// ---------- 2. scheduler (fake timers) ----------
{
  const makeEnv = (withIdle: boolean) => {
    const timers = new Map<number, () => void>(); const idles = new Map<number, () => void>(); let id = 0; let saves = 0;
    const deps: any = {
      setTimeoutFn: (fn: () => void) => { timers.set(++id, fn); return id; },
      clearTimeoutFn: (h: number) => { timers.delete(h); },
    };
    if (withIdle) { deps.requestIdle = (fn: () => void) => { idles.set(++id, fn); return id; }; deps.cancelIdle = (h: number) => { idles.delete(h); }; }
    const sched = createPersistScheduler(() => { saves++; }, deps, 4000, 3000);
    const fireTimers = () => { const f = [...timers.values()]; timers.clear(); f.forEach((fn) => fn()); };
    const fireIdle = () => { const f = [...idles.values()]; idles.clear(); f.forEach((fn) => fn()); };
    return { sched, fireTimers, fireIdle, saves: () => saves, timers, idles };
  };

  const e = makeEnv(true);
  for (let i = 0; i < 100; i++) e.sched.schedule();
  assert.equal(e.timers.size, 1, 'a burst of 100 changes queues ONE timer');
  assert.equal(e.saves(), 0, 'nothing saved before the delay');
  e.fireTimers();
  assert.equal(e.saves(), 0, 'after the delay it waits for an idle period');
  assert.equal(e.idles.size, 1);
  e.sched.schedule(); // change while waiting for idle: covered by the queued save
  assert.equal(e.idles.size, 1); assert.equal(e.timers.size, 0);
  e.fireIdle();
  assert.equal(e.saves(), 1, 'exactly one save for the whole burst');
  assert.equal(e.sched.pending, false);
  e.sched.schedule(); e.fireTimers(); e.fireIdle();
  assert.equal(e.saves(), 2, 'a later change schedules a new save');

  const f = makeEnv(true);
  f.sched.schedule(); f.sched.flushNow();
  assert.equal(f.saves(), 1, 'flush (tab hidden) saves at once'); assert.equal(f.timers.size, 0);
  f.sched.flushNow();
  assert.equal(f.saves(), 1, 'flush with nothing pending does not save');
  f.sched.schedule(); f.fireTimers(); f.sched.flushNow();
  assert.equal(f.saves(), 2, 'flush while waiting for idle saves once and cancels the idle callback'); assert.equal(f.idles.size, 0);

  const g = makeEnv(false); // browser without requestIdleCallback (older Safari)
  g.sched.schedule(); g.fireTimers();
  assert.equal(g.saves(), 1, 'falls back to saving straight from the timer');
  console.log('ok  persist scheduler: burst = 1 save, runs when idle, flush saves once, works without requestIdleCallback');
}

// ---------- 3. indexing ----------
{
  let seed = 7; const rnd = (n: number) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  for (let round = 0; round < 20; round++) {
    const students = Array.from({ length: 3 + rnd(30) }, (_, i) => ({ id: `s${i}` }));
    const rows = Array.from({ length: rnd(400) }, (_, i) => ({ id: `r${rnd(300)}`, n: i, studentId: `s${rnd(students.length + 3)}`, date: `d${rnd(6)}` }));
    const groups = groupBy(rows, (r) => r.studentId);
    for (const st of students) assert.deepEqual(groups.get(st.id) ?? NONE, rows.filter((r) => r.studentId === st.id), 'groupBy == filter (same items, same order)');
    const byId = indexBy(rows, (r) => r.id);
    for (const r of rows) assert.equal(byId.get(r.id), rows.find((x) => x.id === r.id), 'indexBy == find (first wins)');
    const byDay = indexBy(rows, (r) => studentDayKey(r.studentId, r.date));
    for (const st of students) for (let d = 0; d < 7; d++)
      assert.equal(byDay.get(studentDayKey(st.id, `d${d}`)), rows.find((r) => r.studentId === st.id && r.date === `d${d}`), 'student+day lookup == find');
  }
  assert.equal(groupBy(null, (x: any) => x).size, 0); assert.equal(indexBy(undefined, (x: any) => x).size, 0);
  assert.equal(NONE.length, 0); assert.ok(Object.isFrozen(NONE));

  // the dashboard "students with dues" rule, old filter-per-student vs grouped (same numbers)
  const students = Array.from({ length: 850 }, (_, i) => ({ id: `s${i}` }));
  const ledgers = Array.from({ length: 8900 }, (_, i) => ({ id: `l${i}`, studentId: `s${rnd(850)}`, total: 1500, paidAmount: rnd(3) === 0 ? 1500 : 0, pendingAmount: rnd(5) === 0 ? undefined : rnd(2) * 1500 }));
  const dues = (ls: readonly any[]) => ls.reduce((s, l) => s + (Number(l.pendingAmount ?? Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0))) || 0), 0);
  const t0 = performance.now(); let a1 = 0, c1 = 0;
  for (const st of students) { const d = dues(ledgers.filter((l) => l.studentId === st.id)); if (d > 0) { a1 += d; c1++; } }
  const oldMs = performance.now() - t0;
  const t1 = performance.now(); let a2 = 0, c2 = 0; const by = groupBy(ledgers, (l) => l.studentId);
  for (const st of students) { const d = dues(by.get(st.id) ?? NONE); if (d > 0) { a2 += d; c2++; } }
  const newMs = performance.now() - t1;
  assert.equal(a2, a1); assert.equal(c2, c1);
  assert.ok(newMs < 15, `grouped pass took ${newMs.toFixed(1)} ms`);
  assert.ok(oldMs / Math.max(newMs, 0.05) >= 10, 'grouped pass must be >= 10x faster');
  console.log(`ok  indexing == filter/find (20 random sets); 850 students x 8.9k bills: ${oldMs.toFixed(1)} ms -> ${newMs.toFixed(2)} ms, same totals`);
}
console.log('ALL PASSED');
