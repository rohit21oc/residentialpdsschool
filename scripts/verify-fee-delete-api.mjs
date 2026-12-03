// Verifies "Super Admin can delete a monthly fee invoice". DESTRUCTIVE: it deletes one real pending monthly invoice,
// so it only runs on a TEST server: ALLOW_DESTRUCTIVE_TEST=1 JWT_SECRET=... BASE=http://127.0.0.1:3000 node scripts/verify-fee-delete-api.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
if (process.env.ALLOW_DESTRUCTIVE_TEST !== '1') { console.log('Refusing to run: set ALLOW_DESTRUCTIVE_TEST=1 (test server only).'); process.exit(2); }
const jwt = require('jsonwebtoken');
const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const token = jwt.sign({ userId: 'ui-setup', role: 'SUPER_ADMIN', iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const call = async (method, path, body) => { const r = await fetch(BASE + path, { method, headers: H, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const list = async () => { const { json } = await call('GET', '/api/fee-ledgers'); return json.data || json; };

const ledgers = await list();
const isMonthly = (l) => /monthly/i.test(l.feeType || '') && !/admission/i.test(l.feeType || '');
const target = ledgers.find((l) => isMonthly(l) && Number(l.paidAmount || 0) === 0 && l.status !== 'PAID');
const paid = ledgers.find((l) => isMonthly(l) && Number(l.paidAmount || 0) > 0);
const nonMonthly = ledgers.find((l) => /admission/i.test(l.feeType || ''));
assert.ok(target, 'need one unpaid monthly invoice in the test data');

let r = await call('DELETE', `/api/fee-ledgers/${target.id}`, {});
assert.equal(r.status, 400, 'a reason is required'); console.log('ok  no reason -> 400');
r = await call('DELETE', '/api/fee-ledgers/does-not-exist', { reason: 'test reason' });
assert.equal(r.status, 404); console.log('ok  unknown invoice -> 404');
if (paid) { r = await call('DELETE', `/api/fee-ledgers/${paid.id}`, { reason: 'test reason' }); assert.equal(r.status, 409); console.log('ok  invoice with a payment -> 409 (kept)'); assert.ok((await list()).some((l) => l.id === paid.id)); }
if (nonMonthly) { r = await call('DELETE', `/api/fee-ledgers/${nonMonthly.id}`, { reason: 'test reason' }); assert.equal(r.status, 400); console.log('ok  admission / non-monthly bill -> 400 (kept)'); }
r = await call('DELETE', `/api/fee-ledgers/${target.id}`, { reason: 'Extra month due to wrong enrollment date' });
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.ok(!(await list()).some((l) => l.id === target.id), 'deleted invoice is gone from the list');
console.log(`ok  unpaid monthly invoice ${target.id} deleted and gone from the list`);
// a FUTURE month is only removed now (the server answers willRegenerate: true and records no skip)
const nowYM = new Date().getFullYear() * 12 + new Date().getMonth();
const future = (await list()).find((l) => isMonthly(l) && Number(l.paidAmount || 0) === 0 && l.id !== target.id && (() => { const d = new Date(Date.parse(`1 ${l.feeMonth || ''}`)); return Number.isFinite(d.getTime()) && d.getFullYear() * 12 + d.getMonth() > nowYM; })());
if (future) { r = await call('DELETE', `/api/fee-ledgers/${future.id}`, { reason: 'Added by mistake for a future month' }); assert.equal(r.status, 200); assert.equal(r.json.willRegenerate, true); console.log(`ok  future month ${future.feeMonth} deleted, willRegenerate=true`); }
console.log('ALL PASSED (restart the server and confirm the month is NOT created again: the student keeps skippedFeeMonths)');
