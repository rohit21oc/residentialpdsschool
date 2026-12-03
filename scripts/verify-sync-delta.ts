/** Unit checks for server/services/syncDelta.ts.  npx tsx scripts/verify-sync-delta.ts */
import { parseSyncParams, shapeList, TombstoneStore, removedIds, recordMs, projectFields } from '../server/services/syncDelta.ts';

let fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${JSON.stringify(got)}`}`); };

// ---- parseSyncParams
check('no params: inactive (old behaviour)', parseSyncParams({}).active === false);
check('unrelated params stay inactive', parseSyncParams({ classId: 'x', date: '2026-05-01', studentId: 'a' }).active === false);
check('from/to', (() => { const p = parseSyncParams({ from: '2026-05-01', to: '2026-05-31' }); return p.active && p.from === '2026-05-01' && p.to === '2026-05-31'; })());
check('bad dates ignored', parseSyncParams({ from: '05/01/2026', to: 'tomorrow' }).active === false);
check('updatedSince ISO and epoch', parseSyncParams({ updatedSince: '2026-05-01T00:00:00Z' }).updatedSince === Date.parse('2026-05-01T00:00:00Z') && parseSyncParams({ updatedSince: '1780000000000' }).updatedSince === 1780000000000);
check('fields sanitised', (() => { const p = parseSyncParams({ fields: 'id, status,$bad, date' }); return p.fields!.join() === 'id,status,date'; })());
check('limit is ignored together with the old page parameter', parseSyncParams({ limit: '20', page: '1' }).active === false);
check('limit alone is a new parameter', parseSyncParams({ limit: '20' }).limit === 20);
check('academicSession', parseSyncParams({ academicSession: 'current' }).academicSession === 'current');
check('array-valued query values are handled', parseSyncParams({ from: ['2026-05-01'] }).from === '2026-05-01');

// ---- shapeList
const day = (d: string) => `${d}T10:00:00.000Z`;
const att = [
  { id: 'a1', studentId: 's1', date: '2026-04-30', status: 'PRESENT', updatedAt: day('2026-04-30') },
  { id: 'a2', studentId: 's1', date: '2026-05-01', status: 'ABSENT', updatedAt: day('2026-05-01') },
  { id: 'a3', studentId: 's2', date: '2026-05-02', status: 'PRESENT', updatedAt: day('2026-05-02') },
  { id: 'a4', studentId: 's3', date: '2026-05-03', status: 'PRESENT' }, // legacy: no timestamp
];
const base = { collection: 'attendance', dateField: 'date', timeFields: ['updatedAt'] as const, now: Date.parse('2026-05-10T00:00:00Z') };

const month = shapeList(att, parseSyncParams({ from: '2026-05-01', to: '2026-05-31' }), base);
check('date window keeps only that month', month.kind === 'array' && month.body.map((r: any) => r.id).join() === 'a2,a3,a4', month);
check('records without a date are excluded from a date window', (shapeList([{ id: 'x' } as any], parseSyncParams({ from: '2026-05-01' }), base).body as any[]).length === 0);

const fields = shapeList(att, parseSyncParams({ fields: 'studentId,status' }), base);
check('fields keeps id and the asked fields only', fields.kind === 'array' && JSON.stringify(fields.body[0]) === JSON.stringify({ id: 'a1', studentId: 's1', status: 'PRESENT' }), fields);
check('projectFields without id in record', JSON.stringify(projectFields({ x: 1, y: 2 } as any, ['x'])) === '{"x":1}');

const lim = shapeList(att, parseSyncParams({ limit: '2' }), base);
check('limit returns the newest N, newest first', lim.kind === 'array' && lim.body.map((r: any) => r.id).join() === 'a3,a2', lim);

const ts = new TombstoneStore(Date.parse('2026-05-01T00:00:00Z'));
ts.record('attendance', ['gone1', 'gone2'], Date.parse('2026-05-05T00:00:00Z'));
const since = Date.parse('2026-05-02T00:00:00Z');
const delta = shapeList(att, parseSyncParams({ updatedSince: String(since) }), { ...base, tombstones: ts });
check('delta: changed records only (legacy record without timestamp is not re-sent)', delta.kind === 'delta' && (delta.body as any).records.map((r: any) => r.id).join() === 'a3', delta);
check('delta: deleted ids from tombstones', delta.kind === 'delta' && (delta.body as any).deleted.sort().join() === 'gone1,gone2');
check('delta: serverTime is the request start time', delta.kind === 'delta' && (delta.body as any).serverTime === '2026-05-10T00:00:00.000Z');
const deltaLater = shapeList(att, parseSyncParams({ updatedSince: String(Date.parse('2026-05-06T00:00:00Z')) }), { ...base, tombstones: ts });
check('delta: tombstones older than updatedSince are not repeated', (deltaLater.body as any).deleted.length === 0);
check('delta: 1 second overlap catches a same-second write', (() => { const r = [{ id: 'q', updatedAt: '2026-05-05T00:00:00.500Z' }]; const d: any = shapeList(r, parseSyncParams({ updatedSince: String(Date.parse('2026-05-05T00:00:00.900Z')) }), base); return d.body.records.length === 1; })());

const stale = shapeList(att, parseSyncParams({ updatedSince: String(Date.parse('2026-04-01T00:00:00Z')) }), { ...base, tombstones: ts });
check('delta older than the server memory asks for a full resync', stale.kind === 'delta' && (stale.body as any).fullResync === true && (stale.body as any).records.length === 0, stale);

const small = new TombstoneStore(0, 3);
small.record('c', ['1', '2', '3', '4', '5'], 100);
check('tombstone list trimmed: old moments become incomplete', small.since('c', 50).complete === false);
check('tombstone list trimmed: recent moments stay complete', small.since('c', 100).complete === true);

// ---- ledgers: session filter + the shared "same session" rule
const led = [
  { id: 'l1', academicSession: '2026-2027', updatedAt: day('2026-05-01') },
  { id: 'l2', academicSession: '2025-2026', updatedAt: day('2026-05-01') },
  { id: 'l3', updatedAt: day('2026-05-01') }, // no session = counts everywhere
  { id: 'l4', academicSession: '2026-27', updatedAt: day('2026-05-01') },
];
const sameSession = (a?: string | null, b?: string | null) => String(a ?? '').slice(0, 4) === String(b ?? '').slice(0, 4);
const ledShape = shapeList(led, parseSyncParams({ academicSession: 'current' }), { collection: 'feeLedgers', timeFields: ['updatedAt'], now: 0, sessionOf: (r: any) => r.academicSession, sameSession, currentSession: '2026-2027' });
check('academicSession=current keeps current + session-less records (2026-27 == 2026-2027)', ledShape.kind === 'array' && ledShape.body.map((r: any) => r.id).join() === 'l1,l3,l4', ledShape);
const ledAll = shapeList(led, parseSyncParams({ fields: 'id' }), { collection: 'feeLedgers', timeFields: ['updatedAt'], now: 0 });
check('no session param: every session is kept', (ledAll.body as any[]).length === 4);

check('removedIds', removedIds([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [{ id: 'b' }]).join() === 'a,c');
check('recordMs picks the newest field', recordMs({ createdAt: '2026-01-01', updatedAt: '2026-02-01' }, ['updatedAt', 'createdAt']) === Date.parse('2026-02-01'));
check('recordMs NaN without timestamps', Number.isNaN(recordMs({}, ['updatedAt'])));

console.log(fail === 0 ? '\nALL SYNC-DELTA CHECKS PASSED' : `\n${fail} CHECK(S) FAILED`);
process.exit(fail === 0 ? 0 : 1);
