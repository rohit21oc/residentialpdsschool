/**
 * Razorpay Payment Service
 *
 * Server-side only — never import in frontend/mobile builds.
 * Uses RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET env vars.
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
const KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || '';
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
  const body = `${params.razorpay_order_id}|${params.razorpay_payment_id}`;
  const expected = crypto
    .createHmac('sha256', KEY_SECRET)
    .update(body)
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(expected, 'hex'),
    Buffer.from(params.razorpay_signature, 'hex')
  );
}

// ---------------------------------------------------------------------------
// Webhook signature verification
// ---------------------------------------------------------------------------
export function verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
  if (!WEBHOOK_SECRET) {
    console.warn('[Razorpay] RAZORPAY_WEBHOOK_SECRET not set — webhook verification skipped.');
    return false;
  }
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
  const res = await fetch(`${RAZORPAY_API}/payments/${paymentId}`, {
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
  const res = await fetch(`${RAZORPAY_API}/orders/${orderId}`, {
    headers: { Authorization: basicAuth() },
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Razorpay fetch order failed (${res.status}): ${errBody}`);
  }
  return (await res.json()) as RazorpayOrder;
}

// ---------------------------------------------------------------------------
// Public key (safe to send to frontend for Checkout initialization)
// ---------------------------------------------------------------------------
export function getPublicKeyId(): string {
  return KEY_ID;
}
