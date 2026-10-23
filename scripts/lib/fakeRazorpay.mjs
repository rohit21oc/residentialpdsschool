/**
 * A tiny fake Razorpay for local tests. It speaks just enough of the real API for the school server
 * (create order, read order, read payment) and has one extra endpoint, POST /__capture, that plays the part of
 * the customer paying: it makes a captured payment for an order and returns it with a valid signature.
 * Nothing here ever talks to the real Razorpay. Run it on its own:  node scripts/lib/fakeRazorpay.mjs [port]
 */
import crypto from 'node:crypto';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

export async function startFakeRazorpay({ port = 4599, keySecret = 'testsecret123' } = {}) {
  const orders = new Map();
  const payments = new Map();
  let seq = 0;

  /** The customer pays an order: a captured payment with EMPTY notes (like the real one may have) + a valid signature. */
  const capture = (orderId, amountPaise) => {
    const order = orders.get(orderId);
    if (!order) throw new Error(`unknown order ${orderId}`);
    const payment = { id: `pay_T${++seq}`, entity: 'payment', amount: amountPaise ?? order.amount, currency: 'INR', status: 'captured', order_id: orderId, method: 'upi', captured: true, notes: {}, created_at: Date.now() };
    payments.set(payment.id, payment);
    const signature = crypto.createHmac('sha256', keySecret).update(`${orderId}|${payment.id}`).digest('hex');
    return { payment, signature };
  };

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const send = (code, obj) => {
        res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' });
        res.end(JSON.stringify(obj));
      };
      if (req.method === 'OPTIONS') return send(204, {});
      if (req.method === 'POST' && url.pathname === '/__capture') {
        try {
          const { order_id, amount } = JSON.parse(body || '{}');
          const c = capture(order_id, amount);
          return send(200, { razorpay_order_id: order_id, razorpay_payment_id: c.payment.id, razorpay_signature: c.signature });
        } catch (e) { return send(400, { error: String(e.message || e) }); }
      }
      if (!String(req.headers.authorization || '').startsWith('Basic ')) return send(401, { error: 'no auth' });
      if (req.method === 'POST' && url.pathname === '/orders') {
        const o = JSON.parse(body);
        const id = `order_T${++seq}`;
        const order = { id, entity: 'order', amount: o.amount, amount_paid: 0, amount_due: o.amount, currency: o.currency, receipt: o.receipt, status: 'created', notes: o.notes || {}, created_at: Date.now() };
        orders.set(id, order);
        return send(200, order);
      }
      const m = /^\/(orders|payments)\/([^/]+)$/.exec(url.pathname);
      if (req.method === 'GET' && m) {
        const hit = (m[1] === 'orders' ? orders : payments).get(m[2]);
        if (hit && m[1] === 'orders') {
          // like Razorpay, an order whose payment was captured reads back as paid
          const paid = [...payments.values()].find((p) => p.order_id === hit.id && p.captured);
          if (paid) { hit.status = 'paid'; hit.amount_paid = paid.amount; hit.amount_due = 0; }
        }
        return hit ? send(200, hit) : send(404, { error: 'not found' });
      }
      return send(404, { error: 'unknown' });
    });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { orders, payments, capture, close: () => new Promise((r) => server.close(r)), port };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.argv[2] || process.env.FAKE_PORT || 4599);
  await startFakeRazorpay({ port, keySecret: process.env.RZP_KEY_SECRET || 'testsecret123' });
  console.log(`Fake Razorpay listening on http://127.0.0.1:${port}`);
}
