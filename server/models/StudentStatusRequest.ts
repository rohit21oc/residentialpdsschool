import mongoose, { Schema } from 'mongoose';

/** A status change waiting for approval (filed by someone who cannot approve it themselves). */
const StudentStatusRequestSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    studentId: { type: String, required: true, index: true },
    studentName: { type: String, trim: true },
    admissionNumber: { type: String, trim: true },
    className: { type: String },
    section: { type: String },
    fromStatus: { type: String, required: true },
    toStatus: { type: String, required: true },
    /** The validated form fields (reason, effective date, suspension and transfer details...). */
    input: { type: Schema.Types.Mixed, required: true },
    state: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'], default: 'PENDING', index: true },
    requestedBy: { type: String, required: true },
    requestedById: { type: String },
    requestedByRole: { type: String },
    requestedAt: { type: String, required: true, index: true },
    decidedBy: { type: String },
    decidedById: { type: String },
    decidedByRole: { type: String },
    decidedAt: { type: String },
    decisionRemarks: { type: String },
  },
  { timestamps: true, collection: 'student_status_requests' }
);

export const StudentStatusRequestModel: mongoose.Model<any> =
  mongoose.models.StudentStatusRequest || mongoose.model('StudentStatusRequest', StudentStatusRequestSchema);
