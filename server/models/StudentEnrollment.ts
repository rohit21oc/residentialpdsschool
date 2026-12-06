import mongoose, { Schema } from 'mongoose';

/**
 * Session-wise enrollment history, kept apart from the main student profile.
 * The profile holds the CURRENT class, section and roll number; each row here records one stay in a
 * class for one academic session (opened at admission, promotion or re-admission; closed when the
 * student is promoted, withdrawn, graduated or transferred). Closed rows are never rewritten.
 */
const StudentEnrollmentSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    studentId: { type: String, required: true, index: true },
    studentName: { type: String, trim: true },
    admissionNumber: { type: String, trim: true, index: true },
    /** 1 for the first enrollment, 2 after the first re-admission, and so on. */
    admissionSequence: { type: Number, default: 1 },
    academicSession: { type: String, required: true, index: true },
    classId: { type: String, index: true },
    className: { type: String },
    section: { type: String },
    rollNumber: { type: String },
    status: { type: String, enum: ['OPEN', 'CLOSED'], default: 'OPEN', index: true },
    startDate: { type: String, required: true },
    endDate: { type: String },
    /** How the enrollment ended: PROMOTED, WITHDRAWN, GRADUATED, TRANSFERRED or CLASS_CHANGED. */
    outcome: { type: String },
    closedReason: { type: String },
    openedBy: { type: String },
    closedBy: { type: String },
    /** Transfer certificate details, set when the enrollment closes as TRANSFERRED. */
    transfer: { type: Schema.Types.Mixed },
    openedAt: { type: String },
    closedAt: { type: String },
  },
  { timestamps: true, collection: 'student_enrollments' }
);

StudentEnrollmentSchema.index({ studentId: 1, status: 1 });

export const StudentEnrollmentModel: mongoose.Model<any> =
  mongoose.models.StudentEnrollment || mongoose.model('StudentEnrollment', StudentEnrollmentSchema);
