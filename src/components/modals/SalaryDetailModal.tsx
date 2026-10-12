import React from 'react';
import { X, CheckCircle2, Clock, AlertCircle, Printer, CreditCard, Calendar, ShieldCheck, History } from 'lucide-react';
import { StaffPayrollRecord } from '../../types';

interface SalaryDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: StaffPayrollRecord;
  onMarkPaidClick?: (record: StaffPayrollRecord) => void;
  onPrintClick?: (record: StaffPayrollRecord) => void;
  canManage?: boolean;
}

export const SalaryDetailModal: React.FC<SalaryDetailModalProps> = ({
  isOpen,
  onClose,
  record,
  onMarkPaidClick,
  onPrintClick,
  canManage = false,
}) => {
  if (!isOpen || !record) return null;

  const monthlySalary = record.monthlySalary || record.basicSalary || 0;
  const dailyRate = record.dailySalary || (monthlySalary > 0 ? Math.round((monthlySalary / 30) * 100) / 100 : 0);
  const lateDays = record.lateDays || 0;
  const lateDeduction = record.lateDeduction ?? Math.round((dailyRate * 0.25 * lateDays) * 100) / 100;
  const unpaidDays = record.unpaidLeaveDays || 0;
  const unpaidDeduction = record.unpaidLeaveDeduction ?? Math.round((dailyRate * unpaidDays) * 100) / 100;
  const otherDeductions = record.otherDeductions || 0;
  const totalDeductions = record.totalDeductions ?? Math.round((lateDeduction + unpaidDeduction + otherDeductions) * 100) / 100;
  const netSalary = record.netSalary ?? Math.max(0, Math.round((monthlySalary - totalDeductions) * 100) / 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div>
            <span className="text-[10px] text-blue-400 font-bold uppercase tracking-wider block">
              Salary Breakdown & Calculation Register
            </span>
            <h3 className="text-base font-bold text-white tracking-tight">
              {record.staffName} • {record.month}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6 text-xs text-slate-700">
          {/* Identity & Status */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Employee ID</span>
              <strong className="font-mono text-slate-900">{record.employeeId}</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">UAN Number</span>
              <strong className="font-mono text-slate-900">{record.uanNumber || 'Not provided'}</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Designation</span>
              <span className="font-medium text-slate-800">{record.designation || 'Staff'}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Payment Status</span>
              <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                record.paymentStatus === 'PAID'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-amber-100 text-amber-800 border border-amber-300'
              }`}>
                {record.paymentStatus || 'PENDING'}
              </span>
            </div>
          </div>

          {/* Daily Rate Formula Card */}
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-blue-950 text-xs">Standard Daily Salary Formula</span>
              <span className="text-[10px] font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                Daily Rate = Monthly Salary ÷ 30
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 pt-1">
              <div>
                <span className="text-[10px] text-slate-500 block">Configured Monthly Salary</span>
                <strong className="text-slate-900 font-mono text-sm">₹{monthlySalary.toLocaleString('en-IN')}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Standard Working Days</span>
                <strong className="text-slate-900 text-sm">30 Days</strong>
              </div>
              <div>
                <span className="text-[10px] text-blue-700 font-bold block">Daily Salary Rate</span>
                <strong className="text-blue-900 font-mono text-sm font-black">₹{dailyRate.toLocaleString('en-IN')}</strong>
              </div>
            </div>
          </div>

          {/* Deduction Breakdown Details */}
          <div className="border border-slate-200 rounded-xl overflow-hidden space-y-0">
            <div className="bg-slate-100 px-4 py-2.5 font-bold text-slate-900 text-xs flex justify-between items-center">
              <span>Attendance-Based Salary Deductions Breakdown</span>
              <span className="text-[10px] text-slate-500 font-normal">CBSE / Institutional Policy</span>
            </div>

            <div className="divide-y divide-slate-100 p-4 space-y-3">
              {/* Late Arrival Deduction */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-1">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">A. Late Arrival Penalty</span>
                    <span className="text-[10px] font-mono text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                      {lateDays} qualifying late day(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Formula: (Monthly Salary ÷ 30) × 0.25 × {lateDays} days = ₹{dailyRate} × 0.25 × {lateDays}
                  </p>
                </div>
                <div className="text-right">
                  <span className="font-mono font-bold text-rose-700 text-sm">
                    -₹{lateDeduction.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Unpaid Leave Deduction */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">B. Unpaid Leave / Absence</span>
                    <span className="text-[10px] font-mono text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                      {unpaidDays} unpaid day(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Formula: (Monthly Salary ÷ 30) × {unpaidDays} days = ₹{dailyRate} × {unpaidDays} (excludes holidays & approved paid leaves)
                  </p>
                </div>
                <div className="text-right">
                  <span className="font-mono font-bold text-rose-700 text-sm">
                    -₹{unpaidDeduction.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Other Deductions */}
              {otherDeductions > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-3">
                  <div>
                    <span className="font-bold text-slate-800">C. Other Authorized Deductions</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">Statutory / Advance / Approved deductions</p>
                  </div>
                  <div className="text-right">
                    <span className="font-mono font-bold text-rose-700 text-sm">
                      -₹{otherDeductions.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-rose-50/70 px-4 py-2.5 border-t border-rose-200 flex justify-between items-center text-xs font-bold text-rose-950">
              <span>Total Deductions Applied</span>
              <span className="font-mono text-sm font-black text-rose-800">
                -₹{totalDeductions.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Final Net Payable Card */}
          <div className="p-4 rounded-xl bg-slate-900 text-white flex items-center justify-between shadow-xs">
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">
                Net Disbursable Salary
              </span>
              <span className="text-xs text-slate-300">
                ₹{monthlySalary.toLocaleString('en-IN')} (Eligible) - ₹{totalDeductions.toLocaleString('en-IN')} (Deductions)
              </span>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black font-mono text-emerald-400">
                ₹{netSalary.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Payment Details if Paid */}
          {record.paymentStatus === 'PAID' && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2 text-emerald-950 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Payment Settlement Record</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                <div>
                  <span className="text-[10px] text-slate-500 block">Payment Mode:</span>
                  <strong>{record.paymentMethod || 'BANK_TRANSFER'}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Payment Date:</span>
                  <strong>{record.paymentDate}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Transaction Ref:</span>
                  <strong className="font-mono">{record.transactionReference || 'N/A'}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Disbursed By:</span>
                  <strong>{record.paidByName || 'Authorized Officer'}</strong>
                </div>
              </div>
            </div>
          )}

          {/* Audit Trail */}
          {record.auditLog && record.auditLog.length > 0 && (
            <div className="space-y-2 pt-1">
              <span className="text-[11px] font-bold text-slate-900 uppercase tracking-wider block">
                Audit Trail & History
              </span>
              <div className="space-y-1.5">
                {record.auditLog.map((log, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] flex items-center justify-between">
                    <div>
                      <strong className="text-slate-800">{log.action}: </strong>
                      <span className="text-slate-600">{log.details}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                      {log.performedBy} • {new Date(log.timestamp || Date.now()).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <div className="text-[11px] text-slate-500">
            {record.salarySlipNumber && `Slip No: ${record.salarySlipNumber}`}
          </div>
          <div className="flex items-center gap-2">
            {onPrintClick && (
              <button
                type="button"
                onClick={() => onPrintClick(record)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition-colors border border-slate-300"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Salary Slip</span>
              </button>
            )}

            {canManage && record.paymentStatus !== 'PAID' && onMarkPaidClick && (
              <button
                type="button"
                onClick={() => onMarkPaidClick(record)}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Mark Salary as Paid</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
