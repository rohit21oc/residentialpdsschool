import mongoose, { Schema } from 'mongoose';

const StaffPayrollSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    staffId: { type: String, required: true, index: true },
    staffName: { type: String, required: true, trim: true },
    employeeId: { type: String, required: true, uppercase: true, trim: true, index: true },
    month: { type: String, required: true, index: true }, // e.g. "August 2026", "2026-08"
    year: { type: Number, required: true, index: true },
    basicSalary: { type: Number, required: true, min: 0 },
    allowances: {
      hra: { type: Number, default: 0 },
      da: { type: Number, default: 0 },
      ta: { type: Number, default: 0 },
      special: { type: Number, default: 0 },
      other: { type: Number, default: 0 },
    },
    deductions: {
      pf: { type: Number, default: 0 },
      tds: { type: Number, default: 0 },
      insurance: { type: Number, default: 0 },
      leaveDeduction: { type: Number, default: 0 },
      other: { type: Number, default: 0 },
    },
    totalAllowances: { type: Number, default: 0 },
    totalDeductions: { type: Number, default: 0 },
    netSalary: { type: Number, required: true, min: 0 },
    paymentStatus: {
      type: String,
      enum: ['PAID', 'PENDING', 'PROCESSING'],
      default: 'PAID',
      index: true,
    },
    paymentDate: { type: String },
    paymentMethod: {
      type: String,
      enum: ['BANK_TRANSFER', 'CHEQUE', 'UPI', 'CASH'],
      default: 'BANK_TRANSFER',
    },
    transactionReference: { type: String, trim: true },
    salarySlipNumber: { type: String, trim: true },
    remarks: { type: String, trim: true },
  },
  {
    timestamps: true,
    collection: 'staff_payroll',
  }
);

export const StaffPayrollModel: mongoose.Model<any> =
  mongoose.models.StaffPayroll || mongoose.model('StaffPayroll', StaffPayrollSchema);
