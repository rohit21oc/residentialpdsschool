import mongoose, { Schema } from 'mongoose';

const StaffSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    employeeId: { type: String, required: true, unique: true, index: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    phone: { type: String, required: true, trim: true, index: true },
    role: { type: String, required: true, index: true },
    systemRole: {
      type: String,
      enum: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'TEACHER', 'HOSTEL_WARDEN', 'TRANSPORT_MANAGER', 'HR_STAFF'],
      default: 'TEACHER',
      index: true,
    },
    designation: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    subjects: [{ type: String }],
    qualification: { type: String, required: true },
    experienceYears: { type: Number, default: 0 },
    joiningDate: { type: String, required: true },
    salary: { type: Number, default: 0 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'Active', 'Inactive'], default: 'ACTIVE', index: true },
    photo: { type: String },
    photoFileKey: { type: String },
    address: { type: String },
    dob: { type: String },
    gender: { type: String },
    bloodGroup: { type: String },
    emergencyContact: { type: String },
    assignedClasses: [{ type: String }],
    loginEnabled: { type: Boolean, default: true },
    accountStatus: { type: String, default: 'ACTIVE' },
    passwordHash: { type: String },
    lastLoginAt: { type: String },
    failedLoginAttempts: { type: Number, default: 0 },
    lockoutUntil: { type: Number },
    passwordResetToken: { type: String },
    passwordResetTokenHash: { type: String },
    passwordResetExpires: { type: Number },
    attachedDocuments: [Schema.Types.Mixed],
    biometricId: { type: String },
  },
  {
    timestamps: true,
    collection: 'staff',
  }
);

export const StaffModel: mongoose.Model<any> = mongoose.models.Staff || mongoose.model('Staff', StaffSchema);
