import React, { useState } from 'react';
import { X, CheckCircle2, CreditCard, AlertCircle, Banknote } from 'lucide-react';
import { StaffPayrollRecord } from '../../types';
import { api } from '../../services/api';

interface MarkSalaryPaidModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: StaffPayrollRecord;
  onSuccess: (updated: StaffPayrollRecord) => void;
}

export const MarkSalaryPaidModal: React.FC<MarkSalaryPaidModalProps> = ({
  isOpen,
  onClose,
  record,
  onSuccess,
}) => {
  // Today in the school's timezone; a payment cannot be dated in the future.
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  // Hooks run before any early return (React requires the same hooks on every render).
  const [paymentMethod, setPaymentMethod] = useState<'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'CASH'>('BANK_TRANSFER');
  const [paymentDate, setPaymentDate] = useState(todayStr);
  // Left empty: only the reference of the real transfer/cheque is recorded, never a generated one.
  const [transactionReference, setTransactionReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !record) return null;
  const referenceRequired = paymentMethod !== 'CASH';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (referenceRequired && !transactionReference.trim()) {
      setErrorMessage('Enter the UTR / transaction or cheque number for this payment.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await api.markSalaryAsPaidAsync(record.id, {
        paymentMethod,
        paymentDate,
        transactionReference: transactionReference.trim() || undefined,
        remarks: remarks.trim() || undefined,
      });

      if (res.success && res.record) {
        onSuccess(res.record);
        onClose();
      } else {
        setErrorMessage(res.error || 'Failed to mark salary as paid');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Network error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-600/30 text-emerald-400 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">Record Salary Payment</h3>
              <p className="text-[11px] text-slate-400">
                {record.staffName} • {record.month}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Payable Summary Banner */}
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-emerald-700 block">Net Payable Amount</span>
              <span className="text-[11px] text-emerald-900 font-medium">Disbursal after attendance deductions</span>
            </div>
            <span className="text-xl font-black font-mono text-emerald-700">
              ₹{(record.netSalary || 0).toLocaleString('en-IN')}
            </span>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Payment Method <span className="text-rose-600">*</span>
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as any)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white font-medium"
            >
              <option value="BANK_TRANSFER">Bank Transfer / NEFT / RTGS (CMS)</option>
              <option value="UPI">UPI Direct Settlement</option>
              <option value="CHEQUE">Bank Cheque</option>
              <option value="CASH">Institutional Cash Counter</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Payment Disbursal Date <span className="text-rose-600">*</span>
            </label>
            <input
              type="date"
              required
              max={todayStr}
              min={record.salaryPeriodStart || undefined}
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-medium"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {referenceRequired ? 'Transaction Reference (UTR / Cheque No.)' : 'Cash Voucher No. (optional)'}{' '}
              {referenceRequired && <span className="text-rose-600">*</span>}
            </label>
            <input
              type="text"
              required={referenceRequired}
              maxLength={100}
              placeholder={referenceRequired ? 'e.g. UTR / NEFT / cheque number' : 'Optional'}
              value={transactionReference}
              onChange={(e) => setTransactionReference(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Remarks & Accounting Notes (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Direct salary settlement for academic staff"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Confirming...' : `Confirm Payment (₹${(record.netSalary || 0).toLocaleString('en-IN')})`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
