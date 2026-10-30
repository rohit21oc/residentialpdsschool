/**
 * Razorpay Payment Service
 *
 * Server-side only — never import in frontend/mobile builds.
 * Credentials come from env vars only: RAZORPAY_MODE (test|live) with RAZORPAY_TEST_* / RAZORPAY_LIVE_*
 * (KEY_ID, KEY_SECRET, WEBHOOK_SECRET), falling back to RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET.
 *
 * Responsibilities:
 *  1. Create Razorpay orders with server-known amounts (never trust client amounts)
 *  2. Verify payment signatures (order_id + payment_id + signature)
 *  3. Verify webhook signatures (raw body + X-Razorpay-Signature header)
 *  4. Fetch payment details from Razorpay API for reconciliation
 */

import crypto from 'crypto';

// ---------------------------------------------------------------------------
// Config — read once at import time, checked on first use
// ---------------------------------------------------------------------------
// TEST and LIVE credentials are kept apart. RAZORPAY_MODE picks the pair (default: test). The older single
// RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET names still work as a fallback.
const MODE: 'test' | 'live' = String(process.env.RAZORPAY_MODE || '').toLowerCase() === 'live' ? 'live' : 'test';
const pick = (name: string): string =>
  (process.env[`RAZORPAY_${MODE.toUpperCase()}_${name}`] || process.env[`RAZORPAY_${name}`] || '').trim();
const RAW_KEY_ID = pick('KEY_ID');
const KEY_SECRET = pick('KEY_SECRET');
const WEBHOOK_SECRET = pick('WEBHOOK_SECRET');
// A live key in test mode (or the other way round) is a configuration mistake; refuse to take money with it.
const KEY_MODE_OK = !RAW_KEY_ID || RAW_KEY_ID.startsWith(MODE === 'live' ? 'rzp_live_' : 'rzp_test_');
if (!KEY_MODE_OK) {
  console.error(`[Razorpay] RAZORPAY_MODE is "${MODE}" but the key id is not a ${MODE} key. Online payment is switched OFF until this is fixed.`);
}
const KEY_ID = KEY_MODE_OK ? RAW_KEY_ID : '';
// Tests may point this at a fake Razorpay running on this machine. Anything that is not a loopback address is
// ignored, so a real deployment can only ever talk to Razorpay itself.
const TEST_API_URL = (process.env.RAZORPAY_TEST_API_URL || '').replace(/\/+$/, '');
const RAZORPAY_API = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(TEST_API_URL) ? TEST_API_URL : 'https://api.razorpay.com/v1';

function basicAuth(): string {
  return 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
}

export function isRazorpayConfigured(): boolean {
  return !!(KEY_ID && KEY_SECRET);
}

export function getMode(): 'test' | 'live' {
  return MODE;
}

export function isWebhookConfigured(): boolean {
  return !!WEBHOOK_SECRET;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface RazorpayOrderParams {
  /** Amount in paise (₹100 = 10000) */
  amount: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrder {
  id: string;
  entity: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: 'created' | 'attempted' | 'paid';
  notes: Record<string, string>;
  created_at: number;
}

export interface RazorpayPayment {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  status: string;
  order_id: string;
  method: string;
  captured: boolean;
  description?: string;
  notes?: Record<string, string>;
  email?: string;
  contact?: string;
  error_code?: string;
  error_description?: string;
  created_at: number;
}

// ---------------------------------------------------------------------------
// Order creation
// ---------------------------------------------------------------------------
export async function createOrder(params: RazorpayOrderParams): Promise<RazorpayOrder> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
  }

  const body = {
    amount: params.amount,
    currency: params.currency || 'INR',
    receipt: params.receipt,
    notes: params.notes || {},
  };

  const res = await fetch(`${RAZORPAY_API}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: basicAuth(),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.text();
    console.error('[Razorpay] Order creation failed:', res.status, errBody);
    throw new Error(`Razorpay order creation failed (${res.status}): ${errBody}`);
  }

  return (await res.json()) as RazorpayOrder;
}

// ---------------------------------------------------------------------------
// Payment signature verification (checkout callback)
// ---------------------------------------------------------------------------
export function verifyPaymentSignature(params: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): boolean {
  if (!KEY_SECRET) return false;
  const sig = String(params.razorpay_signature || '');
  if (!/^[0-9a-f]{64}$/i.test(sig)) return false;
  const body = `${params.razorpay_order_id}|${params.razorpay_payment_id}`;
  const expected = crypto
    .createHmac('sha256', KEY_SECRET)
    .update(body)
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sig, 'hex'));
}

// ---------------------------------------------------------------------------
// Webhook signature verification
// ---------------------------------------------------------------------------
export function verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
  if (!WEBHOOK_SECRET) {
    console.warn('[Razorpay] RAZORPAY_WEBHOOK_SECRET not set — webhook verification skipped.');
    return false;
  }
  if (!/^[0-9a-f]{64}$/i.test(String(signature || ''))) return false;
  const expected = crypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, 'hex'),
      Buffer.from(signature, 'hex')
    );
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Fetch payment details (for reconciliation / verification)
// ---------------------------------------------------------------------------
export async function fetchPayment(paymentId: string): Promise<RazorpayPayment> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured.');
  }
  const res = await fetch(`${RAZORPAY_API}/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: basicAuth() },
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Razorpay fetch payment failed (${res.status}): ${errBody}`);
  }
  return (await res.json()) as RazorpayPayment;
}

// ---------------------------------------------------------------------------
// Fetch order details
// ---------------------------------------------------------------------------
export async function fetchOrder(orderId: string): Promise<RazorpayOrder> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured.');
  }
  const res = await fetch(`${RAZORPAY_API}/orders/${encodeURIComponent(orderId)}`, {
    headers: { Authorization: basicAuth() },
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Razorpay fetch order failed (${res.status}): ${errBody}`);
  }
  return (await res.json()) as RazorpayOrder;
}

// ---------------------------------------------------------------------------
// All payment attempts made on one order (used by reconciliation)
// ---------------------------------------------------------------------------
export async function fetchOrderPayments(orderId: string): Promise<RazorpayPayment[]> {
  if (!isRazorpayConfigured()) {
    throw new Error('Razorpay is not configured.');
  }
  const res = await fetch(`${RAZORPAY_API}/orders/${encodeURIComponent(orderId)}/payments`, {
    headers: { Authorization: basicAuth() },
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Razorpay fetch order payments failed (${res.status}): ${errBody}`);
  }
  const data = (await res.json()) as { items?: RazorpayPayment[] };
  return Array.isArray(data?.items) ? data.items : [];
}

// ---------------------------------------------------------------------------
// Public key (safe to send to frontend for Checkout initialization)
// ---------------------------------------------------------------------------
export function getPublicKeyId(): string {
  return KEY_ID;
}
