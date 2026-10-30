/**
 * Reverses ONE online (Razorpay) fee payment that should not have been booked — e.g. one recorded by the old app
 * before payments were verified on the server. The bill(s) go back to unpaid / due, and the receipt is removed
 * from the fee records, but NOTHING is lost: the receipt and the bills as they were are copied into backup
 * collections first, and an audit log entry is written.
 *
 *   STOP the app first (the running server keeps fees in memory and would write the old values back):
 *     pm2 stop / kill the node dist/server.cjs process
 *   Look (changes nothing):
 *     node scripts/reverse-online-payment.mjs --adm 64010027
 *   Reverse one receipt:
 *     node scripts/reverse-online-payment.mjs --adm 64010027 --receipt REC-2026-0123 --apply
 *   Then start the app again.
 *
 * Reads MONGODB_URI from .env (same as the server).
 */
import 'dotenv/config';
import mongoose from 'mongoose';

const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(`--${name}`); return i !== -1 ? args[i + 1] : undefined; };
const adm = arg('adm');
const receipt = arg('receipt');
const APPLY = args.includes('--apply');
const by = arg('by') || 'Admin (script)';
const reason = arg('reason') || 'Online payment recorded by the old app without server verification — reversed';

if (!adm) { console.error('Usage: node scripts/reverse-online-payment.mjs --adm <admission no> [--receipt REC-...] [--apply]'); process.exit(2); }
const uri = process.env.MONGODB_URI;
if (!uri) { console.error('MONGODB_URI is not set (put it in .env).'); process.exit(2); }

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(v * 100) / 100;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
const db = mongoose.connection.db;
try {
  const student = await db.collection('students').findOne({ admissionNumber: String(adm) });
  if (!student) throw new Error(`No student with admission number ${adm}.`);
  console.log(`Student: ${student.name} — ${student.className}-${student.section} — adm ${student.admissionNumber} (id ${student.id})`);

  const online = await db.collection('fee_payments').find({
    studentId: student.id,
    $or: [{ razorpayPaymentId: { $exists: true, $ne: '' } }, { collectedBy: /razorpay/i }],
  }).sort({ paymentDate: -1 }).toArray();
  if (!online.length) throw new Error('This student has no online (Razorpay) payment records.');
  console.log('\nOnline payments of this student:');
  for (const p of online) console.log(`  ${p.receiptNumber}  ₹${p.amount}  ${p.paymentDate}  ${p.razorpayPaymentId || p.transactionReference || ''}  ${p.feeMonth || p.feeType || ''}`);

  const pay = receipt ? online.find((p) => p.receiptNumber === receipt) : online.length === 1 ? online[0] : null;
  if (!pay) {
    console.log(receipt ? `\nReceipt ${receipt} is not one of the online payments above.` : '\nMore than one online payment: add --receipt <number> to pick the one to reverse.');
    process.exitCode = 1;
  } else {
    const bills = await db.collection('fee_ledgers').find({ studentId: student.id, receiptNumber: pay.receiptNumber }).toArray();
    if (!bills.length) throw new Error(`No bill points at receipt ${pay.receiptNumber}; nothing to reverse automatically.`);

    // How much of the receipt went to each bill: one bill = the whole amount; several = the receipt's breakdown.
    const share = new Map();
    if (bills.length === 1) share.set(bills[0].id, num(pay.amount));
    else {
      const parts = Array.isArray(pay.breakdown) ? [...pay.breakdown] : [];
      for (const b of bills) {
        const label = b.feeMonth || b.feeType || 'School fee';
        const i = parts.findIndex((x) => x.head === label);
        if (i === -1) throw new Error(`Cannot match bill "${label}" to the receipt breakdown; reverse it by hand.`);
        share.set(b.id, num(parts[i].amount));
        parts.splice(i, 1);
      }
    }
    const total = round2([...share.values()].reduce((s, v) => s + v, 0));
    if (Math.abs(total - num(pay.amount)) > 0.01) throw new Error(`Bill shares (₹${total}) do not add up to the receipt (₹${pay.amount}); reverse it by hand.`);

    const updates = bills.map((b) => {
      const back = share.get(b.id);
      const billTotal = num(b.total ?? b.totalAmount ?? b.amount);
      const paid = round2(Math.max(0, num(b.paidAmount) - back));
      const pending = round2(Math.max(0, billTotal - paid));
      const status = pending <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : b.dueDate && b.dueDate < today ? 'OVERDUE' : 'PENDING';
      return {
        before: b,
        set: {
          paidAmount: paid,
          pendingAmount: pending,
          status,
          receiptNumber: '',
          paymentDate: '',
          paymentMethod: '',
          transactionReference: '',
          collectedBy: '',
          remarks: `${b.remarks ? `${b.remarks} | ` : ''}Reversed ${pay.receiptNumber} (₹${back}) on ${today}: ${reason}`,
          updatedAt: new Date().toISOString(),
        },
      };
    });

    console.log(`\nReceipt ${pay.receiptNumber} (₹${pay.amount}) will be reversed:`);
    for (const u of updates) {
      console.log(`  ${u.before.feeMonth || u.before.feeType}: paid ₹${num(u.before.paidAmount)} → ₹${u.set.paidAmount}, due ₹${num(u.before.pendingAmount)} → ₹${u.set.pendingAmount}, ${u.before.status} → ${u.set.status}`);
    }

    if (!APPLY) {
      console.log('\nDry run only. Nothing was changed. Stop the app, then run again with --apply.');
    } else {
      const now = new Date().toISOString();
      const strip = ({ _id, ...rest }) => rest;
      await db.collection('fee_payments_reversed').insertOne({ ...strip(pay), originalId: String(pay._id), reversedAt: now, reversedBy: by, reverseReason: reason });
      await db.collection('fee_ledgers_backup').insertMany(bills.map((b) => ({ ...strip(b), originalId: String(b._id), backupOf: pay.receiptNumber, backedUpAt: now })));
      for (const u of updates) await db.collection('fee_ledgers').updateOne({ id: u.before.id }, { $set: u.set });
      await db.collection('fee_payments').deleteOne({ _id: pay._id });
      if (pay.razorpayPaymentId) {
        await db.collection('payment_orders').updateOne(
          { paymentId: pay.razorpayPaymentId },
          { $set: { status: 'REFUNDED', reconciliationRequired: true, reconciliationNote: `Reversed by ${by} on ${today}: ${reason}`, updatedAt: now } }
        );
      }
      await db.collection('audit_logs').insertOne({
        id: `audit-reverse-${Date.now()}`,
        timestamp: now,
        userName: by,
        userRole: 'SUPER_ADMIN',
        role: 'SUPER_ADMIN',
        action: 'FEE_ONLINE_PAYMENT_REVERSED',
        entity: 'FeePayment',
        entityId: pay.receiptNumber,
        details: `Reversed online receipt ${pay.receiptNumber} (₹${pay.amount}, ${pay.razorpayPaymentId || pay.transactionReference || ''}) for ${student.name} (adm ${student.admissionNumber}). ${reason}. Copies kept in fee_payments_reversed / fee_ledgers_backup.`,
        ipAddress: '127.0.0.1',
        metadata: { bills: updates.map((u) => ({ id: u.before.id, before: { paidAmount: u.before.paidAmount, pendingAmount: u.before.pendingAmount, status: u.before.status }, after: { paidAmount: u.set.paidAmount, pendingAmount: u.set.pendingAmount, status: u.set.status } })) },
      });
      console.log('\nDone. The fee is due again. Start the app; it recalculates late fees on its next fee check.');
    }
  }
} catch (err) {
  console.error('\nERROR:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
