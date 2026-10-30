/**
 * Razorpay payment security: the 15 required scenarios (and a few more) against a running LOCAL server and a
 * FAKE Razorpay started by this script. Nothing reaches the real Razorpay.
 *
 *   RAZORPAY_KEY_ID=rzp_test_fake RAZORPAY_KEY_SECRET=testsecret123 RAZORPAY_WEBHOOK_SECRET=whsecret123 \
 *   RAZORPAY_TEST_API_URL=http://127.0.0.1:4599 env -u MONGODB_URI NODE_ENV=production npx tsx server.ts
 *   node scripts/verify-razorpay-payment-security.mjs
 *
 * Uses the dev data in data/*.json. Restore it afterwards:  git checkout -- data; git clean -fdq data
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';
import { startFakeRazorpay } from './lib/fakeRazorpay.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) { console.error('Refusing to run: BASE_URL must be localhost.'); process.exit(2); }
const S = process.env.JWT_SECRET || 'residential_pds_sheohar_jwt_production_secret_key_2026';
const KEY_SECRET = process.env.RZP_KEY_SECRET || 'testsecret123';
const WH_SECRET = process.env.RZP_WEBHOOK_SECRET || 'whsecret123';
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));

const admin = read('adminAccounts.json').find((a) => a.role === 'SUPER_ADMIN');
const parents = read('parentAccounts.json');
const parentA = parents.find((p) => p.id === 'parent-9876543210');
const parentB = parents.find((p) => p.id === 'parent-9879998877');
const tok = (id, role) => jwt.sign({ userId: id, role }, S, { expiresIn: '30m' });
const T = { admin: tok(admin.id, admin.role), pa: tok(parentA.id, 'PARENT'), pb: tok(parentB.id, 'PARENT') };
const KID_A = 'st-1';
const KID_B = 'st-sync-1791205503669';

let fail = 0;
let scenario = '';
const results = [];
const check = (n, ok, x = '') => {
  if (!ok) fail++;
  results.push({ scenario, n, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok || !x ? '' : `  → ${x}`}`);
};
const section = (s) => { scenario = s; console.log(`\n=== ${s} ===`); };
const call = async (method, p, token, body) => {
  const r = await fetch(`${BASE}${p}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  return { s: r.status, j, text };
};
const fakeRzp = await startFakeRazorpay({ port: Number(process.env.FAKE_PORT || 4599), keySecret: KEY_SECRET });
const verifyBody = (c, extra = {}) => ({ razorpay_order_id: c.payment.order_id, razorpay_payment_id: c.payment.id, razorpay_signature: c.signature, ...extra });
let evtSeq = 0;
const webhook = async (event, payment, { secret = WH_SECRET, eventId = `evt_T${++evtSeq}_${Date.now()}`, order } = {}) => {
  const raw = JSON.stringify({ entity: 'event', event, payload: { payment: { entity: payment }, ...(order ? { order: { entity: order } } : {}) }, created_at: Math.floor(Date.now() / 1000) });
  const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const r = await fetch(`${BASE}/api/payments/razorpay/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig, 'x-razorpay-event-id': eventId }, body: raw });
  return { s: r.status, j: await r.json().catch(() => null), eventId };
};
const pendingOf = (l) => (l.pendingAmount !== undefined && l.pendingAmount !== null ? Math.max(0, Number(l.pendingAmount)) : Math.max(0, Number(l.total ?? l.amount ?? 0) - Number(l.paidAmount || 0)));
const ledgers = async (token, sid) => (await call('GET', `/api/fee-ledgers?studentId=${encodeURIComponent(sid)}`, token)).j || [];
const ledger = async (token, sid, id) => (await ledgers(token, sid)).find((l) => l.id === id);
const paymentsFor = async (token, sid) => (await call('GET', `/api/fees/payments?studentId=${sid}`, token)).j || [];
const recordsOf = async (token, sid, paymentId) => (await paymentsFor(token, sid)).filter((p) => p.razorpayPaymentId === paymentId);
const order = async (token, body) => call('POST', '/api/payments/razorpay/create-order', token, body);
const status = async (token, orderId, q = '') => call('GET', `/api/payments/razorpay/orders/${orderId}${q}`, token);
const same = (a, b) => a && b && a.status === b.status && pendingOf(a) === pendingOf(b) && Number(a.paidAmount || 0) === Number(b.paidAmount || 0);

try {
  const openA = (await ledgers(T.pa, KID_A)).filter((l) => pendingOf(l) > 0);
  const openB = (await ledgers(T.pb, KID_B)).filter((l) => pendingOf(l) > 0);
  check('Test data: parent A\'s child has 5+ unpaid bills, parent B\'s child 3+', openA.length >= 5 && openB.length >= 3, `${openA.length} / ${openB.length}`);
  const [a1, a2, a3, a4, a5] = openA;
  const [b1, b2, b3] = openB;
  const recordsBefore = read('feePayments.json').length;

  // ------------------------------------------------------------------------------------------------
  section('2. Failed payment → fee remains UNPAID');
  let r = await order(T.pa, { ledgerId: a1.id, studentId: KID_A });
  check('Order created; the fee is still unpaid and the order is INITIATED', r.s === 200 && r.j.paymentStatus === 'INITIATED' && same(await ledger(T.pa, KID_A, a1.id), a1), JSON.stringify(r.j).slice(0, 200));
  const oFail = r.j.orderId;
  const failed = fakeRzp.pay(oFail, { status: 'failed' });
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(failed));
  check('Verifying a FAILED payment (even with a valid signature) is refused', r.s === 400 && r.j?.paymentStatus === 'FAILED', `${r.s} ${JSON.stringify(r.j).slice(0, 200)}`);
  r = await call('POST', `/api/payments/razorpay/orders/${oFail}/cancel`, T.pa, { reason: 'failed' });
  check('Server status is FAILED', r.s === 200 && r.j.paymentStatus === 'FAILED' && r.j.status === 'created', JSON.stringify(r.j).slice(0, 200));
  const wf = await webhook('payment.failed', failed.payment);
  check('payment.failed webhook is accepted and changes nothing else', wf.s === 200 && wf.j?.outcome === 'failed', JSON.stringify(wf.j));
  check('The bill is unchanged (still unpaid)', same(await ledger(T.pa, KID_A, a1.id), a1));

  // ------------------------------------------------------------------------------------------------
  section('3. Cancel checkout → fee remains UNPAID');
  r = await order(T.pa, { ledgerId: a1.id, studentId: KID_A });
  check('A failed order is not reused; a fresh order is created', r.s === 200 && r.j.orderId !== oFail && !r.j.isReused, JSON.stringify(r.j).slice(0, 160));
  const oCancel = r.j.orderId;
  r = await call('POST', `/api/payments/razorpay/orders/${oCancel}/cancel`, T.pa, { reason: 'dismissed' });
  check('Closing checkout makes the order CANCELLED (gateway checked first: nothing captured)', r.s === 200 && r.j.paymentStatus === 'CANCELLED', JSON.stringify(r.j).slice(0, 200));
  r = await call('POST', `/api/payments/razorpay/orders/${oCancel}/cancel`, T.pb, { reason: 'dismissed' });
  check('Another parent cannot touch this order', r.s === 403, r.s);
  check('The bill is unchanged (still unpaid)', same(await ledger(T.pa, KID_A, a1.id), a1));

  // ------------------------------------------------------------------------------------------------
  section('4. Close browser during payment → no false PAID');
  r = await order(T.pa, { ledgerId: a1.id, studentId: KID_A });
  const oClosed = r.j.orderId;
  check('A new order is INITIATED', r.s === 200 && r.j.paymentStatus === 'INITIATED');
  // the tab is closed: no verify, no cancel. Later the parent opens Fees again:
  r = await call('GET', `/api/payments/razorpay/orders?studentId=${KID_A}`, T.pa);
  const listed = r.j?.orders?.find((o) => o.orderId === oClosed);
  check('Reopening Fees shows the order as not completed (INITIATED), never paid', r.s === 200 && listed?.paymentStatus === 'INITIATED' && listed.status === 'created' && !listed.receiptNumber, JSON.stringify(listed));
  check('The bill is unchanged (still unpaid)', same(await ledger(T.pa, KID_A, a1.id), a1));

  // ------------------------------------------------------------------------------------------------
  section('5. Close mobile app during payment → no false PAID');
  r = await order(T.pa, { ledgerId: a1.id, studentId: KID_A });
  check('The app gets the same open order back (no duplicate orders) and a short-lived checkout token', r.s === 200 && r.j.orderId === oClosed && r.j.isReused === true && typeof r.j.checkoutToken === 'string', JSON.stringify(r.j).slice(0, 160));
  const ct = r.j.checkoutToken;
  let page = await fetch(`${BASE}/api/payments/razorpay/checkout-page?orderId=${oClosed}&ct=${encodeURIComponent(ct)}&amount=100`);
  let html = await page.text();
  check('Hosted checkout page uses the SERVER amount (₹2,250), not the ₹1 in the URL, and contains no login token', page.status === 200 && html.includes(`amount: ${Math.round(pendingOf(a1) * 100)},`) && !html.includes(T.pa), `${page.status}`);
  page = await fetch(`${BASE}/api/payments/razorpay/checkout-page?orderId=${oClosed}&ct=forged`);
  check('A forged checkout token is refused', page.status === 400, page.status);
  r = await call('GET', `/api/payments/razorpay/status/${oClosed}`, T.pa);
  check('App killed before paying: the status the old app reads is "created", not "paid"', r.s === 200 && r.j.status === 'created' && r.j.paymentStatus === 'INITIATED', JSON.stringify(r.j).slice(0, 160));
  // the parent paid, the bank has only AUTHORISED it, and the app was closed
  const auth = fakeRzp.pay(oClosed, { status: 'authorized' });
  r = await call('GET', `/api/payments/razorpay/status/${oClosed}`, T.pa);
  check('Authorised-but-not-captured → PENDING ("attempted"), still not paid', r.s === 200 && r.j.paymentStatus === 'PENDING' && r.j.status === 'attempted', JSON.stringify(r.j).slice(0, 160));
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(auth));
  check('Verify with an authorised (not captured) payment → 202 pending, nothing booked', r.s === 202 && r.j.paymentStatus === 'PENDING', `${r.s} ${JSON.stringify(r.j).slice(0, 160)}`);
  const wa = await webhook('payment.authorized', auth.payment);
  check('payment.authorized webhook does NOT clear the fee', wa.s === 200 && wa.j?.outcome === 'pending' && same(await ledger(T.pa, KID_A, a1.id), a1), JSON.stringify(wa.j));
  r = await order(T.pa, { ledgerId: a1.id, studentId: KID_A });
  check('While a payment is pending, a second payment for the same bill is blocked (no double payment)', r.s === 409 && r.j.pendingOrderId === oClosed, `${r.s} ${JSON.stringify(r.j)}`);
  r = await order(T.pa, { studentId: KID_A, payAll: true });
  check('…and "pay full" (which includes that bill) is blocked too', r.s === 409, `${r.s} ${JSON.stringify(r.j)}`);
  fakeRzp.capturePayment(auth.payment.id); // the bank completes it later
  r = await call('GET', `/api/payments/razorpay/orders/${oClosed}`, T.pa);
  check('When the bank captures it, reopening the app reconciles it → SUCCESS with a receipt', r.s === 200 && r.j.paymentStatus === 'SUCCESS' && r.j.status === 'paid' && /^REC-/.test(r.j.receiptNumber || ''), JSON.stringify(r.j).slice(0, 200));
  const a1After = await ledger(T.pa, KID_A, a1.id);
  check('Only now is the bill PAID', a1After.status === 'PAID' && pendingOf(a1After) === 0);

  // ------------------------------------------------------------------------------------------------
  section('6. Invalid signature → reject');
  r = await order(T.pa, { ledgerId: a2.id, studentId: KID_A });
  const o2 = r.j.orderId;
  const good2 = fakeRzp.pay(o2, { status: 'captured', amount: 100 }); // used for the wrong-amount case below
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, { ...verifyBody(good2), razorpay_signature: 'f'.repeat(64) });
  check('A wrong HMAC signature is refused', r.s === 400 && /signature/i.test(r.j?.error || ''), `${r.s} ${r.j?.error}`);
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, { ...verifyBody(good2), razorpay_signature: 'short' });
  check('A malformed signature is refused (no crash)', r.s === 400, r.s);
  check('The bill is unchanged', same(await ledger(T.pa, KID_A, a2.id), a2));

  // ------------------------------------------------------------------------------------------------
  section('7. Wrong amount → reject');
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(good2));
  check('A captured payment of ₹1 on a ₹2,250 order is refused (amount mismatch)', r.s === 400 && r.j?.code === 'AMOUNT_MISMATCH', `${r.s} ${JSON.stringify(r.j).slice(0, 200)}`);
  const ww = await webhook('payment.captured', good2.payment);
  check('…the same payment via webhook is also refused', ww.s === 200 && /AMOUNT_MISMATCH/.test(ww.j?.outcome || ''), JSON.stringify(ww.j));
  const wrongCur = fakeRzp.pay(o2, { status: 'captured', currency: 'USD' });
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(wrongCur));
  check('A payment in another currency is refused', r.s === 400 && r.j?.code === 'CURRENCY_MISMATCH', `${r.s} ${r.j?.code}`);
  check('The bill is unchanged', same(await ledger(T.pa, KID_A, a2.id), a2));

  // ------------------------------------------------------------------------------------------------
  section('8. Wrong order ID → reject');
  r = await order(T.pa, { ledgerId: a3.id, studentId: KID_A });
  const o3 = r.j.orderId;
  const sigForOther = fakeRzp.sign(o3, good2.payment.id); // a payment of order o2 presented as o3
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, { razorpay_order_id: o3, razorpay_payment_id: good2.payment.id, razorpay_signature: sigForOther });
  check('A payment that belongs to another order is refused', r.s === 400 && /mismatch/i.test(r.j?.error || ''), `${r.s} ${r.j?.error}`);
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, { razorpay_order_id: 'order_NOTOURS123', razorpay_payment_id: 'pay_X', razorpay_signature: fakeRzp.sign('order_NOTOURS123', 'pay_X') });
  check('An order this school never created is refused', r.s === 404, `${r.s} ${r.j?.error}`);
  check('The bill is unchanged', same(await ledger(T.pa, KID_A, a3.id), a3));

  // ------------------------------------------------------------------------------------------------
  section('9. Fake frontend success callback → reject');
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, { razorpay_order_id: o3, razorpay_payment_id: 'pay_FAKE123', razorpay_signature: crypto.randomBytes(32).toString('hex'), status: 'captured', success: true, amount: pendingOf(a3) });
  check('A made-up "success" with a random signature is refused', r.s === 400, `${r.s} ${r.j?.error}`);
  r = await call('POST', `/api/fee-ledgers/${a3.id}/collect`, T.pa, { paidAmount: pendingOf(a3), paymentMethod: 'ONLINE' });
  check('A parent cannot mark a bill paid through the counter API', r.s === 403, r.s);
  r = await call('POST', '/api/fees/payments', T.pa, { studentId: KID_A, amount: pendingOf(a3), paymentMethod: 'ONLINE' });
  check('A parent cannot create a payment record directly', r.s === 403, r.s);
  r = await call('PUT', `/api/fee-ledgers/${a3.id}`, T.pa, { status: 'PAID', pendingAmount: 0 });
  check('A parent cannot edit a bill to PAID', r.s === 403, r.s);
  check('The bill is unchanged', same(await ledger(T.pa, KID_A, a3.id), a3));

  // ------------------------------------------------------------------------------------------------
  section('1. Successful payment → fee marked PAID');
  const c3 = fakeRzp.pay(o3);
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(c3, { ledgerId: b1.id, studentId: KID_B, payAll: true }));
  check('Verified: SUCCESS with one receipt', r.s === 200 && r.j.success && r.j.paymentStatus === 'SUCCESS' && /^REC-/.test(r.j.receiptNumber || ''), `${r.s} ${JSON.stringify(r.j).slice(0, 200)}`);
  const a3After = await ledger(T.pa, KID_A, a3.id);
  check('The bill the ORDER was for is PAID', a3After.status === 'PAID' && pendingOf(a3After) === 0 && a3After.receiptNumber === r.j.receiptNumber, JSON.stringify([a3After.status, a3After.pendingAmount]));
  check('The bill named in the request body (another family\'s child) was NOT touched', same(await ledger(T.pb, KID_B, b1.id), b1));
  const rec3 = (await recordsOf(T.pa, KID_A, c3.payment.id))[0];
  check('Receipt: online, gateway ids, full amount, status SUCCESS', rec3 && rec3.amount === pendingOf(a3) && rec3.razorpayOrderId === o3 && rec3.status === 'SUCCESS', JSON.stringify(rec3).slice(0, 200));

  // ------------------------------------------------------------------------------------------------
  section('11. Duplicate verification request → no duplicate collection');
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(c3));
  check('Second verify is a replay with the same receipt', r.s === 200 && r.j.isIdempotentReplay === true && r.j.receiptNumber === rec3.receiptNumber, `${r.s} ${JSON.stringify(r.j).slice(0, 160)}`);
  check('Exactly one payment record', (await recordsOf(T.pa, KID_A, c3.payment.id)).length === 1);
  check('The bill was not paid twice', Number((await ledger(T.pa, KID_A, a3.id)).paidAmount) === Number(a3After.paidAmount));

  // ------------------------------------------------------------------------------------------------
  section('13. Partial payment → correct outstanding balance');
  r = await order(T.pa, { ledgerId: a4.id, studentId: KID_A, amount: 1000 });
  check('An order for part of a bill (₹1,000 of ₹2,250) is allowed', r.s === 200 && r.j.amountPaise === 100000, JSON.stringify(r.j).slice(0, 160));
  r = await order(T.pa, { ledgerId: a4.id, studentId: KID_A, amount: pendingOf(a4) + 1 });
  check('…but never more than what is owed', r.s === 400, r.s);
  const part = fakeRzp.pay((await order(T.pa, { ledgerId: a4.id, studentId: KID_A, amount: 1000 })).j.orderId);
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(part));
  let a4After = await ledger(T.pa, KID_A, a4.id);
  check('After ₹1,000 the bill is PARTIAL with ₹1,250 outstanding', r.s === 200 && a4After.status === 'PARTIAL' && pendingOf(a4After) === pendingOf(a4) - 1000, JSON.stringify([r.s, a4After.status, a4After.pendingAmount]));
  r = await order(T.pa, { ledgerId: a4.id, studentId: KID_A });
  check('The next order is for exactly the remaining ₹1,250', r.s === 200 && r.j.amountPaise === Math.round((pendingOf(a4) - 1000) * 100), JSON.stringify(r.j).slice(0, 120));
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(fakeRzp.pay(r.j.orderId)));
  a4After = await ledger(T.pa, KID_A, a4.id);
  check('Paying the rest makes it PAID; total collected equals the bill, never more', r.s === 200 && a4After.status === 'PAID' && pendingOf(a4After) === 0 && Number(a4After.paidAmount) === Number(a4.paidAmount || 0) + pendingOf(a4), JSON.stringify([a4After.status, a4After.paidAmount]));

  // ------------------------------------------------------------------------------------------------
  section('15. Payment captured but frontend callback lost → webhook updates the fee');
  r = await order(T.pb, { ledgerId: b1.id, studentId: KID_B });
  const ob1 = r.j.orderId;
  const cb1 = fakeRzp.pay(ob1);
  let w = await webhook('payment.captured', { ...cb1.payment, notes: { ledgerId: b2.id, studentId: KID_A } }, { eventId: 'evt_dup_test_1' });
  check('Signed payment.captured webhook books it (payment notes set by the browser are ignored)', w.s === 200 && w.j.outcome === 'settled' && /^REC-/.test(w.j.receiptNumber || ''), JSON.stringify(w.j));
  const b1After = await ledger(T.pb, KID_B, b1.id);
  check('The order\'s bill is PAID; the bill named in the payment notes is untouched', b1After.status === 'PAID' && same(await ledger(T.pb, KID_B, b2.id), b2));
  r = await call('POST', '/api/payments/razorpay/verify', T.pb, verifyBody(cb1));
  check('The late browser callback returns the same receipt', r.s === 200 && r.j.isIdempotentReplay && r.j.receiptNumber === w.j.receiptNumber, `${r.s} ${JSON.stringify(r.j).slice(0, 120)}`);

  // ------------------------------------------------------------------------------------------------
  section('10. Duplicate webhook → no duplicate collection');
  w = await webhook('payment.captured', { ...cb1.payment, notes: { ledgerId: b2.id, studentId: KID_A } }, { eventId: 'evt_dup_test_1' });
  check('Same event id again → "already processed"', w.s === 200 && /already/i.test(w.j?.message || ''), JSON.stringify(w.j));
  w = await webhook('order.paid', cb1.payment, { order: fakeRzp.orders.get(ob1) });
  check('order.paid for the same payment (new event id) → replay, nothing new', w.s === 200 && w.j.outcome === 'replay', JSON.stringify(w.j));
  check('Exactly one payment record and the bill paid once', (await recordsOf(T.pb, KID_B, cb1.payment.id)).length === 1 && Number((await ledger(T.pb, KID_B, b1.id)).paidAmount) === Number(b1After.paidAmount));
  w = await webhook('payment.captured', cb1.payment, { secret: 'not-the-secret' });
  check('A webhook with a wrong signature is rejected', w.s === 400);
  const unsigned = await fetch(`${BASE}/api/payments/razorpay/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: cb1.payment } } }) });
  check('An unsigned webhook is rejected', unsigned.status === 400);

  // ------------------------------------------------------------------------------------------------
  section('12. Simultaneous webhook and verification → exactly one fee collection');
  r = await order(T.pb, { ledgerId: b2.id, studentId: KID_B });
  const cb2 = fakeRzp.pay(r.j.orderId);
  const burst = await Promise.all([
    webhook('payment.captured', cb2.payment),
    call('POST', '/api/payments/razorpay/verify', T.pb, verifyBody(cb2)),
    call('POST', '/api/payments/razorpay/verify', T.pb, verifyBody(cb2)),
    webhook('order.paid', cb2.payment, { order: fakeRzp.orders.get(cb2.payment.order_id) }),
    call('GET', `/api/payments/razorpay/orders/${cb2.payment.order_id}?refresh=1`, T.pb),
  ]);
  const receipts = new Set([burst[0].j?.receiptNumber, burst[1].j?.receiptNumber, burst[2].j?.receiptNumber, burst[3].j?.receiptNumber, burst[4].j?.receiptNumber].filter(Boolean));
  check('All five concurrent calls agree on ONE receipt', receipts.size === 1, JSON.stringify([...receipts]));
  check('Exactly one payment record', (await recordsOf(T.pb, KID_B, cb2.payment.id)).length === 1);
  const b2After = await ledger(T.pb, KID_B, b2.id);
  check('The bill was collected exactly once', b2After.status === 'PAID' && Number(b2After.paidAmount) === Number(b2.paidAmount || 0) + pendingOf(b2), JSON.stringify([b2After.paidAmount, b2.paidAmount, pendingOf(b2)]));

  // ------------------------------------------------------------------------------------------------
  section('14. Network interruption → correct reconciliation');
  r = await order(T.pb, { ledgerId: b3.id, studentId: KID_B });
  const ob3 = r.j.orderId;
  const cb3 = fakeRzp.pay(ob3); // captured at Razorpay; the browser never reached our server and no webhook came
  check('Before reconciliation the bill is still unpaid (nothing was trusted)', same(await ledger(T.pb, KID_B, b3.id), b3));
  r = await call('GET', `/api/payments/razorpay/orders?studentId=${KID_B}`, T.pb);
  const rb3 = r.j?.orders?.find((o) => o.orderId === ob3);
  check('Reopening Fees reconciles with Razorpay → SUCCESS with a receipt', r.s === 200 && rb3?.paymentStatus === 'SUCCESS' && /^REC-/.test(rb3.receiptNumber || ''), JSON.stringify(rb3).slice(0, 200));
  check('The bill is PAID once', (await ledger(T.pb, KID_B, b3.id)).status === 'PAID' && (await recordsOf(T.pb, KID_B, cb3.payment.id)).length === 1);
  r = await call('GET', `/api/payments/razorpay/orders?studentId=${KID_B}`, T.pa);
  check('Parent A cannot list parent B\'s payments', r.s === 403, r.s);

  // ------------------------------------------------------------------------------------------------
  section('Extra: authorised → captured via webhooks, then refund');
  r = await order(T.pa, { ledgerId: a5.id, studentId: KID_A });
  const o5 = r.j.orderId;
  const p5 = fakeRzp.pay(o5, { status: 'authorized' });
  w = await webhook('payment.authorized', p5.payment);
  check('payment.authorized → PENDING, bill unchanged', w.j?.outcome === 'pending' && same(await ledger(T.pa, KID_A, a5.id), a5));
  w = await webhook('payment.captured', fakeRzp.capturePayment(p5.payment.id));
  check('payment.captured → SUCCESS, bill PAID', w.j?.outcome === 'settled' && (await ledger(T.pa, KID_A, a5.id)).status === 'PAID', JSON.stringify(w.j));
  w = await webhook('refund.processed', fakeRzp.refund(p5.payment.id));
  r = await status(T.pa, o5);
  check('A refund marks the order REFUNDED; the paid receipt is kept (history is never silently changed)', w.j?.outcome === 'refunded' && r.j.paymentStatus === 'REFUNDED' && (await recordsOf(T.pa, KID_A, p5.payment.id)).length === 1, JSON.stringify([w.j, r.j.paymentStatus]));
  w = await webhook('payment.captured', { ...fakeRzp.pay(o5).payment });
  check('A second capture on an already settled order is not booked again', w.j?.outcome === 'rejected: ALREADY_SETTLED', JSON.stringify(w.j));

  // ------------------------------------------------------------------------------------------------
  section('Totals');
  const all = [...(await paymentsFor(T.admin, KID_A)), ...(await paymentsFor(T.admin, KID_B))].filter((p) => p.razorpayPaymentId);
  const ids = all.map((p) => p.razorpayPaymentId);
  check('No Razorpay payment id appears on two receipts', new Set(ids).size === ids.length, ids.join(','));
  await new Promise((res) => setTimeout(res, 500));
  const onDisk = read('paymentOrders.json');
  const success = onDisk.filter((o) => o.status === 'SUCCESS' || o.status === 'REFUNDED');
  check('Payment orders are saved with their lifecycle (survive a restart)', success.length >= 7 && success.every((o) => o.paymentId && o.history.length >= 2) && onDisk.some((o) => o.status === 'FAILED') && onDisk.some((o) => o.status === 'CANCELLED'), `${onDisk.length} orders`);
  check('Every payment that was in the data file before is still there', read('feePayments.json').length >= recordsBefore + 8, `${recordsBefore} → ${read('feePayments.json').length}`);
  const auditText = JSON.stringify((await call('GET', '/api/audit-logs?limit=300', T.admin)).j);
  check('Rejections are in the audit log', ['RAZORPAY_SIGNATURE_FAILED', 'RAZORPAY_AMOUNT_MISMATCH', 'RAZORPAY_ORDER_MISMATCH', 'RAZORPAY_UNKNOWN_ORDER', 'RAZORPAY_ORDER_CANCELLED', 'RAZORPAY_ORDER_FAILED'].every((a) => auditText.includes(a)));
} finally {
  await fakeRzp.close();
}

console.log(fail ? `\n${fail} FAILED` : `\nAll ${results.length} checks passed`);
process.exit(fail ? 1 : 0);
