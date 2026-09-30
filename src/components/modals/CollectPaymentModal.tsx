import React, { useState, useEffect } from 'react';
import { X, CreditCard, DollarSign, AlertTriangle, CheckCircle2, ShieldAlert, Sparkles, User } from 'lucide-react';
import { Student, FeeLedgerEntry, FeePayment } from '../../types';
import { api } from '../../services/api';
import { getFileContentUrl } from '../../services/apiConfig';
import { fileUploadService } from '../../services/fileUploadService';

interface CollectPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student;
  ledgers: FeeLedgerEntry[];
  initialSelectedLedger?: FeeLedgerEntry | null;
  onPaymentSuccess: (payment: FeePayment, updatedLedger: FeeLedgerEntry) => void;
}

export const CollectPaymentModal: React.FC<CollectPaymentModalProps> = ({
  isOpen,
  onClose,
  student,
  ledgers,
  initialSelectedLedger,
  onPaymentSuccess,
}) => {
  // Available unpaid/partial ledgers (strictly deduplicated)
  const pendingLedgers = React.useMemo(() => {
    const seen = new Set<string>();
    return ledgers.filter((l) => {
      if (!l || !l.id || (l.pendingAmount ?? 0) <= 0) return false;
      if (seen.has(l.id)) return false;
      seen.add(l.id);
      return true;
    });
  }, [ledgers]);

  const [selectedLedgerId, setSelectedLedgerId] = useState<string>(() => {
    if (initialSelectedLedger && (initialSelectedLedger.pendingAmount ?? 0) > 0) {
      return initialSelectedLedger.id;
    }
    return pendingLedgers[0]?.id || '';
  });

  const activeLedger = ledgers.find((l) => l.id === selectedLedgerId) || pendingLedgers[0] || null;

  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [discount, setDiscount] = useState<number>(0);
  const [fine, setFine] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<
    'CASH' | 'ONLINE_UPI' | 'BANK_TRANSFER' | 'CHEQUE'
  >('CASH');
  const [transactionRef, setTransactionRef] = useState<string>('CASH-COUNTER');
  const [paymentDate, setPaymentDate] = useState<string>(
    new Date().toISOString().substring(0, 10)
  );
  const [collectedBy, setCollectedBy] = useState<string>('Vikram Sethi (Accounts)');
  const [remarks, setRemarks] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Per-modal session unique idempotency key to prevent double posting
  const [idempotencyKey] = useState<string>(
    () => `pay-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
  );

  // Overdue check
  const isOverdue = Boolean(
    activeLedger &&
    (activeLedger.pendingAmount ?? 0) > 0 &&
    activeLedger.dueDate &&
    new Date(activeLedger.dueDate) < new Date(new Date().toDateString())
  );

  // Base Due calculation: current outstanding balance before this payment
  const baseDue = Number(
    activeLedger
      ? activeLedger.pendingAmount !== undefined
        ? activeLedger.pendingAmount
        : Math.max(0, (activeLedger.total ?? activeLedger.amount ?? 0) - (activeLedger.paidAmount || 0))
      : 0
  );

  // Mathematical formula: Base Due + Fine − Discount = Final Payable (never negative)
  const finalPayable = Math.max(0, baseDue + Number(fine || 0) - Number(discount || 0));

  // Sync state whenever selected ledger changes
  useEffect(() => {
    if (activeLedger) {
      const remaining = Number(
        activeLedger.pendingAmount !== undefined
          ? activeLedger.pendingAmount
          : Math.max(0, (activeLedger.total ?? activeLedger.amount ?? 0) - (activeLedger.paidAmount || 0))
      );

      const overdue = Boolean(
        remaining > 0 &&
        activeLedger.dueDate &&
        new Date(activeLedger.dueDate) < new Date(new Date().toDateString())
      );

      // Default late fee is ₹50 if overdue, else 0
      const defaultFine = overdue ? 50 : 0;
      setFine(defaultFine);
      setDiscount(0);
      setAmountPaid(Math.max(0, remaining + defaultFine));
    }
  }, [selectedLedgerId, activeLedger?.id]);

  if (!isOpen) return null;

  // Resolve student photo dynamically
  const photoKey = student?.photoFileKey || student?.photo;
  const studentPhotoUrl = photoKey
    ? getFileContentUrl(photoKey) || fileUploadService.getFileUrl(photoKey)
    : '';

  const handleModeChange = (mode: 'CASH' | 'ONLINE_UPI' | 'BANK_TRANSFER' | 'CHEQUE') => {
    setPaymentMethod(mode);
    if (mode === 'CASH') {
      setTransactionRef('CASH-COUNTER');
    } else if (mode === 'ONLINE_UPI') {
      setTransactionRef(`UPI-${Date.now().toString().slice(-6)}`);
    } else if (mode === 'CHEQUE') {
      setTransactionRef('CHQ-');
    } else {
      setTransactionRef('NEFT-');
    }
  };

  const handlePayFullRemaining = () => {
    setAmountPaid(finalPayable);
  };

  const handlePayPartialHalf = () => {
    setAmountPaid(Math.round(finalPayable / 2));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLedger) {
      setErrorMsg('Please select an invoice/bill to collect payment for.');
      return;
    }
    if (amountPaid <= 0) {
      setErrorMsg('Payment amount must be greater than zero.');
      return;
    }
    if (amountPaid > finalPayable) {
      setErrorMsg(
        `Payment amount (₹${amountPaid.toLocaleString('en-IN')}) cannot exceed the Final Payable total (₹${finalPayable.toLocaleString('en-IN')}).`
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await api.collectFeeLedgerPayment(activeLedger.id, {
        amountPaid: Number(amountPaid),
        discount: Number(discount || 0),
        fine: Number(fine || 0),
        paymentMethod,
        transactionReference: transactionRef,
        remarks: remarks.trim() || `Payment towards ${activeLedger.feeMonth || activeLedger.feeType}`,
        paymentDate,
        collectedBy,
        idempotencyKey,
      });

      const paymentObj = res.payment || (res as any).receipt;
      if (res && (res.success || paymentObj) && paymentObj) {
        onPaymentSuccess(paymentObj, res.ledger || activeLedger);
        onClose();
      } else {
        setErrorMsg('Failed to process payment. Please try again.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An error occurred during payment processing.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header with Dynamic Student Photo */}
        <div className="p-4 sm:p-5 bg-emerald-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            {studentPhotoUrl ? (
              <img
                src={studentPhotoUrl}
                alt={student.name}
                className="w-11 h-11 rounded-xl object-cover border-2 border-emerald-400/60 shadow-xs shrink-0"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-emerald-700 text-emerald-100 flex items-center justify-center font-bold text-sm shrink-0 border border-emerald-500/40">
                {student.name.substring(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                <span>Collect Fee & Issue Receipt</span>
              </h3>
              <p className="text-xs text-emerald-200">
                {student.name} • <span className="font-mono">{student.admissionNumber}</span> ({student.className})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-emerald-200 hover:text-white hover:bg-emerald-900 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg font-medium flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Select Invoice to Pay */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1">
              Select Invoice / Bill to Settle *
            </label>
            {pendingLedgers.length === 0 ? (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>All invoices for this student are fully settled!</span>
              </div>
            ) : (
              <select
                value={selectedLedgerId}
                onChange={(e) => setSelectedLedgerId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                required
              >
                {pendingLedgers.map((l, idx) => (
                  <option key={`${l.id}-${idx}`} value={l.id}>
                    {l.feeMonth || l.feeType} — Outstanding: ₹{(l.pendingAmount || 0).toLocaleString('en-IN')} (Original Total: ₹{(l.total || l.amount || 0).toLocaleString('en-IN')})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Active Ledger Summary Card */}
          {activeLedger && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-900 text-xs">{activeLedger.feeType}</span>
                  <p className="text-[11px] text-slate-500">
                    Invoice: <span className="font-mono">{activeLedger.invoiceNumber || activeLedger.id}</span> • Due:{' '}
                    {activeLedger.dueDate || 'N/A'}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block uppercase font-bold">Base Outstanding</span>
                  <span className="text-sm font-black font-mono text-rose-700">
                    ₹{baseDue.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {isOverdue && (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Invoice is overdue! Default late fee of ₹50 has been pre-applied below.</span>
                </div>
              )}
            </div>
          )}

          {/* Calculation Formula Box: Base Due + Fine − Discount = Final Payable */}
          <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl space-y-1.5">
            <div className="text-[11px] font-bold text-emerald-950 flex items-center justify-between">
              <span>Payable Calculation Formula:</span>
              <span className="text-[10px] text-emerald-700 font-semibold">Base Due + Fine − Discount</span>
            </div>
            <div className="p-2 bg-white rounded-lg border border-emerald-100 flex items-center justify-between text-xs font-mono">
              <div className="text-slate-600">
                <span>₹{baseDue.toLocaleString('en-IN')}</span>
                <span className="text-rose-600 font-bold ml-1">+{fine}</span>
                <span className="text-emerald-600 font-bold ml-1">−{discount}</span>
              </div>
              <div className="font-bold text-emerald-800 text-sm">
                = ₹{finalPayable.toLocaleString('en-IN')} Payable
              </div>
            </div>
          </div>

          {/* Late Fee & Discount (Configurable by Admin) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-700 font-semibold">Late Fee / Fine (₹)</label>
                {fine > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFine(0);
                      setAmountPaid(Math.max(0, baseDue - discount));
                    }}
                    className="text-[10px] text-rose-700 font-bold hover:underline"
                  >
                    Waive Fine (0)
                  </button>
                )}
              </div>
              <input
                type="number"
                min="0"
                value={fine}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setFine(val);
                  setAmountPaid(Math.max(0, baseDue + val - discount));
                }}
                placeholder="0"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden font-bold"
              />
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                Admin-editable. Default: ₹50 for overdue bills.
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-700 font-semibold">Concession / Discount (₹)</label>
                {discount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDiscount(0);
                      setAmountPaid(Math.max(0, baseDue + fine));
                    }}
                    className="text-[10px] text-slate-500 hover:underline"
                  >
                    Reset (0)
                  </button>
                )}
              </div>
              <input
                type="number"
                min="0"
                value={discount}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setDiscount(val);
                  setAmountPaid(Math.max(0, baseDue + fine - val));
                }}
                placeholder="0"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden font-bold"
              />
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                Admin-editable. Decreases payable total.
              </span>
            </div>
          </div>

          {/* Payment Amount & Quick Actions */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-700 font-semibold">Payment Amount to Collect (₹) *</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePayPartialHalf}
                  className="text-[11px] font-semibold text-blue-700 hover:text-blue-800 underline"
                >
                  Pay 50% (₹{Math.round(finalPayable / 2).toLocaleString('en-IN')})
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={handlePayFullRemaining}
                  className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 underline"
                >
                  Pay Full (₹{finalPayable.toLocaleString('en-IN')})
                </button>
              </div>
            </div>
            <div className="relative">
              <span className="absolute left-3 top-2 text-slate-400 font-bold">₹</span>
              <input
                type="number"
                min="1"
                max={finalPayable || undefined}
                step="1"
                value={amountPaid}
                onChange={(e) => setAmountPaid(Math.max(0, Number(e.target.value)))}
                className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-lg text-base font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                required
              />
            </div>
            {/* Real-time remaining balance preview */}
            <div className="flex justify-between items-center mt-1 text-[11px]">
              <span className="text-slate-500">
                {amountPaid < finalPayable ? 'Partial Payment Mode' : 'Full Settlement'}
              </span>
              <span className="font-semibold text-slate-700">
                Updated Balance Remaining: <strong className="font-mono text-rose-700">₹{Math.max(0, finalPayable - amountPaid).toLocaleString('en-IN')}</strong>
              </span>
            </div>
          </div>

          {/* Payment Method */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1.5">Payment Method *</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['CASH', 'ONLINE_UPI', 'BANK_TRANSFER', 'CHEQUE'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleModeChange(mode)}
                  className={`py-2 px-2.5 rounded-lg border text-center font-bold text-xs transition-all ${
                    paymentMethod === mode
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-800 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {mode === 'ONLINE_UPI' ? 'UPI' : mode}
                </button>
              ))}
            </div>
          </div>

          {/* Transaction Ref & Payment Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Transaction / Cheque Reference
              </label>
              <input
                type="text"
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="Txn ID, Cheque No, Counter Slip"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-hidden font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1">Payment Date *</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                required
              />
            </div>
          </div>

          {/* Collected By */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1">Collected By / Cashier</label>
            <input
              type="text"
              value={collectedBy}
              onChange={(e) => setCollectedBy(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
            />
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1">Remarks / Note</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional remarks printed on receipt"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
            />
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !activeLedger || amountPaid <= 0}
              className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-400 text-white font-semibold shadow-xs transition-colors inline-flex items-center gap-1.5"
            >
              {isSubmitting ? (
                <span>Recording Payment...</span>
              ) : (
                <>
                  <CreditCard className="w-4 h-4" />
                  <span>Collect ₹{amountPaid.toLocaleString('en-IN')} & Print Receipt</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

