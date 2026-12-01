/**
 * Verifies the Part 1 performance changes that can be tested without booting the server:
 *  - ledgerIndex helpers give EXACTLY the same answers as the array scans they replace (random data, many seeds)
 *  - the indexed "does this student already have a bill for this month" pass is >= 20x faster at school scale
 *  - perfMonitor.safeRouteLabel never leaks ids or query strings into the log
 * Run: npx tsx scripts/verify-fee-engine-perf.ts
 */
import assert from 'node:assert/strict';
import { groupByStudentId, addToBucket, indexById } from '../server/services/ledgerIndex.ts';
import { safeRouteLabel } from '../server/services/perfMonitor.ts';
import { mergeAttendanceDelta, maxUpdatedMs } from '../server/services/attendanceSync.ts';
import fs0 from 'node:fs';

type L = { id: string; studentId: string; month: number; billKind?: string };
let seed = 12345;
const rnd = (n: number) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };

function makeData(students: number, months: number, dupEvery = 0) {
  const ledgers: L[] = [];
  for (let s = 0; s < students; s++) for (let m = 0; m < months; m++) {
    if (rnd(10) === 0) continue; // some months have no bill
    ledgers.push({ id: `l-${s}-${m}`, studentId: `s-${s}`, month: m, billKind: rnd(8) === 0 ? 'EXTRA' : undefined });
    if (dupEvery && rnd(dupEvery) === 0) ledgers.push({ id: `l-${s}-${m}`, studentId: `s-${s}`, month: m }); // duplicate id
  }
  // shuffle so buckets are not contiguous
  for (let i = ledgers.length - 1; i > 0; i--) { const j = rnd(i + 1); [ledgers[i], ledgers[j]] = [ledgers[j], ledgers[i]]; }
  return ledgers;
}
const matches = (l: L, month: number) => l.month === month && l.billKind !== 'EXTRA';

// 1. equivalence with the naive scans, several random data sets
for (let round = 0; round < 20; round++) {
  const students = 5 + rnd(40), months = 1 + rnd(12);
  const ledgers = makeData(students, months, 5);
  const byStudent = groupByStudentId(ledgers);
  for (let s = 0; s < students + 3; s++) for (let m = 0; m < months + 1; m++) {
    const naive = ledgers.some((l) => l.studentId === `s-${s}` && matches(l, m));
    const indexed = (byStudent.get(`s-${s}`) || []).some((l) => matches(l, m));
    assert.equal(indexed, naive, `some() mismatch round ${round} s-${s} m${m}`);
  }
  // order inside a bucket = original order
  for (const [sid, bucket] of byStudent) assert.deepEqual(bucket, ledgers.filter((l) => l.studentId === sid));
  // indexById == Array.find (first wins, including duplicate ids)
  const idx = indexById(ledgers);
  for (const l of ledgers) assert.equal(idx.get(l.id), ledgers.find((x) => x.id === l.id));
  assert.equal(idx.get('nope'), undefined);
  // a ledger created while the engine runs is visible to later checks of the same student
  const fresh: L = { id: 'fresh', studentId: 's-0', month: 99 };
  addToBucket(byStudent, fresh);
  assert.ok((byStudent.get('s-0') || []).some((l) => matches(l, 99)));
  const brandNew: L = { id: 'fresh2', studentId: 'unseen', month: 1 };
  addToBucket(byStudent, brandNew);
  assert.deepEqual(byStudent.get('unseen'), [brandNew]);
}
console.log('ok  ledgerIndex == naive scans (20 random data sets, incl. duplicate ids, EXTRA bills, new ledgers)');

// 2. speed at school scale: 850 students x 10 months, ~8.5k ledgers (naive is the old algorithm)
{
  const students = 850, months = 10;
  const ledgers = makeData(students, months);
  const t0 = performance.now();
  let naiveMissing = 0;
  for (let s = 0; s < students; s++) for (let m = 0; m < months; m++)
    if (!ledgers.some((l) => l.studentId === `s-${s}` && matches(l, m))) naiveMissing++;
  const naiveMs = performance.now() - t0;
  const t1 = performance.now();
  const by = groupByStudentId(ledgers);
  let indexedMissing = 0;
  for (let s = 0; s < students; s++) for (let m = 0; m < months; m++)
    if (!(by.get(`s-${s}`) || []).some((l) => matches(l, m))) indexedMissing++;
  const indexedMs = performance.now() - t1;
  assert.equal(indexedMissing, naiveMissing);
  console.log(`ok  850 students x 10 months: naive ${naiveMs.toFixed(1)} ms -> indexed ${indexedMs.toFixed(2)} ms (${(naiveMs / Math.max(indexedMs, 0.01)).toFixed(0)}x)`);
  assert.ok(indexedMs < 50, `indexed pass must stay under 50 ms (was ${indexedMs.toFixed(1)})`);
  assert.ok(naiveMs / Math.max(indexedMs, 0.01) >= 20, 'indexed pass must be >= 20x faster');
}

// 3. log labels carry no ids / query strings
{
  assert.equal(safeRouteLabel({ baseUrl: '/api', path: '/students/abc', route: { path: '/students/:id' } } as any), '/api/students/:id');
  assert.equal(safeRouteLabel({ baseUrl: '', path: '/api/fee-ledgers/student/12345' } as any), '/api/fee-ledgers/student/:x');
  assert.equal(safeRouteLabel({ baseUrl: '', path: '/api/x/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } as any), '/api/x/:x');
  console.log('ok  perf log labels contain route patterns only');
}
// 3b. attendance delta merge
{
  const list: any[] = [
    { id: 'a1', studentId: 's1', date: '2026-12-01', status: 'PRESENT', updatedAt: new Date('2026-12-01T05:00:00Z') },
    { id: 'a2', studentId: 's2', date: '2026-12-01', status: 'PRESENT' },
  ];
  assert.equal(maxUpdatedMs(list), new Date('2026-12-01T05:00:00Z').getTime());
  assert.ok(Number.isNaN(maxUpdatedMs([{ id: 'x', studentId: 'x', date: 'x' }])));
  const n = mergeAttendanceDelta(list, [
    { id: 'a1', studentId: 's1', date: '2026-12-01', status: 'ABSENT', updatedAt: '2026-12-01T06:00:00Z' }, // same id -> replace
    { id: 'zz', studentId: 's2', date: '2026-12-01', status: 'LATE' },                                     // other id, same student+date -> replace a2
    { id: 'a3', studentId: 's3', date: '2026-12-01', status: 'PRESENT' },                                  // new -> append
  ]);
  assert.equal(n, 3); assert.equal(list.length, 3);
  assert.equal(list[0].status, 'ABSENT'); assert.equal(list[1].id, 'zz'); assert.equal(list[2].id, 'a3');
  assert.equal(mergeAttendanceDelta(list, []), 0); assert.equal(list.length, 3);
  // 80k records + 2k changes must be one cheap pass
  const big: any[] = Array.from({ length: 80500 }, (_, i) => ({ id: `b${i}`, studentId: `s${i % 805}`, date: `d${Math.floor(i / 805)}` }));
  const delta = big.slice(0, 2000).map((r) => ({ ...r, status: 'ABSENT' }));
  const t0 = performance.now(); mergeAttendanceDelta(big, delta); const ms = performance.now() - t0;
  assert.ok(ms < 25, `merge of 2000 changes into 80.5k records took ${ms.toFixed(0)} ms`);
  console.log(`ok  attendance delta merge (replace by id / by student+date, append; 2000 into 80.5k = ${ms.toFixed(1)} ms)`);
}

// 3c. source guards: no GET handler runs the fee engine; GET /api/attendance never touches MongoDB
{
  const src = fs0.readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  const starts = [...src.matchAll(/\n  app\.(get|post|put|patch|delete)\(/g)].map((m) => ({ i: m.index!, verb: m[1] }));
  const bad: string[] = [];
  starts.forEach((m, k) => {
    if (m.verb !== 'get') return;
    const body = src.slice(m.i, k + 1 < starts.length ? starts[k + 1].i : m.i + 20000);
    if (/runAutomatedMonthlyFeeGeneration\(|auditAndReconcileFeeLedgers\(|runFeeEngineNow\(/.test(body)) bad.push(body.slice(0, 80).trim());
  });
  assert.deepEqual(bad, [], 'GET handlers must not run the fee engine / audit: ' + bad.join(' | '));
  const g = starts.findIndex((m) => src.startsWith("\n  app.get('/api/attendance'", m.i));
  assert.ok(g >= 0, 'GET /api/attendance handler found');
  const attBody = src.slice(starts[g].i, starts[g + 1].i);
  assert.ok(!/AttendanceModel|mongoService|refresh\w*FromMongo/.test(attBody), 'GET /api/attendance must not read MongoDB');
  console.log('ok  source guards: no GET runs the fee engine; GET /api/attendance has no MongoDB access');
}

// 4. ledger-write hook: every save path notifies listeners once; a throwing listener never breaks a save
{
  const os = await import('node:os'); const fs = await import('node:fs'); const path = await import('node:path');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-hook-'));
  const prevCwd = process.cwd(); process.chdir(tmp); // saveJsonData writes to <cwd>/data
  try {
    const { persistentStorage } = await import('../server/storage/persistentStorage.ts');
    let calls = 0;
    persistentStorage.onFeeLedgersWritten(() => { calls++; });
    persistentStorage.onFeeLedgersWritten(() => { throw new Error('bad listener'); });
    const ledger: any = { id: 'x1', studentId: 's1', total: 1 };
    persistentStorage.saveFeeLedgersToDisk([ledger]);
    await persistentStorage.saveFeeLedgers([ledger], false);
    await persistentStorage.saveFeeLedgers([], true); // empty list: nothing saved, no notification
    assert.equal(calls, 2, 'one notification per non-empty save');
    assert.ok(fs.existsSync(path.join(tmp, 'data', 'feeLedgers.json')), 'save still wrote the file despite the bad listener');
    console.log('ok  ledger-write hook: notified once per save, bad listener does not break saving');
  } finally { process.chdir(prevCwd); fs.rmSync(tmp, { recursive: true, force: true }); }
}
console.log('ALL PASSED');
process.exit(0);
