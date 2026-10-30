/**
 * Rules for online fee payments (Razorpay). Pure functions only: no server state, no network.
 *
 * The one rule everything here protects:
 *   A fee becomes PAID only after the SERVER has confirmed that Razorpay CAPTURED the exact amount, in INR,
 *   for an order the SERVER created for that student. A browser/app callback, a closed checkout, an
 *   authorised-but-not-captured payment or an unsigned webhook can never clear a fee.
 */

export type PaymentOrderStatus =
  | 'INITIATED' // order created at Razorpay, checkout not finished
  | 'PENDING' // a payment exists but is not captured yet (authorised / processing)
  | 'SUCCESS' // captured + verified by the server; fee ledger updated, receipt issued
  | 'FAILED' // the gateway reported the payment attempt failed
  | 'CANCELLED' // the payer closed checkout and the gateway has no captured payment
  | 'EXPIRED' // never paid within the order's validity
  | 'REFUNDED'; // money returned at the gateway after SUCCESS

export const PAYMENT_ORDER_STATUSES: PaymentOrderStatus[] = ['INITIATED', 'PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED'];

/** States in which the order may still turn into a captured payment. */
export const OPEN_STATUSES: PaymentOrderStatus[] = ['INITIATED', 'PENDING'];

/** How long an unpaid order stays usable before reconciliation may expire it. */
export const ORDER_TTL_MS = 30 * 60 * 1000;

export interface PaymentAttempt {
  paymentId: string;
  status: string; // gateway status: created | authorized | captured | failed | refunded
  amountPaise?: number;
  method?: string;
  errorCode?: string;
  errorDescription?: string;
  at: string;
}

export interface PaymentOrderRecord {
  id: string;
  orderId: string; // Razorpay order id (unique)
  studentId: string;
  studentName?: string;
  payAll: boolean;
  ledgerIds: string[]; // the bill(s) the order was created for
  amountPaise: number; // what the server asked Razorpay for
  currency: string; // always INR
  status: PaymentOrderStatus;
  paymentId?: string; // the captured payment that settled this order (unique once set)
  receiptNumber?: string;
  paidPaise?: number;
  appliedPaise?: number;
  unappliedPaise?: number;
  reconciliationRequired?: boolean;
  reconciliationNote?: string;
  verifiedVia?: 'verify' | 'webhook' | 'reconcile';
  attempts: PaymentAttempt[];
  history: { from: PaymentOrderStatus | null; to: PaymentOrderStatus; at: string; reason: string }[];
  createdBy: { userId: string; role: string; name: string };
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  lastReconciledAt?: string;
  legacy?: boolean; // rebuilt from an order created before this lifecycle existed
}

/** Allowed moves. SUCCESS can only become REFUNDED; REFUNDED is final. A late capture may still rescue a
 * FAILED / CANCELLED / EXPIRED order (Razorpay lets the payer retry on the same order, and a webhook can arrive
 * after the payer closed the page) because a captured payment must never be lost. */
const TRANSITIONS: Record<PaymentOrderStatus, PaymentOrderStatus[]> = {
  INITIATED: ['PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED'],
  PENDING: ['SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED'],
  FAILED: ['PENDING', 'SUCCESS', 'CANCELLED', 'EXPIRED'],
  CANCELLED: ['PENDING', 'SUCCESS', 'FAILED', 'EXPIRED'],
  EXPIRED: ['PENDING', 'SUCCESS'],
  SUCCESS: ['REFUNDED'],
  REFUNDED: [],
};

export function canTransition(from: PaymentOrderStatus, to: PaymentOrderStatus): boolean {
  if (from === to) return false;
  return (TRANSITIONS[from] || []).includes(to);
}

/** Returns a copy of the record moved to `to`, or the same record when the move is not allowed. */
export function transition(rec: PaymentOrderRecord, to: PaymentOrderStatus, reason: string, now = new Date()): PaymentOrderRecord {
  if (!canTransition(rec.status, to)) return rec;
  const at = now.toISOString();
  return { ...rec, status: to, updatedAt: at, history: [...(rec.history || []), { from: rec.status, to, at, reason }] };
}

export function isOpen(rec: Pick<PaymentOrderRecord, 'status'>): boolean {
  return OPEN_STATUSES.includes(rec.status);
}

export interface GatewayPayment {
  id: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  captured?: boolean;
  method?: string;
  error_code?: string;
  error_description?: string;
}

export type CaptureCheck = { ok: true } | { ok: false; code: 'ORDER_MISMATCH' | 'NOT_CAPTURED' | 'AMOUNT_MISMATCH' | 'CURRENCY_MISMATCH'; message: string };

/**
 * Is this gateway payment proof that THIS order was paid in full? Everything is compared with the order record
 * the server stored when it created the order, never with anything the browser or app sent.
 */
export function checkCapturedPayment(order: Pick<PaymentOrderRecord, 'orderId' | 'amountPaise' | 'currency'>, payment: GatewayPayment): CaptureCheck {
  if (!payment || payment.order_id !== order.orderId) {
    return { ok: false, code: 'ORDER_MISMATCH', message: 'This payment does not belong to that order.' };
  }
  // Razorpay marks a refunded payment `captured: true` too, so the status itself must be "captured".
  if (payment.status !== 'captured' || payment.captured !== true) {
    return { ok: false, code: 'NOT_CAPTURED', message: `Payment is ${payment.status || 'not captured'}; the fee is not paid until the bank confirms it.` };
  }
  if (Math.round(Number(payment.amount)) !== Math.round(Number(order.amountPaise))) {
    return { ok: false, code: 'AMOUNT_MISMATCH', message: 'The amount paid does not match the amount of the order.' };
  }
  const want = String(order.currency || 'INR').toUpperCase();
  if (String(payment.currency || '').toUpperCase() !== want || want !== 'INR') {
    return { ok: false, code: 'CURRENCY_MISMATCH', message: 'The payment currency does not match the order.' };
  }
  return { ok: true };
}

/** What the gateway's list of payments for an order says about it. */
export function summarizeGatewayPayments(order: Pick<PaymentOrderRecord, 'orderId' | 'amountPaise' | 'currency'>, payments: GatewayPayment[]): {
  captured: GatewayPayment | null; // a payment that passes checkCapturedPayment
  capturedMismatch: GatewayPayment | null; // captured but wrong amount/currency (needs the office)
  authorized: GatewayPayment | null;
  failed: GatewayPayment | null;
  refunded: GatewayPayment | null;
} {
  const list = Array.isArray(payments) ? payments.filter((p) => p && p.order_id === order.orderId) : [];
  let captured: GatewayPayment | null = null;
  let capturedMismatch: GatewayPayment | null = null;
  for (const p of list) {
    if (p.status !== 'captured') continue;
    if (checkCapturedPayment(order, p).ok) { captured = captured || p; } else { capturedMismatch = capturedMismatch || p; }
  }
  return {
    captured,
    capturedMismatch,
    authorized: list.find((p) => p.status === 'authorized') || null,
    failed: list.find((p) => p.status === 'failed') || null,
    refunded: list.find((p) => p.status === 'refunded') || null,
  };
}

/**
 * Where an open order should go after looking at the gateway, when nothing was captured.
 * `payerSaid` is what the browser/app reported; it can only ever make the status LESS paid, never more.
 */
export function nextOpenStatus(
  rec: Pick<PaymentOrderRecord, 'status' | 'createdAt'>,
  g: { authorized: GatewayPayment | null; failed: GatewayPayment | null },
  opts: { payerSaid?: 'dismissed' | 'failed'; now?: Date; ttlMs?: number } = {}
): PaymentOrderStatus {
  if (g.authorized) return 'PENDING';
  const now = (opts.now || new Date()).getTime();
  const age = now - new Date(rec.createdAt).getTime();
  if (opts.payerSaid === 'failed' && g.failed) return 'FAILED';
  if (opts.payerSaid === 'dismissed' || opts.payerSaid === 'failed') return g.failed ? 'FAILED' : 'CANCELLED';
  if (age > (opts.ttlMs ?? ORDER_TTL_MS)) return g.failed ? 'FAILED' : 'EXPIRED';
  if (g.failed && rec.status === 'INITIATED') return 'INITIATED'; // the payer may still retry on the same order
  return rec.status;
}

/** The "status" value older app builds understand: 'paid' only once the SERVER verified and booked it. */
export function legacyStatus(rec: Pick<PaymentOrderRecord, 'status'>): 'paid' | 'attempted' | 'created' {
  if (rec.status === 'SUCCESS') return 'paid';
  if (rec.status === 'PENDING') return 'attempted';
  return 'created';
}

/** Runs async tasks one at a time per key, so verify + webhook + reconcile for one child never interleave. */
export class KeyedMutex {
  private tails = new Map<string, Promise<unknown>>();
  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const prev = this.tails.get(key) || Promise.resolve();
    const next = prev.then(task, task);
    const tail = next.catch(() => undefined);
    this.tails.set(key, tail);
    tail.then(() => { if (this.tails.get(key) === tail) this.tails.delete(key); });
    return next;
  }
}
