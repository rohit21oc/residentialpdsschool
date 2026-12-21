/**
 * Unit checks for the security hardening modules (no server, no database).
 * Run: npm run verify:security-hardening
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { resolveConfinedStoragePath } from '../server/services/localFileGuard.ts';
import { PUBLIC_DEFAULT_JWT_SECRET, resolveJwtSecret, isProductionRuntime, timingSafeEqualStr } from '../server/services/secretPolicy.ts';
import { databaseOfflineHandler, finalErrorHandler } from '../server/services/errorHandlers.ts';
import { familyStudentScope, scopeHostelPayload } from '../server/services/hostelScope.ts';
import { SmsService } from '../server/services/smsService.ts';

let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !extra ? '' : `  -> ${extra}`}`);
};

// ---- file confinement (a throw-away app root)
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pds-guard-'));
fs.mkdirSync(path.join(root, 'data', 'storage', 'school', 'photos'), { recursive: true });
fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, '.env'), 'JWT_SECRET=x');
fs.writeFileSync(path.join(root, 'package.json'), '{}');
fs.writeFileSync(path.join(root, 'server.ts'), '//');
fs.writeFileSync(path.join(root, 'data', 'adminAccounts.json'), '[]');
fs.writeFileSync(path.join(root, 'data', 'storage', 'school', 'photos', 'a.png'), 'png');
fs.writeFileSync(path.join(root, 'data', 'storage', '.hidden'), 'h');
fs.writeFileSync(path.join(root, 'public', 'sw.js'), 'js');
fs.writeFileSync(path.join(os.tmpdir(), 'pds-outside.txt'), 'outside');
try { fs.symlinkSync(path.join(os.tmpdir(), 'pds-outside.txt'), path.join(root, 'data', 'storage', 'link.txt')); } catch {}
const g = (k: unknown) => resolveConfinedStoragePath(k, root);
check('stored upload resolves', !!g('school/photos/a.png'));
check('leading slash is tolerated', !!g('/school/photos/a.png'));
check('public file resolves', !!g('sw.js'));
for (const bad of ['.env', 'package.json', 'server.ts', 'data/adminAccounts.json', 'data/storage/school/photos/a.png/../../../../.env', '../.env', 'school/../../.env', '%2e%2e/.env', '.hidden', 'school/.x', '', '/', 'a\\b', 'x\0y', 'link.txt', 'school']) {
  check(`rejects ${JSON.stringify(bad)}`, g(bad) === null);
}
check('non-string key rejected', g({ a: 1 }) === null && g(undefined) === null);

// ---- JWT secret policy
const prod = (env: any) => resolveJwtSecret(env, true);
check('dev uses the public default', resolveJwtSecret({}, false).secret === PUBLIC_DEFAULT_JWT_SECRET);
check('configured secret is used in production', prod({ JWT_SECRET: 'a'.repeat(40) }).secret === 'a'.repeat(40) && prod({ JWT_SECRET: 'a'.repeat(40) }).source === 'env');
const noSecret = prod({ MONGODB_URI: 'mongodb://u:p@h/db' });
check('production without JWT_SECRET never uses the public default', noSecret.secret !== PUBLIC_DEFAULT_JWT_SECRET && noSecret.source === 'derived' && !!noSecret.warning);
check('derived secret is stable across restarts', noSecret.secret === prod({ MONGODB_URI: 'mongodb://u:p@h/db' }).secret);
check('production with the public default treated as unset', prod({ JWT_SECRET: PUBLIC_DEFAULT_JWT_SECRET, MONGODB_URI: 'x' }).secret !== PUBLIC_DEFAULT_JWT_SECRET);
const rnd = prod({});
check('no secret and no database: random private secret', rnd.source === 'random' && rnd.secret !== PUBLIC_DEFAULT_JWT_SECRET && rnd.secret !== prod({}).secret);
check('short production secret is flagged', !!prod({ JWT_SECRET: 'short' }).warning);
check('production runtime detection', isProductionRuntime({ NODE_ENV: 'production' } as any) && isProductionRuntime({} as any, '/app/dist/server.cjs') && !isProductionRuntime({} as any, '/repo/server.ts'));
check('timingSafeEqualStr', timingSafeEqualStr('abc', 'abc') && !timingSafeEqualStr('abc', 'abd') && !timingSafeEqualStr('abc', 'abcd') && !timingSafeEqualStr(undefined, 'x'));

// ---- hostel scoping
const payload: any = {
  rooms: [{ id: 'r1', beds: [{ bedNumber: 'A', status: 'OCCUPIED', allocatedStudentId: 's1', allocatedStudentName: 'Mine', allocatedAdmissionNo: '1001' }, { bedNumber: 'B', status: 'OCCUPIED', allocatedStudentId: 's2', allocatedStudentName: 'Other', allocatedAdmissionNo: '1002' }, { bedNumber: 'C', status: 'AVAILABLE' }] }],
  allocations: [{ studentId: 's1', studentName: 'Mine', admissionNumber: '1001' }, { studentId: 's2', studentName: 'Other', admissionNumber: '1002' }],
  studentsWithoutBed: [{ id: 's2', name: 'Other', admissionNumber: '1002' }],
  hostels: [{ id: 'h1' }],
};
check('staff are not scoped', familyStudentScope({ role: 'TEACHER' }, {}) === null && familyStudentScope({ role: 'SUPER_ADMIN' }, {}) === null);
const parent = familyStudentScope({ role: 'PARENT' }, { linkedStudentIds: ['s1'] })!;
const scoped: any = scopeHostelPayload(payload, parent);
check('parent sees only own allocation', scoped.allocations.length === 1 && scoped.allocations[0].studentId === 's1');
check('other student removed from beds', JSON.stringify(scoped).includes('Other') === false && scoped.rooms[0].beds[1].allocatedStudentId === undefined && scoped.rooms[0].beds[1].status === 'OCCUPIED');
check('own bed and empty bed kept', scoped.rooms[0].beds[0].allocatedStudentName === 'Mine' && scoped.rooms[0].beds[2].status === 'AVAILABLE');
check('other student without bed removed', scoped.studentsWithoutBed.length === 0);
check('parent matched by admission number too', (scopeHostelPayload(payload, new Set(['1002'])) as any).allocations.length === 1);
const student = familyStudentScope({ role: 'STUDENT', id: 's2' }, { studentId: 's2' })!;
check('student sees only self', (scopeHostelPayload(payload, student) as any).allocations.length === 1);
check('parent with no children sees nothing', (scopeHostelPayload(payload, new Set()) as any).allocations.length === 0);
check('input payload is not mutated', payload.allocations.length === 2 && payload.rooms[0].beds[1].allocatedStudentName === 'Other');

// ---- SMS webhook ids: objects never reach the filter
const sms: any = new (SmsService as any)();
const objRes = await sms.handleDlrWebhook({ request_id: { $ne: null }, status: 'FAILED' });
check('operator object as request_id is ignored', objRes.updated === false && objRes.log === null);
const objRes2 = await sms.handleDlrWebhook({ idempotency_key: { $regex: '.*' }, status: 'FAILED' });
check('operator object as idempotency_key is ignored', objRes2.updated === false && objRes2.log === null);

// ---- error handlers over real HTTP
const app = express();
app.use(express.json({ limit: '1kb' }));
app.get('/db', (_q, _r, next) => next(Object.assign(new Error('x'), { name: 'MongoNetworkError' })));
app.get('/boom', (_q, _r, next) => next(new Error('secret internal detail /srv/app.ts:42')));
app.post('/echo', (q, r) => r.json({ ok: true }));
app.use(databaseOfflineHandler);
app.use(finalErrorHandler);
const srv = http.createServer(app);
await new Promise<void>((r) => srv.listen(0, r));
const base = `http://127.0.0.1:${(srv.address() as any).port}`;
let r = await fetch(`${base}/db`);
let j: any = await r.json();
check('database outage on GET is a 503, not an empty 200', r.status === 503 && j.code === 'DB_UNAVAILABLE' && r.headers.get('retry-after') === '5');
r = await fetch(`${base}/boom`);
j = await r.json();
check('unhandled error is JSON 500 without internals', r.status === 500 && j.success === false && !JSON.stringify(j).includes('secret internal'));
r = await fetch(`${base}/echo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
check('invalid JSON is 400', r.status === 400);
r = await fetch(`${base}/echo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 'x'.repeat(5000) }) });
check('oversized body is 413', r.status === 413);
srv.close();

fs.rmSync(root, { recursive: true, force: true });
fs.rmSync(path.join(os.tmpdir(), 'pds-outside.txt'), { force: true });
console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll security hardening checks passed.');
process.exit(fail ? 1 : 0);
