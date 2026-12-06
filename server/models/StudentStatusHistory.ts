import mongoose, { Schema } from 'mongoose';

/**
 * One row per student status change. Append-only: rows are never edited or deleted, so the school can
 * always see who moved a student from which status to which, when, and who approved it.
 */
const StudentStatusHistorySchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    studentId: { type: String, required: true, index: true },
    studentName: { type: String, required: true, trim: true },
    admissionNumber: { type: String, trim: true, index: true },
    oldStatus: { type: String, required: true },
    newStatus: { type: String, required: true, index: true },
    reason: { type: String, required: true, trim: true },
    remarks: { type: String, trim: true },
    effectiveDate: { type: String, required: true, index: true },
    changedBy: { type: String, required: true },
    changedById: { type: String },
    changedByRole: { type: String },
    approvedBy: { type: String },
    approvedByRole: { type: String },
    timestamp: { type: String, required: true, index: true },
    source: { type: String, enum: ['MANUAL', 'SYSTEM', 'READMISSION', 'REQUEST_APPROVAL'], default: 'MANUAL' },
    enrollmentId: { type: String, index: true },
    requestId: { type: String },
    details: { type: Schema.Types.Mixed },
  },
  { timestamps: true, collection: 'student_status_history' }
);

export const StudentStatusHistoryModel: mongoose.Model<any> =
  mongoose.models.StudentStatusHistory || mongoose.model('StudentStatusHistory', StudentStatusHistorySchema);
