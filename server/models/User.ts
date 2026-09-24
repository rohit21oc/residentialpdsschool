import mongoose, { Schema, Document } from 'mongoose';
import { UserRole } from '../../src/types/index.ts';

export interface UserDoc extends Document {
  id: string;
  username?: string;
  name: string;
  email?: string;
  phone?: string;
  role: UserRole;
  passwordHash: string;
  employeeId?: string;
  studentId?: string;
  linkedStudentIds?: string[];
  activeStudentId?: string;
  avatar?: string;
  photo?: string;
  photoFileKey?: string;
  address?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  accountStatus?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  loginEnabled: boolean;
  failedLoginAttempts: number;
  lockoutUntil?: Date;
  passwordResetToken?: string;
  passwordResetTokenHash?: string;
  passwordResetExpires?: Date;
  lastLoginAt?: Date;
  userType: 'ADMIN' | 'STAFF' | 'STUDENT' | 'PARENT';
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    username: { type: String, lowercase: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true, index: true },
    phone: { type: String, trim: true, index: true },
    role: {
      type: String,
      required: true,
      enum: [
        'SUPER_ADMIN',
        'SCHOOL_ADMIN',
        'PRINCIPAL',
        'ACCOUNTANT',
        'TEACHER',
        'HOSTEL_WARDEN',
        'TRANSPORT_MANAGER',
        'HR_STAFF',
        'ACADEMIC_COORDINATOR',
        'VICE_PRINCIPAL',
        'PARENT',
        'STUDENT',
      ],
      index: true,
    },
    passwordHash: { type: String, required: true },
    employeeId: { type: String, index: true },
    studentId: { type: String, index: true },
    linkedStudentIds: [{ type: String }],
    activeStudentId: { type: String },
    avatar: { type: String },
    photo: { type: String },
    photoFileKey: { type: String },
    address: { type: String },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      index: true,
    },
    accountStatus: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
    },
    loginEnabled: { type: Boolean, default: true },
    failedLoginAttempts: { type: Number, default: 0 },
    lockoutUntil: { type: Date },
    passwordResetToken: { type: String },
    passwordResetTokenHash: { type: String },
    passwordResetExpires: { type: Date },
    lastLoginAt: { type: Date },
    userType: {
      type: String,
      enum: ['ADMIN', 'STAFF', 'STUDENT', 'PARENT'],
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

UserSchema.index({ email: 1, userType: 1 });
UserSchema.index({ phone: 1, userType: 1 });

export const UserModel: mongoose.Model<any> = mongoose.models.User || mongoose.model('User', UserSchema);
