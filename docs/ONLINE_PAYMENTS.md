# Online fee payments (Razorpay) — how it works and how to set it up

**The rule:** a fee becomes PAID only after the school server has confirmed with Razorpay that the exact amount
was **captured**, in **INR**, for an order the **server created** for that student. A browser or app callback, a
closed checkout, an authorised-but-not-captured payment, or an unsigned webhook can never clear a fee.

## Root cause of the old "fee cleared without a real payment" bug

The old `/api/payments/razorpay/verify` and webhook code checked the signature and that the payment was captured,
but then took **which bill to clear from the browser** (`ledgerId` / `studentId` in the request body, or in the
payment's `notes`, which the checkout page itself sets). It never compared the payment with the order the server
had created: not the amount, not the bill, not the child. So:

* a captured payment of **₹1** (or for any cheap bill) could be "verified" against a **different, bigger bill** —
  even a bill of **another family's child** (no ownership check on the bill in that path), which was marked paid;
* a refunded payment still passed (Razorpay keeps `captured: true` on refunds; `status` was not checked);
* orders lived only in server memory, so after a restart there was no record of what an order was for;
* the mobile app showed "Payment successful!" from **Razorpay's order status**, not from the school server, so it
  could say "paid" while the fee had not been booked (and the status endpoint answered for any order id, for anyone).

Reproduced on the old code: an order for a ₹2,250 bill, paid ₹1, verified with another student's bill id →
HTTP 200, that other bill booked. Fixed in this change; the attack is now a test.

## Lifecycle (stored in `payment_orders`)

| Status | Meaning | Fee |
|---|---|---|
| `INITIATED` | Server created the Razorpay order; checkout not finished | unpaid |
| `PENDING` | A payment exists but is not captured (authorised / bank processing) | unpaid |
| `SUCCESS` | Captured + verified by the server; receipt issued | **paid** |
| `FAILED` | Razorpay reported the attempt failed | unpaid |
| `CANCELLED` | Payer closed checkout and Razorpay has no captured payment | unpaid |
| `EXPIRED` | Not paid within 30 minutes (background check) | unpaid |
| `REFUNDED` | Refunded at Razorpay after SUCCESS (receipt kept; office reverses it with Refund) | as booked |

`SUCCESS` can only become `REFUNDED`. A late capture can still move `FAILED`/`CANCELLED`/`EXPIRED` to `SUCCESS`
(Razorpay allows retries on the same order, and a webhook may arrive after the tab was closed) — a captured
payment is never lost.

## Flow

1. Parent/student picks a child and a bill (or "Pay full"). `POST /api/payments/razorpay/create-order`
   — RBAC: the parent must be linked to the child, a student can only pay their own fees, staff need `fees.collect`.
   The server computes the amount from its own ledger (paise). An optional `amount` can only *lower* a single-bill
   payment (part payment, ₹1 … outstanding). If a payment for any of these bills is `PENDING`, it answers **409**
   (no double payment). An unpaid `INITIATED` order for exactly the same bills and amount is reused.
2. The order is stored (`INITIATED`); the fee ledger is untouched.
3. Website opens Razorpay Checkout; the app opens the hosted page
   `/api/payments/razorpay/checkout-page?orderId=…&ct=…` (`ct` = 30-minute token for that one order, so the app's
   login token is never put in a URL; amount/description come from the stored order, never from the URL).
4. After paying, the browser sends **only** `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature` to
   `POST /api/payments/razorpay/verify` (website) or `/checkout-verify` (hosted page).
5. Server: order must exist in `payment_orders` (else 404) → caller must own the order's child → HMAC-SHA256
   signature with the key secret → fetch the payment from Razorpay → `order_id` matches, `status === 'captured'`,
   amount (paise) equals the stored order amount, currency INR. Authorised → `PENDING` (202). Failed → `FAILED`.
6. `settleOrder()` books it: one child at a time (in-process lock), idempotent on the payment id, never more than
   what is still owed (excess → `reconciliationRequired` + audit). One receipt; bills, receipt and order are written
   in **one MongoDB transaction** when the cluster supports it (Atlas does); otherwise sequential writes guarded by
   a conditional claim on the order and unique indexes.

**Webhook** `POST /api/payments/razorpay/webhook`: HMAC-SHA256 of the **raw body** with the webhook secret
(`X-Razorpay-Signature`); unsigned/invalid → 400. Deduplicated by `X-Razorpay-Event-Id` (`razorpay_webhook_events`).
`payment.captured` / `order.paid` → same checks + `settleOrder()`. `payment.authorized` → `PENDING` only.
`payment.failed` → `FAILED`. `refund.processed` / `payment.refunded` → `REFUNDED` (full refund) or audit note.
Processing errors return 500 so Razorpay retries; a retry is safe.

**Reconciliation:** `GET /api/payments/razorpay/orders/:orderId` (and the legacy `/status/:orderId`, which older app
builds read — it now says `paid` only after server verification), `GET /api/payments/razorpay/orders?studentId=`
(website/app call this when Fees opens, so a closed tab / killed app / lost network is picked up),
`POST /api/payments/razorpay/orders/:orderId/cancel` (checkout closed; the server checks Razorpay first) and a
background sweep every 5 minutes all ask Razorpay for the order's payments (`GET /orders/:id/payments`).

## Environment variables (server only)

```
RAZORPAY_MODE=test            # or live
RAZORPAY_TEST_KEY_ID=rzp_test_…
RAZORPAY_TEST_KEY_SECRET=…
RAZORPAY_TEST_WEBHOOK_SECRET=…
RAZORPAY_LIVE_KEY_ID=rzp_live_…
RAZORPAY_LIVE_KEY_SECRET=…
RAZORPAY_LIVE_WEBHOOK_SECRET=…
```
The older `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` still work as a fallback. A key that
does not match the mode switches online payment off (logged at start-up). `RAZORPAY_TEST_API_URL` is for local tests
only and is ignored unless it is a loopback address.

## Razorpay Dashboard → Webhooks (do this once in Test mode and once in Live mode)

* URL: `https://residentialpdsschool.in/api/payments/razorpay/webhook`
* Secret: any long random string; put the same value in `RAZORPAY_TEST_WEBHOOK_SECRET` / `RAZORPAY_LIVE_WEBHOOK_SECRET`
* Events: `payment.captured`, `payment.failed`, `payment.authorized`, `order.paid`, `refund.processed`
* Payment capture: keep **automatic capture** on (Settings → Payment Capture). With manual capture, fees stay
  `PENDING` until you capture in the dashboard.

## Tests

* `npm run verify:payment-rules` — offline rules (lifecycle, capture check, expiry, lock, HMAC).
* `npm run verify:payment-security` — the 15 required scenarios + extras against a local server and a fake Razorpay.
* `npm run verify:pay-full-api` — "pay full", receipts and download links.
