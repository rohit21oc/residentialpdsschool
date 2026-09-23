import mongoose, { Schema } from 'mongoose';

const AuditLogSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    timestamp: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, required: true },
    userRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    details: { type: String, required: true },
    ipAddress: { type: String },
    userAgent: { type: String },
    metadata: { type: Schema.Types.Mixed },
  },
  {
    timestamps: true,
    collection: 'audit_logs',
  }
);

AuditLogSchema.index({ userId: 1, timestamp: -1 });

export const AuditLogModel: mongoose.Model<any> =
  mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
