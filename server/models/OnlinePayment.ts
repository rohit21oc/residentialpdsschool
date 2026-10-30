import mongoose, { Schema } from 'mongoose';

/**
 * One Razorpay order the server created for a student's fees, and its lifecycle
 * (INITIATED → PENDING → SUCCESS / FAILED / CANCELLED / EXPIRED → REFUNDED).
 * The order id and the settling payment id are unique, so the same payment can never be booked twice.
 */
const PaymentOrderSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    orderId: { type: String, required: true, unique: true },
    studentId: { type: String, required: true, index: true },
    studentName: { type: String },
    payAll: { type: Boolean, default: false },
    ledgerIds: [{ type: String }],
    amountPaise: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    status: {
      type: String,
      required: true,
      enum: ['INITIATED', 'PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED'],
      index: true,
    },
    paymentId: { type: String },
    receiptNumber: { type: String },
    paidPaise: { type: Number },
    appliedPaise: { type: Number },
    unappliedPaise: { type: Number },
    reconciliationRequired: { type: Boolean, default: false },
    reconciliationNote: { type: String },
    verifiedVia: { type: String },
    attempts: [Schema.Types.Mixed],
    history: [Schema.Types.Mixed],
    createdBy: Schema.Types.Mixed,
    expiresAt: { type: String },
    lastReconciledAt: { type: String },
    legacy: { type: Boolean },
  },
  { timestamps: { createdAt: 'dbCreatedAt', updatedAt: 'dbUpdatedAt' }, collection: 'payment_orders', strict: false }
);
PaymentOrderSchema.index(
  { paymentId: 1 },
  { unique: true, partialFilterExpression: { paymentId: { $type: 'string' } }, name: 'uniq_settled_payment' }
);
PaymentOrderSchema.index({ status: 1, createdAt: 1 });

/** Every verified Razorpay webhook delivery, keyed by Razorpay's event id, so retries are processed once. */
const RazorpayWebhookEventSchema = new Schema(
  {
    eventId: { type: String, required: true, unique: true },
    event: { type: String },
    orderId: { type: String, index: true },
    paymentId: { type: String },
    outcome: { type: String },
    receivedAt: { type: String },
    processedAt: { type: String },
  },
  { collection: 'razorpay_webhook_events', strict: false }
);

export const PaymentOrderModel: mongoose.Model<any> =
  mongoose.models.PaymentOrder || mongoose.model('PaymentOrder', PaymentOrderSchema);
export const RazorpayWebhookEventModel: mongoose.Model<any> =
  mongoose.models.RazorpayWebhookEvent || mongoose.model('RazorpayWebhookEvent', RazorpayWebhookEventSchema);
