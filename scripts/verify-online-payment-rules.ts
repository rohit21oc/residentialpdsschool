/**
 * Offline checks for the online-payment rules (no server, no network):  npx tsx scripts/verify-online-payment-rules.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  KeyedMutex,
  ORDER_TTL_MS,
  canTransition,
  checkCapturedPayment,
  legacyStatus,
  nextOpenStatus,
  summarizeGatewayPayments,
  transition,
  type PaymentOrderRecord,
} from '../server/services/onlinePayments';

let n = 0;
const t = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('PASS', name); };

const order = (o: Partial<PaymentOrderRecord> = {}): PaymentOrderRecord => ({
  id: 'po-1', orderId: 'order_A', studentId: 's1', payAll: false, ledgerIds: ['l1'], amountPaise: 225000, currency: 'INR',
  status: 'INITIATED', attempts: [], history: [], createdBy: { userId: 'u', role: 'PARENT', name: 'P' },
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + ORDER_TTL_MS).toISOString(), ...o,
});
const pay = (o: any = {}) => ({ id: 'pay_1', order_id: 'order_A', amount: 225000, currency: 'INR', status: 'captured', captured: true, ...o });

await t('only a captured payment of the exact amount, in INR, for this order passes', () => {
  assert.equal(checkCapturedPayment(order(), pay()).ok, true);
  assert.equal((checkCapturedPayment(order(), pay({ order_id: 'order_B' })) as any).code, 'ORDER_MISMATCH');
  assert.equal((checkCapturedPayment(order(), pay({ status: 'authorized', captured: false })) as any).code, 'NOT_CAPTURED');
  assert.equal((checkCapturedPayment(order(), pay({ status: 'failed', captured: false })) as any).code, 'NOT_CAPTURED');
  assert.equal((checkCapturedPayment(order(), pay({ status: 'refunded', captured: true })) as any).code, 'NOT_CAPTURED', 'refunded payments say captured:true but are not money in hand');
  assert.equal((checkCapturedPayment(order(), pay({ status: 'captured', captured: false })) as any).code, 'NOT_CAPTURED');
  assert.equal((checkCapturedPayment(order(), pay({ amount: 100 })) as any).code, 'AMOUNT_MISMATCH');
  assert.equal((checkCapturedPayment(order(), pay({ amount: 225001 })) as any).code, 'AMOUNT_MISMATCH');
  assert.equal((checkCapturedPayment(order(), pay({ currency: 'USD' })) as any).code, 'CURRENCY_MISMATCH');
  assert.equal((checkCapturedPayment(order({ currency: 'USD' }), pay({ currency: 'USD' })) as any).code, 'CURRENCY_MISMATCH', 'only INR fees');
});

await t('SUCCESS can never go back to pending/failed/cancelled; REFUNDED is final', () => {
  for (const to of ['INITIATED', 'PENDING', 'FAILED', 'CANCELLED', 'EXPIRED'] as const) assert.equal(canTransition('SUCCESS', to), false, to);
  assert.equal(canTransition('SUCCESS', 'REFUNDED'), true);
  for (const to of ['INITIATED', 'PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED'] as const) assert.equal(canTransition('REFUNDED', to), false, to);
  const s = order({ status: 'SUCCESS' });
  assert.equal(transition(s, 'FAILED', 'x'), s, 'a refused move returns the same record');
});

await t('a late capture can still rescue a failed / cancelled / expired order (money is never lost)', () => {
  for (const from of ['FAILED', 'CANCELLED', 'EXPIRED', 'INITIATED', 'PENDING'] as const) assert.equal(canTransition(from, 'SUCCESS'), true, from);
  const moved = transition(order({ status: 'CANCELLED' }), 'SUCCESS', 'late capture');
  assert.equal(moved.status, 'SUCCESS');
  assert.equal(moved.history.at(-1)?.from, 'CANCELLED');
});

await t('what the payer says can only make an order LESS paid', () => {
  const none = { authorized: null, failed: null };
  assert.equal(nextOpenStatus(order(), none, { payerSaid: 'dismissed' }), 'CANCELLED');
  assert.equal(nextOpenStatus(order(), { authorized: null, failed: pay({ status: 'failed' }) }, { payerSaid: 'failed' }), 'FAILED');
  assert.equal(nextOpenStatus(order(), { authorized: pay({ status: 'authorized' }), failed: null }, { payerSaid: 'dismissed' }), 'PENDING', 'money on its way is never "cancelled"');
  assert.equal(nextOpenStatus(order(), none), 'INITIATED');
});

await t('an abandoned order expires after its time; a failed attempt alone lets the payer retry', () => {
  const old = order({ createdAt: new Date(Date.now() - ORDER_TTL_MS - 1000).toISOString() });
  assert.equal(nextOpenStatus(old, { authorized: null, failed: null }), 'EXPIRED');
  assert.equal(nextOpenStatus(old, { authorized: null, failed: pay({ status: 'failed' }) }), 'FAILED');
  assert.equal(nextOpenStatus(order(), { authorized: null, failed: pay({ status: 'failed' }) }), 'INITIATED');
});

await t('gateway summary picks the valid captured payment and flags a wrong-amount capture', () => {
  const g = summarizeGatewayPayments(order(), [pay({ id: 'p0', status: 'failed', captured: false }), pay({ id: 'p1', amount: 5 }), pay({ id: 'p2' }), pay({ id: 'x', order_id: 'order_Z' })]);
  assert.equal(g.captured?.id, 'p2');
  assert.equal(g.capturedMismatch?.id, 'p1');
  assert.equal(g.failed?.id, 'p0');
});

await t('older app builds only ever see "paid" after server verification', () => {
  assert.equal(legacyStatus({ status: 'SUCCESS' }), 'paid');
  assert.equal(legacyStatus({ status: 'PENDING' }), 'attempted');
  for (const s of ['INITIATED', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED'] as const) assert.equal(legacyStatus({ status: s }), 'created');
});

await t('KeyedMutex runs tasks for one key strictly one after another (and other keys in parallel)', async () => {
  const m = new KeyedMutex();
  const log: string[] = [];
  const job = (k: string, id: string, ms: number) => m.run(k, async () => { log.push(`start ${id}`); await new Promise((r) => setTimeout(r, ms)); log.push(`end ${id}`); return id; });
  const out = await Promise.all([job('s1', 'a', 30), job('s1', 'b', 1), job('s1', 'c', 1), job('s2', 'x', 1)]);
  assert.deepEqual(out, ['a', 'b', 'c', 'x']);
  const s1 = log.filter((l) => /[abc]$/.test(l));
  assert.deepEqual(s1, ['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  assert.ok(log.indexOf('end x') < log.indexOf('end a'), 'another child is not held up');
  // a failing task does not block the queue
  await assert.rejects(m.run('s1', async () => { throw new Error('boom'); }));
  assert.equal(await m.run('s1', async () => 'after'), 'after');
});

await t('signature check matches Razorpay\'s HMAC-SHA256(order_id|payment_id)', async () => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_unit';
  process.env.RAZORPAY_KEY_SECRET = 'unit_secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'wh_unit';
  const svc = await import('../server/services/razorpayService');
  const sig = crypto.createHmac('sha256', 'unit_secret').update('order_A|pay_1').digest('hex');
  assert.equal(svc.verifyPaymentSignature({ razorpay_order_id: 'order_A', razorpay_payment_id: 'pay_1', razorpay_signature: sig }), true);
  assert.equal(svc.verifyPaymentSignature({ razorpay_order_id: 'order_A', razorpay_payment_id: 'pay_2', razorpay_signature: sig }), false);
  assert.equal(svc.verifyPaymentSignature({ razorpay_order_id: 'order_A', razorpay_payment_id: 'pay_1', razorpay_signature: 'abc' }), false);
  const raw = '{"event":"payment.captured"}';
  const wsig = crypto.createHmac('sha256', 'wh_unit').update(raw).digest('hex');
  assert.equal(svc.verifyWebhookSignature(raw, wsig), true);
  assert.equal(svc.verifyWebhookSignature(raw + ' ', wsig), false, 'the raw body must be byte-identical');
  assert.equal(svc.verifyWebhookSignature(raw, 'zz'), false);
  assert.equal(svc.getMode(), 'test');
});

console.log(`\n${n} checks passed`);
