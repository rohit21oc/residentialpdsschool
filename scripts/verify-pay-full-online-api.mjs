/**
 * "Pay full" online payment against a running LOCAL server and a FAKE Razorpay (started by this script), e.g.
 *   RAZORPAY_KEY_ID=rzp_test_fake RAZORPAY_KEY_SECRET=testsecret123 RAZORPAY_WEBHOOK_SECRET=whsecret123 \
 *   RAZORPAY_TEST_API_URL=http://127.0.0.1:4599 env -u MONGODB_URI NODE_ENV=production npx tsx server.ts
 * Nothing reaches the real Razorpay. Uses the dev data in data/*.json and signs its own tokens.
 * Env: BASE_URL (localhost only), JWT_SECRET, RZP_KEY_SECRET, RZP_WEBHOOK_SECRET, FAKE_PORT (default 4599).
 * Restore the dev data afterwards:  git checkout -- data; git clean -fdq data
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import jwt from 'jsonwebtoken';
import { startFakeRazorpay } from './lib/fakeRazorpay.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) { console.error('Refusing to run: BASE_URL must be localhost.'); process.exit(2); }
const S = process.env.JWT_SECRET || 'residential_pds_sheohar_jwt_production_secret_key_2026';
const KEY_SECRET = process.env.RZP_KEY_SECRET || 'testsecret123';
const WH_SECRET = process.env.RZP_WEBHOOK_SECRET || 'whsecret123';
const FAKE_PORT = Number(process.env.FAKE_PORT || 4599);
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));

const admin = read('adminAccounts.json').find((a) => a.role === 'SUPER_ADMIN');
const parents = read('parentAccounts.json');
const parentA = parents.find((p) => p.id === 'parent-9876543210');
const parentB = parents.find((p) => p.id === 'parent-9879998877');
const tok = (id, role) => jwt.sign({ userId: id, role }, S, { expiresIn: '15m' });
const T = { admin: tok(admin.id, admin.role), pa: tok(parentA.id, 'PARENT'), pb: tok(parentB.id, 'PARENT') };
const KID_A = 'st-1';                       // parent A's child (several overdue bills)
const KID_B = 'st-sync-1791205503669';       // parent B's child (several bills)

const paymentsFile = new URL('../data/feePayments.json', import.meta.url);
const idsBefore = new Set(JSON.parse(fs.readFileSync(paymentsFile, 'utf8')).map((p) => p.id));

let fail = 0;
const check = (n, ok, x = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok || !x ? '' : `  → ${x}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const paise = (r) => Math.round(Number(r) * 100);
const call = async (method, p, token, body, raw) => {
  const r = await fetch(`${BASE}${p}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: raw !== undefined ? raw : body ? JSON.stringify(body) : undefined,
  });
  const buf = Buffer.from(await r.arrayBuffer());
  let j = null; try { j = JSON.parse(buf.toString('utf8')); } catch {}
  return { s: r.status, j, buf, type: r.headers.get('content-type') || '', disp: r.headers.get('content-disposition') || '' };
};

// ---------- a fake Razorpay on this machine ----------
const fakeRzp = await startFakeRazorpay({ port: FAKE_PORT, keySecret: KEY_SECRET });
const { orders, payments, capture: captureOrder } = fakeRzp;
const fake = { close: () => fakeRzp.close() };
const capture = (orderId, amountPaise) => captureOrder(orderId, amountPaise);
const verifyBody = (orderId, c, extra = {}) => ({ razorpay_order_id: orderId, razorpay_payment_id: c.payment.id, razorpay_signature: c.signature, ...extra });
const webhook = (c, secret = WH_SECRET) => {
  const raw = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: c.payment } } });
  const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  return fetch(`${BASE}/api/payments/razorpay/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig }, body: raw }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => null) }));
};

const ledgersOf = async (token, studentId) => (await call('GET', `/api/fee-ledgers?studentId=${encodeURIComponent(studentId)}`, token)).j || [];
const pendingOf = (l) => (l.pendingAmount !== undefined && l.pendingAmount !== null ? Math.max(0, Number(l.pendingAmount)) : Math.max(0, Number(l.total ?? l.amount ?? 0) - Number(l.paidAmount || 0)));
const openOldestFirst = (ls) => ls.filter((l) => pendingOf(l) > 0).sort((a, b) => String(a.dueDate || '~').localeCompare(String(b.dueDate || '~')) || String(a.id).localeCompare(String(b.id)));
const sum = (ls) => ls.reduce((s, l) => s + paise(pendingOf(l)), 0);
const pdfText = (buf) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rcpt-')), 'r.pdf');
  fs.writeFileSync(f, buf);
  try { return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }); } catch { return ''; }
};

try {
  // ---------- gateway + access ----------
  let r = await call('GET', '/api/payments/razorpay/config', T.pa);
  check('Online payment is switched on (test keys)', r.s === 200 && r.j?.enabled === true, JSON.stringify(r.j));
  r = await call('POST', '/api/payments/razorpay/create-order', null, { studentId: KID_A, payAll: true });
  check('Creating a pay-full order without signing in is refused', r.s === 401, r.s);
  r = await call('POST', '/api/payments/razorpay/create-order', T.pb, { studentId: KID_A, payAll: true });
  check('A parent cannot start a full payment for someone else\'s child', r.s === 403, `${r.s} ${r.j?.error || ''}`);
  r = await call('POST', '/api/payments/razorpay/create-order', T.pa, { payAll: true });
  check('Pay-full without a child is rejected', r.s === 400, r.s);

  // ---------- existing one-bill payment still works ----------
  const beforeA = openOldestFirst(await ledgersOf(T.pa, KID_A));
  check('Parent A\'s child has several unpaid bills to work with', beforeA.length >= 3, `found ${beforeA.length}`);
  const single = beforeA[beforeA.length - 1];
  r = await call('POST', '/api/payments/razorpay/create-order', T.pa, { ledgerId: single.id, studentId: KID_A });
  check('Paying ONE bill still creates an order for exactly that bill', r.s === 200 && r.j?.amountPaise === paise(pendingOf(single)) && !r.j?.payAll, `${r.s} ${JSON.stringify(r.j)}`);
  let c = capture(r.j.orderId);
  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(r.j.orderId, c, { ledgerId: single.id, studentId: KID_A }));
  check('…and verifying it books one receipt for that bill', r.s === 200 && r.j?.success && r.j.payment?.ledgerId === single.id && r.j.payment.amount === pendingOf(single), `${r.s} ${JSON.stringify(r.j).slice(0, 200)}`);

  // ---------- pay full: the order ----------
  const open = openOldestFirst(await ledgersOf(T.pa, KID_A));
  const expectedPaise = sum(open);
  check('One fewer bill is open now (the single payment is not counted twice)', open.length === beforeA.length - 1 && !open.some((l) => l.id === single.id), `${open.length} vs ${beforeA.length}`);
  r = await call('POST', '/api/payments/razorpay/create-order', T.pa, { studentId: KID_A, payAll: true, amount: 1, amountPaise: 100, ledgerId: single.id });
  check('Pay-full order is for the server\'s own total of the open bills (a client-sent amount is ignored)', r.s === 200 && r.j?.payAll === true && r.j.amountPaise === expectedPaise && r.j.billCount === open.length, `${r.s} ${JSON.stringify(r.j)}`);
  const order1 = r.j?.orderId;
  const fo = orders.get(order1);
  check('Razorpay was asked for exactly that amount and the order names the child', fo?.amount === expectedPaise && fo.notes.payAll === '1' && fo.notes.studentId === KID_A, JSON.stringify(fo));
  r = await call('POST', '/api/payments/razorpay/create-order', T.pa, { studentId: KID_A, payAll: true });
  check('Asking again for the same balance reuses the open order (no duplicate orders)', r.s === 200 && r.j?.orderId === order1 && r.j?.isReused === true, JSON.stringify(r.j));

  // ---------- pay full: verification ----------
  c = capture(order1);
  let bad = await call('POST', '/api/payments/razorpay/verify', T.pa, { ...verifyBody(order1, c, { studentId: KID_A, payAll: true }), razorpay_signature: 'a'.repeat(64) });
  check('A wrong payment signature is refused', bad.s === 400, `${bad.s} ${bad.j?.error || ''}`);
  check('…and nothing was booked', sum(openOldestFirst(await ledgersOf(T.pa, KID_A))) === expectedPaise);
  r = await call('POST', '/api/payments/razorpay/verify', T.pb, verifyBody(order1, c, { payAll: true }));
  check('Another parent cannot confirm (or book) this child\'s payment', r.s === 403, `${r.s} ${r.j?.error || ''}`);
  check('…and still nothing was booked', sum(openOldestFirst(await ledgersOf(T.pa, KID_A))) === expectedPaise);

  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(order1, c, { payAll: true, ledgerId: 'ignored', studentId: 'someone-else' }));
  const pay = r.j?.payment;
  check('The real confirmation succeeds with ONE receipt for the whole payment', r.s === 200 && r.j?.success && r.j.payAll === true && /^REC-\d{4}-\d+$/.test(r.j.receiptNumber || '') && pay?.receiptNumber === r.j.receiptNumber, `${r.s} ${JSON.stringify(r.j).slice(0, 300)}`);
  check('The receipt covers the full balance, as an online payment, with the gateway reference', pay?.amount * 100 === expectedPaise && pay.paymentMethod === 'ONLINE' && pay.transactionReference === c.payment.id && pay.razorpayPaymentId === c.payment.id && pay.balanceDue === 0, JSON.stringify(pay));
  check('The child named in the order was paid for, not the one the request claimed', pay?.studentId === KID_A, pay?.studentId);
  check('It lists every bill, oldest due date first', JSON.stringify(pay?.breakdown?.map((b) => b.head)) === JSON.stringify(open.map((l) => l.feeMonth || l.feeType)) && pay.breakdown.reduce((s, b) => s + paise(b.amount), 0) === expectedPaise, JSON.stringify(pay?.breakdown));
  const afterA = await ledgersOf(T.pa, KID_A);
  const touchedNow = afterA.filter((l) => open.some((o) => o.id === l.id));
  check('Every one of those bills is now PAID, with nothing pending, pointing at the same receipt', touchedNow.length === open.length && touchedNow.every((l) => pendingOf(l) === 0 && l.status === 'PAID' && l.receiptNumber === pay.receiptNumber), JSON.stringify(touchedNow.map((l) => [l.id, l.status, l.pendingAmount, l.receiptNumber])));
  check('The parent now owes nothing', sum(afterA) === 0, String(sum(afterA)));
  const list = (await call('GET', `/api/fees/payments?studentId=${KID_A}`, T.pa)).j || [];
  check('The website\'s payment history (same API) shows the receipt once, with its breakdown', list.filter((p) => p.receiptNumber === pay.receiptNumber).length === 1 && list.find((p) => p.receiptNumber === pay.receiptNumber)?.breakdown?.length === open.length);

  r = await call('POST', '/api/payments/razorpay/verify', T.pa, verifyBody(order1, c, { payAll: true }));
  check('Confirming the same payment again is a harmless replay: same receipt, nothing booked twice', r.s === 200 && r.j?.isIdempotentReplay === true && r.j.receiptNumber === pay.receiptNumber, `${r.s} ${JSON.stringify(r.j).slice(0, 200)}`);
  const list2 = (await call('GET', `/api/fees/payments?studentId=${KID_A}`, T.pa)).j || [];
  check('…there is still exactly one record for that payment', list2.filter((p) => p.razorpayPaymentId === c.payment.id).length === 1);
  r = await call('POST', '/api/payments/razorpay/create-order', T.pa, { studentId: KID_A, payAll: true });
  check('With everything paid there is nothing to pay', r.s === 400 && /nothing is due/i.test(r.j?.error || ''), `${r.s} ${r.j?.error || ''}`);

  // ---------- the webhook path (parent closes the page) + dues that changed while paying ----------
  const openB = openOldestFirst(await ledgersOf(T.pb, KID_B));
  const totalB = sum(openB);
  r = await call('POST', '/api/payments/razorpay/create-order', T.pb, { studentId: KID_B, payAll: true });
  check('Parent B starts a full payment for their child', r.s === 200 && r.j?.amountPaise === totalB && r.j.billCount === openB.length, `${r.s} ${JSON.stringify(r.j)}`);
  const order2 = r.j?.orderId;
  const oldestB = openB[0];
  const counter = await call('POST', `/api/fee-ledgers/${encodeURIComponent(oldestB.id)}/collect`, T.admin, { paidAmount: pendingOf(oldestB), paymentMethod: 'CASH', transactionReference: `CNT-${Date.now()}` });
  check('Meanwhile the accounts office takes the oldest bill at the counter', counter.s === 200 && counter.j?.success, `${counter.s} ${JSON.stringify(counter.j).slice(0, 150)}`);
  const c2 = capture(order2, totalB); // the parent still pays the full amount shown to them
  const bw = await webhook(c2, 'wrong-secret');
  check('A webhook with a wrong signature is refused', bw.s === 400, bw.s);
  const w = await webhook(c2);
  check('The signed webhook books the payment on its own (no confirm call needed)', w.s === 200 && w.j?.status === 'ok' && /^REC-/.test(w.j?.receiptNumber || ''), JSON.stringify(w));
  const listB = (await call('GET', `/api/fees/payments?studentId=${KID_B}`, T.pb)).j || [];
  const payB = listB.find((p) => p.razorpayPaymentId === c2.payment.id);
  const expectBooked = totalB - paise(pendingOf(oldestB));
  check('Only what was still owed was applied; the bill paid at the counter was not paid twice', !!payB && paise(payB.amount) === expectBooked && payB.breakdown.length === openB.length - 1 && !payB.breakdown.some((b) => b.head === (oldestB.feeMonth || oldestB.feeType)), JSON.stringify(payB));
  check('The parent still owes nothing on this child afterwards', sum(await ledgersOf(T.pb, KID_B)) === 0);
  const w2 = await webhook(c2);
  check('The same webhook again changes nothing', w2.s === 200 && /already/i.test(w2.j?.message || '') && ((await call('GET', `/api/fees/payments?studentId=${KID_B}`, T.pb)).j || []).filter((p) => p.razorpayPaymentId === c2.payment.id).length === 1, JSON.stringify(w2));
  r = await call('POST', '/api/payments/razorpay/verify', T.pb, verifyBody(order2, c2, { payAll: true }));
  check('The page\'s own confirmation arriving late returns the same receipt', r.s === 200 && r.j?.isIdempotentReplay === true && r.j.receiptNumber === payB?.receiptNumber, `${r.s} ${JSON.stringify(r.j).slice(0, 200)}`);
  const audit = await call('GET', '/api/audit-logs?limit=200', T.admin);
  const auditText = JSON.stringify(audit.j);
  check('The extra money that could not be applied is flagged for the school office in the audit log', /RAZORPAY_PAYALL_EXTRA/.test(auditText) && /RAZORPAY_PAYALL_VERIFIED/.test(auditText), `status ${audit.s}`);

  // ---------- receipt download ----------
  const rn = pay.receiptNumber;
  r = await call('POST', `/api/fees/receipts/${rn}/link`, null);
  check('Asking for a receipt link without signing in is refused', r.s === 401, r.s);
  r = await call('POST', `/api/fees/receipts/${rn}/link`, T.pb);
  check('Another parent cannot get this child\'s receipt', r.s === 403, `${r.s} ${r.j?.error || ''}`);
  r = await call('POST', '/api/fees/receipts/REC-0000-9999/link', T.pa);
  check('An unknown receipt number is a 404', r.s === 404, r.s);
  r = await call('POST', `/api/fees/receipts/${rn}/link`, T.pa);
  check('The child\'s parent gets a short-lived link and a sensible file name', r.s === 200 && r.j?.success && /^\/api\/fees\/receipts\/download\?token=/.test(r.j.url || '') && r.j.fileName === `Fee-Receipt-${rn}.pdf` && r.j.expiresInSeconds === 300, JSON.stringify(r.j));
  const url = r.j?.url;
  const dl = await call('GET', url, null);
  check('The link downloads a PDF without any sign-in header (as the phone browser does)', dl.s === 200 && /application\/pdf/.test(dl.type) && /attachment/.test(dl.disp) && dl.buf.subarray(0, 5).toString() === '%PDF-', `${dl.s} ${dl.type} ${dl.disp}`);
  const text = pdfText(dl.buf);
  check('The PDF shows the receipt number, the child, the total and every bill', [rn, 'FEE RECEIPT', pay.studentName, ...pay.breakdown.map((b) => b.head), c.payment.id].every((s) => text.includes(s)) && text.includes(pay.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })), text.slice(0, 600));
  r = await call('POST', `/api/fees/receipts/${rn}/link`, T.admin);
  check('The school office can also download it', r.s === 200 && (await call('GET', r.j.url, null)).type.includes('pdf'), r.s);
  check('A made-up download token is refused', (await call('GET', '/api/fees/receipts/download?token=nope', null)).s === 401);
  const forged = jwt.sign({ typ: 'fee-receipt', rn, uid: parentB.id }, 'not-the-secret', { expiresIn: '5m' });
  check('A token signed with the wrong secret is refused', (await call('GET', `/api/fees/receipts/download?token=${forged}`, null)).s === 401);
  const wrongType = jwt.sign({ typ: 'payslip', rn, uid: parentB.id }, S, { expiresIn: '5m' });
  check('A valid token meant for another kind of download is refused', (await call('GET', `/api/fees/receipts/download?token=${wrongType}`, null)).s === 401);
  const expired = jwt.sign({ typ: 'fee-receipt', rn, uid: parentA.id }, S, { expiresIn: -10 });
  check('An expired link is refused', (await call('GET', `/api/fees/receipts/download?token=${expired}`, null)).s === 401);
  const gone = jwt.sign({ typ: 'fee-receipt', rn: 'REC-0000-9999', uid: parentA.id }, S, { expiresIn: '5m' });
  check('A link for a receipt that does not exist is a 404', (await call('GET', `/api/fees/receipts/download?token=${gone}`, null)).s === 404);

  // ---------- saved to disk too ----------
  await sleep(500);
  const onDisk = JSON.parse(fs.readFileSync(paymentsFile, 'utf8'));
  check('The payment is saved to the data file with its breakdown and gateway ids (survives a restart)', onDisk.some((p) => p.receiptNumber === rn && p.razorpayPaymentId === c.payment.id && p.breakdown?.length === open.length), `${onDisk.length} records`);
  const idsNow = new Set(onDisk.map((p) => p.id));
  check('Every payment that was in the data file before is still there (a one-record save did not wipe the history)', [...idsBefore].every((id) => idsNow.has(id)) && onDisk.length >= idsBefore.size + 4, `${idsBefore.size} before, ${onDisk.length} now`);
} finally {
  fake.close();
}

console.log(fail ? `\n${fail} FAILED` : '\nAll checks passed');
process.exit(fail ? 1 : 0);
