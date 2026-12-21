/**
 * HTTP checks of the security hardening against a running LOCAL server (default http://localhost:3000).
 * Replays the original exploits (file read, open diagnostics, open hostel/transport data, SMS webhook injection,
 * spoofed X-Forwarded-For, oversize bodies) and confirms legitimate access still works.
 * Refuses anything but localhost. Optional: start the server with SMS_WEBHOOK_SECRET=s3cret to test the secret.
 */
import fs from 'node:fs';
import jwt from 'jsonwebtoken';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) { console.error('Refusing to run: BASE_URL must be localhost.'); process.exit(2); }
const SECRET = process.env.JWT_SECRET || 'residential_pds_sheohar_jwt_production_secret_key_2026';
const admin = JSON.parse(fs.readFileSync(new URL('../data/adminAccounts.json', import.meta.url), 'utf8')).find((a) => a.role === 'SUPER_ADMIN');
const sign = (o) => jwt.sign(o, SECRET, { expiresIn: '10m' });
const A = sign({ userId: admin.id, role: admin.role });
const PARENT_IDS = ['st-1', 'st-8'];
const P = sign({ userId: 'parent-9876543210', role: 'PARENT', linkedStudentIds: PARENT_IDS });
const T = sign({ userId: 't-1789975305012', role: 'TEACHER', employeeId: 't-1789975305012' });

let fail = 0;
const check = (n, ok, x = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok || !x ? '' : `  -> ${x}`}`); };
const call = async (method, path, token, body, headers = {}) => {
  const r = await fetch(`${BASE}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { s: r.status, j, t, h: r.headers };
};

// ---- 1. arbitrary file read
for (const k of ['data/adminAccounts.json', 'data/students.json', 'package.json', 'server.ts', '.env', 'data/staff.json', 'node_modules/express/package.json']) {
  const r = await call('GET', `/api/files/content?key=${encodeURIComponent(k)}`);
  check(`files/content cannot read ${k}`, !(r.s === 200 && !/svg/.test(r.h.get('content-type') || '')) && !r.t.includes('passwordHash'), `${r.s} ${r.h.get('content-type')}`);
  const m = await call('GET', `/api/mock-r2-storage/download/${k}`);
  check(`mock storage cannot read ${k}`, m.s !== 200 && !m.t.includes('passwordHash'), `${m.s}`);
}
const dot = await call('GET', '/api/files/content?key=school/.env');
check('hidden path segment refused', dot.s === 403);
const logo = await call('GET', '/api/files/content?key=school/school-logo/none.png');
check('a missing school image still gets the branded fallback', logo.s === 200 && /svg/.test(logo.h.get('content-type') || ''));

// ---- 2. diagnostics
for (const p of ['/api/auth/email-diagnostic', '/api/auth/smtp-diagnostic']) {
  check(`${p} needs sign-in`, (await call('GET', `${p}?sendTest=true&to=victim@example.com`)).s === 401);
  check(`${p} refused for a teacher`, (await call('GET', `${p}?sendTest=true&to=victim@example.com`, T)).s === 403);
  check(`${p} refused for a parent`, (await call('POST', p, P, { to: 'victim@example.com' })).s === 403);
}
check('admin may open diagnostics', (await call('GET', '/api/auth/email-diagnostic', A)).s === 200);
check('admin diagnostics refuse an invalid recipient', (await call('GET', '/api/auth/email-diagnostic?sendTest=true&to=%3Cscript%3E', A)).s === 400);

// ---- 3. hostel / transport / rbac
check('hostels need sign-in', (await call('GET', '/api/hostels')).s === 401);
for (const p of ['/api/transport', '/api/transport/dashboard', '/api/transport/vehicles', '/api/transport/routes', '/api/rbac/permissions', '/api/rbac/roles']) {
  check(`${p} needs sign-in`, (await call('GET', p)).s === 401);
  check(`${p} works when signed in`, (await call('GET', p, T)).s === 200);
}
const ha = await call('GET', '/api/hostels', A);
check('admin still receives the full hostel register', ha.s === 200 && Array.isArray(ha.j?.allocations) && ha.j.allocations.length > 0 && Array.isArray(ha.j?.rooms));
const ht = await call('GET', '/api/hostels', T);
check('teacher still receives the hostel register', ht.s === 200 && ht.j?.allocations?.length === ha.j?.allocations?.length);
const hp = await call('GET', '/api/hostels', P);
const expectOwn = (ha.j?.allocations || []).filter((a) => PARENT_IDS.includes(a.studentId)).length;
const ownNames = new Set((ha.j?.allocations || []).filter((a) => PARENT_IDS.includes(a.studentId)).map((a) => a.studentName));
// Names of other students (a different student can share a child's name, so those are left out of the check).
const foreignNames = (ha.j?.allocations || []).filter((a) => !PARENT_IDS.includes(a.studentId)).map((a) => a.studentName).filter((n) => n && !ownNames.has(n));
check('parent receives only own children allocations', hp.s === 200 && hp.j.allocations.length === expectOwn && hp.j.allocations.every((a) => PARENT_IDS.includes(a.studentId)));
check('parent response contains no other student names', hp.s === 200 && foreignNames.every((n) => !hp.t.includes(n)), foreignNames.find((n) => hp.t.includes(n)));
check('parent still sees hostel and room structure', Array.isArray(hp.j?.hostels) && hp.j.hostels.length === ha.j.hostels.length && hp.j.rooms.length === ha.j.rooms.length);

// ---- 4. SMS webhook
const SMS_SECRET = process.env.SMS_WEBHOOK_SECRET;
const hook = (body, headers) => call('POST', `/api/sms/webhook${''}`, null, body, headers);
if (SMS_SECRET) {
  check('sms webhook without secret refused', (await hook({ request_id: 'x', status: 'DELIVERED' })).s === 401);
  check('sms webhook with wrong secret refused', (await hook({ request_id: 'x', status: 'DELIVERED' }, { 'x-webhook-secret': 'nope' })).s === 401);
  const ok = await hook({ request_id: 'unknown-id', status: 'DELIVERED' }, { 'x-webhook-secret': SMS_SECRET });
  // Without MongoDB (local fallback mode) the log lookup itself cannot run, so only authentication is asserted here.
  check('sms webhook with the secret passes authentication', ok.s !== 401 && !('log' in (ok.j || {})), `${ok.s}`);
} else {
  const inj = await hook({ request_id: { $ne: null }, status: 'FAILED' });
  check('sms webhook: operator object cannot select a log', inj.s === 200 && inj.j?.updated === false && !('log' in (inj.j || {})), inj.t);
  const inj2 = await hook({ idempotency_key: { $regex: '.*' }, status: 'FAILED' });
  check('sms webhook: operator object in idempotency_key ignored', inj2.j?.updated === false);
  const noLog = await hook({ request_id: 'does-not-exist', status: 'DELIVERED' });
  check('sms webhook never returns the stored log', !('log' in (noLog.j || {})));
}

// ---- 5. body caps on unauthenticated routes
const big = JSON.stringify({ identifier: 'x', password: 'y'.repeat(200 * 1024) });
for (const p of ['/api/auth/login', '/api/auth/forgot-password', '/api/auth/reset-password', '/api/public/enquiry']) {
  check(`${p} rejects a 200 KB body`, (await call('POST', p, null, big)).s === 413);
}
const bigAuthed = await call('POST', '/api/audit-logs', A, JSON.stringify({ action: 'X', entity: 'Y', details: 'z'.repeat(200 * 1024) }));
check('authenticated routes keep the large body limit', bigAuthed.s !== 413, `${bigAuthed.s}`);
const badJson = await call('POST', '/api/auth/login', null, '{nope');
check('malformed JSON is a clean 400 JSON error', badJson.s === 400 && badJson.j?.success === false && !/at |node_modules/.test(badJson.t));

// ---- 6. headers
const hh = await call('GET', '/api/health');
check('nosniff header present', hh.h.get('x-content-type-options') === 'nosniff');
check('referrer policy present', !!hh.h.get('referrer-policy'));
check('X-Powered-By removed', !hh.h.get('x-powered-by'));
const page = await call('GET', '/', null, undefined, { Accept: 'text/html' });
check('pages are not frameable by other sites', page.h.get('x-frame-options') === 'SAMEORIGIN');

// ---- 7. SSE origin
const sse = async (origin) => { const c = new AbortController(); const r = await fetch(`${BASE}/api/realtime/events`, { headers: origin ? { Origin: origin } : {}, signal: c.signal }); const h = { s: r.status, o: r.headers.get('access-control-allow-origin') }; c.abort(); return h; };
const evil = await sse('https://evil.example');
check('SSE does not reflect an unknown origin', evil.s === 200 && !evil.o, JSON.stringify(evil));
const good = await sse('https://residentialpdsschool.in');
check('SSE allows the school site origin', good.o === 'https://residentialpdsschool.in');

// ---- 8. rate limits cannot be dodged with a forged first X-Forwarded-For hop
let limitedByAccount = 0;
for (let i = 0; i < 14; i++) {
  const r = await call('POST', '/api/auth/forgot-password', null, { identifier: 'flood-target@example.com' }, { 'X-Forwarded-For': `10.0.${i}.${i}` });
  if (r.s === 429) limitedByAccount++;
}
check('reset emails for one account are limited even with a different IP each time', limitedByAccount >= 3, `${limitedByAccount} limited of 14`);
let limitedByIp = 0;
for (let i = 0; i < 26; i++) {
  const r = await call('POST', '/api/auth/forgot-password', null, { identifier: `person${i}@example.com` }, { 'X-Forwarded-For': `1.2.3.${i}, 203.0.113.9` });
  if (r.s === 429) limitedByIp++;
}
check('per-IP limit keys on the trusted (last) hop, not a forged first hop', limitedByIp >= 4, `${limitedByIp} limited of 26`);
let tokenLimited = 0;
for (let i = 0; i < 36; i++) {
  const r = await call('GET', `/api/auth/verify-reset-token?token=guess${i}`, null, undefined, { 'X-Forwarded-For': '198.51.100.7' });
  if (r.s === 429) tokenLimited++;
}
check('reset-token checks are rate limited', tokenLimited >= 3, `${tokenLimited} limited of 36`);

console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll API security checks passed.');
process.exit(fail ? 1 : 0);
