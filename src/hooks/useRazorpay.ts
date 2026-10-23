/**
 * useRazorpay — hook to manage Razorpay Checkout on the web.
 *
 * 1. Loads the Razorpay Checkout.js script once.
 * 2. Fetches the Razorpay config (key, school name) from backend.
 * 3. Provides `payLedger(ledgerId, studentId)` and `payFull(studentId)` — creates an order on the
 *    server, opens Checkout, and verifies the payment server-side on success.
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

export interface PaymentResult {
  success: boolean;
  receiptNumber?: string;
  message?: string;
  ledger?: any;
  ledgers?: any[];
  payment?: any;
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
          throw new Error(orderData.error || 'Failed to create payment order.');
        }

        // 3. Open Razorpay Checkout
        const result = await new Promise<PaymentResult>((resolve) => {
          const options = {
            key: cfg.keyId,
            amount: orderData.amountPaise,
            currency: orderData.currency || 'INR',
            name: cfg.schoolName || 'School Fee Payment',
            description: payAll
              ? `Full fee payment — ₹${orderData.amount}${orderData.billCount ? ` (${orderData.billCount} bill${orderData.billCount === 1 ? '' : 's'})` : ''}`
              : `Fee: ${orderData.feeMonth || 'School Fee'} — ₹${orderData.amount}`,
            image: cfg.schoolLogo || undefined,
            order_id: orderData.orderId,
            prefill: {
              name: orderData.studentName || '',
              email: orderData.studentEmail || '',
              contact: orderData.studentPhone || '',
            },
            notes: payAll ? { payAll: '1', studentId } : { ledgerId: ledgerId || '', studentId },
            theme: { color: '#1e40af' },
            handler: async (response: any) => {
              // 4. Verify on server
              try {
                const verifyRes = await fetch(getApiUrl('/api/payments/razorpay/verify'), {
                  method: 'POST',
                  headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                    ledgerId,
                    studentId,
                    ...(payAll ? { payAll: true } : {}),
                  }),
                });
                const verifyData = await verifyRes.json();
                if (verifyRes.ok && verifyData.success) {
                  resolve({
                    success: true,
                    receiptNumber: verifyData.receiptNumber,
                    ledger: verifyData.ledger,
                    ledgers: verifyData.ledgers,
                    payment: verifyData.payment,
                    message: `Payment successful! Receipt: ${verifyData.receiptNumber}`,
                  });
                } else {
                  resolve({
                    success: false,
                    message: verifyData.error || 'Payment verification failed. Contact school office.',
                  });
                }
              } catch (err: any) {
                resolve({
                  success: false,
                  message: 'Payment was received but verification failed. Contact school office with your payment ID.',
                });
              }
            },
            modal: {
              ondismiss: () => {
                resolve({ success: false, message: 'Payment cancelled.' });
              },
              escape: true,
              confirm_close: true,
            },
          };

          const rzp = new window.Razorpay(options);

          rzp.on('payment.failed', (response: any) => {
            resolve({
              success: false,
              message: response.error?.description || 'Payment failed. Please try again.',
            });
          });

          rzp.open();
        });

        setPaymentResult(result);
        return result;
      } catch (err: any) {
        const result: PaymentResult = {
          success: false,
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
    /** Razorpay public key */
    keyId: config.keyId,
  };
}
