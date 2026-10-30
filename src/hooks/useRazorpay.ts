/**
 * useRazorpay — hook to manage Razorpay Checkout on the web.
 *
 * 1. Loads the Razorpay Checkout.js script once.
 * 2. Fetches the Razorpay config (key, school name) from backend.
 * 3. Provides `payLedger(ledgerId, studentId)` and `payFull(studentId)` — creates an order on the
 *    server, opens Checkout, and asks the server to verify. The fee is shown as paid ONLY when the server
 *    answers paymentStatus SUCCESS (it fetched the payment from Razorpay and checked order, amount, currency
 *    and capture). Closing checkout, a failed attempt or a lost network never marks anything paid; the server
 *    is asked again (it reconciles with Razorpay) instead of trusting the browser.
 *
 * Usage:
 *   const { enabled, loading, payLedger, paymentResult } = useRazorpay();
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { getApiUrl, getAuthHeaders } from '../services/apiConfig';

// Extend Window for Razorpay Checkout
declare global {
  interface Window {
    Razorpay?: any;
  }
}

interface RazorpayConfig {
  enabled: boolean;
  keyId?: string;
  schoolName?: string;
  schoolLogo?: string;
}

export type OnlinePaymentStatus = 'SUCCESS' | 'PENDING' | 'FAILED' | 'CANCELLED' | 'ERROR';

export interface PaymentResult {
  /** True ONLY when the school server verified the payment with Razorpay and booked it. */
  success: boolean;
  /** The server's verdict. PENDING = money may be on its way; the fee is NOT paid yet. */
  status?: OnlinePaymentStatus;
  orderId?: string;
  receiptNumber?: string;
  message?: string;
  ledger?: any;
  ledgers?: any[];
  payment?: any;
}

export interface OpenOnlinePayment {
  orderId: string;
  paymentStatus: 'INITIATED' | 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'EXPIRED' | 'REFUNDED';
  amount: number;
  receiptNumber?: string | null;
  message?: string;
  createdAt?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Turns the server's order view into a PaymentResult. Nothing here decides "paid" except paymentStatus === 'SUCCESS'. */
function resultFromServer(d: any, fallback: string): PaymentResult {
  const ps = d?.paymentStatus;
  if (ps === 'SUCCESS' && d?.receiptNumber) {
    return { success: true, status: 'SUCCESS', orderId: d.orderId, receiptNumber: d.receiptNumber, payment: d.payment, ledger: d.ledger, ledgers: d.ledgers, message: `Payment successful! Receipt: ${d.receiptNumber}` };
  }
  if (ps === 'SUCCESS') return { success: false, status: 'PENDING', orderId: d.orderId, message: d.message || 'Payment received. The school office will adjust it against your fees.' };
  if (ps === 'PENDING' || ps === 'INITIATED') return { success: false, status: 'PENDING', orderId: d?.orderId, message: d?.error || d?.message || 'Your payment is being confirmed. Your fee will update automatically — please do not pay again.' };
  if (ps === 'CANCELLED' || ps === 'EXPIRED') return { success: false, status: 'CANCELLED', orderId: d?.orderId, message: d?.message || 'Payment cancelled. No fee was marked as paid.' };
  if (ps === 'FAILED') return { success: false, status: 'FAILED', orderId: d?.orderId, message: d?.error || d?.message || 'Payment failed. No fee was marked as paid.' };
  return { success: false, status: 'ERROR', orderId: d?.orderId, message: d?.error || fallback };
}

async function fetchOrderStatus(orderId: string): Promise<any | null> {
  try {
    const res = await fetch(getApiUrl(`/api/payments/razorpay/orders/${encodeURIComponent(orderId)}`), { headers: getAuthHeaders() });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Asks the server (which asks Razorpay) until the order is settled one way or the other, or time runs out. */
async function pollOrder(orderId: string, tries = 8, gapMs = 3000): Promise<PaymentResult> {
  let last: any = null;
  for (let i = 0; i < tries; i++) {
    const d = await fetchOrderStatus(orderId);
    if (d) {
      last = d;
      if (d.paymentStatus === 'SUCCESS' || d.paymentStatus === 'FAILED' || d.paymentStatus === 'REFUNDED') break;
    }
    await sleep(gapMs);
  }
  return last
    ? resultFromServer(last, 'Could not confirm the payment yet.')
    : { success: false, status: 'PENDING', orderId, message: 'We could not reach the school server. If money was deducted, your fee will update automatically — please do not pay again.' };
}

let scriptLoadPromise: Promise<boolean> | null = null;

function loadRazorpayScript(): Promise<boolean> {
  if (scriptLoadPromise) return scriptLoadPromise;
  scriptLoadPromise = new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      scriptLoadPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return scriptLoadPromise;
}

export function useRazorpay() {
  const [config, setConfig] = useState<RazorpayConfig>({ enabled: false });
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [paymentResult, setPaymentResult] = useState<PaymentResult | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  // Fetch config once
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(getApiUrl('/api/payments/razorpay/config'), {
          headers: getAuthHeaders(),
        });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setConfig(data);
        }
      } catch {
        // silently fail — Razorpay just won't be available
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Pre-load script if enabled
  useEffect(() => {
    if (config.enabled) loadRazorpayScript();
  }, [config.enabled]);

  /** Pays one bill (ledgerId) or, with payAll, everything the child owes in one payment with one receipt. */
  const runPayment = useCallback(
    async (target: { ledgerId?: string; studentId: string; payAll?: boolean }): Promise<PaymentResult> => {
      const { ledgerId, studentId, payAll } = target;
      const cfg = configRef.current;
      if (!cfg.enabled || !cfg.keyId) {
        const r: PaymentResult = { success: false, message: 'Online payment is not enabled.' };
        setPaymentResult(r);
        return r;
      }

      setPaying(true);
      setPaymentResult(null);

      try {
        // 1. Load script if not yet
        const scriptLoaded = await loadRazorpayScript();
        if (!scriptLoaded || !window.Razorpay) {
          throw new Error('Payment gateway failed to load. Check your internet connection.');
        }

        // 2. Create order on server (server picks the amount from DB)
        const orderRes = await fetch(getApiUrl('/api/payments/razorpay/create-order'), {
          method: 'POST',
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify(payAll ? { studentId, payAll: true } : { ledgerId, studentId }),
        });
        const orderData = await orderRes.json();
        if (!orderRes.ok || !orderData.success) {
          if (orderRes.status === 409) {
            const r: PaymentResult = { success: false, status: 'PENDING', orderId: orderData.pendingOrderId, message: orderData.error };
            setPaymentResult(r);
            return r;
          }
          throw new Error(orderData.error || 'Failed to create payment order.');
        }

        const orderId: string = orderData.orderId;

        // 3. Open Razorpay Checkout. Whatever happens in the browser, the fee status comes from the server.
        const result = await new Promise<PaymentResult>((resolve) => {
          let settled = false;
          let handlerFired = false;
          let lastFailure = '';
          const finish = (r: PaymentResult) => {
            if (settled) return;
            settled = true;
            resolve(r);
          };
          const options = {
            key: cfg.keyId,
            amount: orderData.amountPaise,
            currency: orderData.currency || 'INR',
            name: cfg.schoolName || 'School Fee Payment',
            description: payAll
              ? `Full fee payment — ₹${orderData.amount}${orderData.billCount ? ` (${orderData.billCount} bill${orderData.billCount === 1 ? '' : 's'})` : ''}`
              : `Fee: ${orderData.feeMonth || 'School Fee'} — ₹${orderData.amount}`,
            image: cfg.schoolLogo || undefined,
            order_id: orderId,
            prefill: {
              name: orderData.studentName || '',
              email: orderData.studentEmail || '',
              contact: orderData.studentPhone || '',
            },
            theme: { color: '#1e40af' },
            handler: async (response: any) => {
              handlerFired = true;
              // 4. Only Razorpay's three ids go to the server; it fetches the payment and checks everything itself.
              try {
                const verifyRes = await fetch(getApiUrl('/api/payments/razorpay/verify'), {
                  method: 'POST',
                  headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                  }),
                });
                const verifyData = await verifyRes.json().catch(() => null);
                if (verifyRes.ok && verifyData?.success && verifyData.paymentStatus === 'SUCCESS') {
                  finish(resultFromServer(verifyData, ''));
                } else if (verifyRes.status === 202 || verifyRes.status >= 500 || !verifyData) {
                  finish(await pollOrder(orderId));
                } else {
                  finish(resultFromServer({ ...verifyData, paymentStatus: verifyData?.paymentStatus || 'FAILED' }, 'Payment verification failed. Contact school office.'));
                }
              } catch {
                // Network dropped after paying: ask the server again; it reconciles with Razorpay.
                finish(await pollOrder(orderId));
              }
            },
            modal: {
              ondismiss: async () => {
                if (handlerFired) return;
                // Closing checkout never clears a fee. The server double-checks with Razorpay in case the money did go through.
                try {
                  const res = await fetch(getApiUrl(`/api/payments/razorpay/orders/${encodeURIComponent(orderId)}/cancel`), {
                    method: 'POST',
                    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
                    body: JSON.stringify({ reason: lastFailure ? 'failed' : 'dismissed' }),
                  });
                  const d = await res.json().catch(() => null);
                  const r = resultFromServer(d, lastFailure || 'Payment cancelled.');
                  if ((r.status === 'FAILED' || r.status === 'CANCELLED') && lastFailure) {
                    r.status = 'FAILED';
                    r.message = `Payment failed: ${lastFailure}. No fee was marked as paid.`;
                  }
                  finish(r);
                } catch {
                  finish({ success: false, status: lastFailure ? 'FAILED' : 'CANCELLED', orderId, message: lastFailure ? `Payment failed: ${lastFailure}` : 'Payment cancelled. No fee was marked as paid.' });
                }
              },
              escape: true,
              confirm_close: true,
            },
          };

          const rzp = new window.Razorpay(options);

          // A failed attempt keeps checkout open so the payer can retry; we only remember the reason.
          rzp.on('payment.failed', (response: any) => {
            lastFailure = response?.error?.description || 'Payment failed';
          });

          rzp.open();
        });

        setPaymentResult(result);
        return result;
      } catch (err: any) {
        const result: PaymentResult = {
          success: false,
          status: 'ERROR',
          message: err.message || 'An error occurred during payment.',
        };
        setPaymentResult(result);
        return result;
      } finally {
        setPaying(false);
      }
    },
    []
  );

  const payLedger = useCallback((ledgerId: string, studentId: string) => runPayment({ ledgerId, studentId }), [runPayment]);

  /** Online payments of this child that the server has not finished (e.g. the tab was closed while paying). */
  const fetchOpenPayments = useCallback(async (studentId: string): Promise<OpenOnlinePayment[]> => {
    if (!studentId) return [];
    try {
      const res = await fetch(getApiUrl(`/api/payments/razorpay/orders?studentId=${encodeURIComponent(studentId)}`), { headers: getAuthHeaders() });
      if (!res.ok) return [];
      const d = await res.json();
      return Array.isArray(d?.open) ? d.open : [];
    } catch {
      return [];
    }
  }, []);

  /** Re-checks one order with the server (which re-checks with Razorpay). */
  const refreshPayment = useCallback(async (orderId: string): Promise<PaymentResult> => {
    const d = await fetchOrderStatus(orderId);
    return d ? resultFromServer(d, 'Could not check the payment.') : { success: false, status: 'PENDING', orderId, message: 'Could not reach the school server.' };
  }, []);
  const payFull = useCallback((studentId: string) => runPayment({ studentId, payAll: true }), [runPayment]);

  return {
    /** Whether Razorpay is configured and available */
    enabled: config.enabled,
    /** Still loading config from server */
    loading,
    /** A payment is in progress (Checkout open or verifying) */
    paying,
    /** Last payment result */
    paymentResult,
    /** Clear the last result */
    clearResult: () => setPaymentResult(null),
    /** Start payment for a specific ledger bill */
    payLedger,
    /** Pay everything the child owes in one payment (the server adds up the bills and issues one receipt) */
    payFull,
    /** Unfinished online payments of a child (pending bank confirmation or never completed) */
    fetchOpenPayments,
    /** Re-check one payment with the server */
    refreshPayment,
    /** Show a result (e.g. after a pending payment is confirmed) */
    setPaymentResult,
    /** Razorpay public key */
    keyId: config.keyId,
  };
}
