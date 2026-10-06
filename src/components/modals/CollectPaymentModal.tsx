import React, { useState, useEffect, useMemo } from 'react';
import { X, CreditCard, AlertTriangle, CheckCircle2, DollarSign, Calculator } from 'lucide-react';
import { Student, FeeLedgerEntry, FeePayment } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';

interface CollectPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student;
  ledgers: FeeLedgerEntry[];
  initialSelectedLedger?: FeeLedgerEntry | null;
  initialPayFull?: boolean;
  onPaymentSuccess: (payment: FeePayment, updatedLedger?: FeeLedgerEntry) => void;
}

export const CollectPaymentModal: React.FC<CollectPaymentModalProps> = ({
  isOpen,
  onClose,
  student,
  ledgers,
  initialSelectedLedger,
  initialPayFull,
  onPaymentSuccess,
}) => {
  // Available unpaid/partial ledgers (strictly deduplicated)
  const pendingLedgers = useMemo(() => {
    const seen = new Set<string>();
    return ledgers.filter((l) => {
      if (!l || !l.id || (l.pendingAmount ?? 0) <= 0) return false;
      if (seen.has(l.id)) return false;
      seen.add(l.id);
      return true;
    });
  }, [ledgers]);

  // Total outstanding balance across all pending invoices
  const totalOutstanding = useMemo(() => {
    return pendingLedgers.reduce((acc, l) => {
      const due = Number(
        l.pendingAmount !== undefined
          ? l.pendingAmount
          : Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0))
      );
      return acc + due;
    }, 0);
  }, [pendingLedgers]);

  const [selectedLedgerId, setSelectedLedgerId] = useState<string>(() => {
    if (initialPayFull) return 'ALL_FULL_DUE';
    if (initialSelectedLedger && (initialSelectedLedger.pendingAmount ?? 0) > 0) {
      return initialSelectedLedger.id;
    }
    return pendingLedgers.length > 1 ? 'ALL_FULL_DUE' : (pendingLedgers[0]?.id || '');
  });

  // Keep selected ledger in sync when modal opens or initial props change
  useEffect(() => {
    if (isOpen) {
      if (initialPayFull) {
        setSelectedLedgerId('ALL_FULL_DUE');
      } else if (initialSelectedLedger && (initialSelectedLedger.pendingAmount ?? 0) > 0) {
        setSelectedLedgerId(initialSelectedLedger.id);
      } else if (pendingLedgers.length > 0) {
        setSelectedLedgerId(pendingLedgers.length > 1 ? 'ALL_FULL_DUE' : pendingLedgers[0].id);
      }
    }
  }, [isOpen, initialPayFull, initialSelectedLedger]);

  const isPayFullActive = selectedLedgerId === 'ALL_FULL_DUE';
  const activeLedger = isPayFullActive ? null : ledgers.find((l) => l.id === selectedLedgerId);

  const [fine, setFine] = useState<number>(0);
  const [discount, setDiscount] = useState<number>(0);
  const [amountPaid, setAmountPaid] = useState<number>(0);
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
  const [photoError, setPhotoError] = useState<boolean>(false);

  // Student Photo resolution
  const studentPhotoCandidate =
    student?.photo ||
    student?.photoFileKey ||
    (student as any)?.avatar ||
    (student as any)?.profilePhoto;
  const studentPhotoUrl = studentPhotoCandidate ? fileUploadService.getFileUrl(studentPhotoCandidate) : '';

  // Base Due calculation: current outstanding before this payment
  const baseDue = useMemo(() => {
    if (isPayFullActive) {
      return totalOutstanding;
    }
    if (!activeLedger) return 0;
    if (activeLedger.pendingAmount !== undefined) {
      return Number(activeLedger.pendingAmount);
    }
    const tot = Number(activeLedger.total ?? activeLedger.amount ?? 0);
    const pd = Number(activeLedger.paidAmount ?? 0);
    return Math.max(0, tot - pd);
  }, [isPayFullActive, totalOutstanding, activeLedger]);

  // Is this invoice (or any invoice in full due) overdue?
  const isOverdue = useMemo(() => {
    if (isPayFullActive) {
      return pendingLedgers.some((l) => {
        const due = Number(l.pendingAmount ?? ((l.total || l.amount || 0) - (l.paidAmount || 0)));
        return due > 0 && l.dueDate && new Date(l.dueDate) < new Date(new Date().toDateString());
      });
    }
    if (!activeLedger || baseDue <= 0 || !activeLedger.dueDate) return false;
    return new Date(activeLedger.dueDate) < new Date(new Date().toDateString());
  }, [isPayFullActive, pendingLedgers, activeLedger, baseDue]);

  // Sync fine, discount, remarks, and amountPaid when selection or baseDue changes
  useEffect(() => {
    const defaultFine = isOverdue ? 50 : 0;
    const defaultDiscount = 0;
    const initialPayable = Math.max(0, baseDue + defaultFine - defaultDiscount);
    setFine(defaultFine);
    setDiscount(defaultDiscount);
    setAmountPaid(initialPayable);
    if (isPayFullActive) {
      setRemarks(`Full settlement of all outstanding invoices (${pendingLedgers.length} bills cleared)`);
    } else if (activeLedger) {
      setRemarks(`Payment towards ${activeLedger.feeMonth || activeLedger.feeType}`);
    }
  }, [selectedLedgerId, baseDue, isOverdue, isPayFullActive]);

  // Final Payable Calculation: Base Due + Fine - Discount (Never allow negative)
  const finalPayable = Math.max(0, baseDue + Number(fine || 0) - Number(discount || 0));

  // Remaining balance after paying amountPaid
  const remainingBalance = Math.max(0, finalPayable - Number(amountPaid || 0));

  if (!isOpen) return null;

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

  const handleFineChange = (val: number) => {
    const newFine = Math.max(0, val);
    setFine(newFine);
    const newPayable = Math.max(0, baseDue + newFine - Number(discount || 0));
    if (amountPaid === finalPayable || amountPaid > newPayable) {
      setAmountPaid(newPayable);
    }
  };

  const handleDiscountChange = (val: number) => {
    const maxDiscount = baseDue + Number(fine || 0);
    const newDiscount = Math.min(maxDiscount, Math.max(0, val));
    setDiscount(newDiscount);
    const newPayable = Math.max(0, baseDue + Number(fine || 0) - newDiscount);
    if (amountPaid === finalPayable || amountPaid > newPayable) {
      setAmountPaid(newPayable);
    }
  };

  const handlePayFullRemaining = () => {
    setAmountPaid(finalPayable);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPayFullActive && !activeLedger) {
      setErrorMsg('Please select an invoice/bill to collect payment for.');
      return;
    }
    if (finalPayable > 0 && amountPaid <= 0) {
      setErrorMsg('Payment amount must be greater than zero.');
      return;
    }
    if (amountPaid > finalPayable) {
      setErrorMsg(`Payment amount cannot exceed final payable of ₹${finalPayable.toLocaleString('en-IN')}.`);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      if (isPayFullActive) {
        // Full Settlement for All Outstanding Invoices
        const idempotencyKey = `idem-full-${student.id}-${amountPaid}-${paymentMethod}-${Date.now()}`;
        const res = await api.payFullStudentDues(student.id, {
          amountPaid: Number(amountPaid),
          discount: Number(discount || 0),
          fine: Number(fine || 0),
          paymentMethod,
          transactionReference: transactionRef,
          collectedBy,
          remarks: remarks.trim() || `Full settlement of all outstanding invoices`,
          paymentDate,
          idempotencyKey,
        });

        const paymentObj = res.payment || res.receipt || (res as any).receipts?.[0];
        if (res.success && paymentObj) {
          onPaymentSuccess(paymentObj, res.ledgers?.[0]);
          onClose();
        } else {
          setErrorMsg('Failed to process full payment. Please try again.');
        }
      } else if (activeLedger) {
        // Single Ledger Bill Payment
        const idempotencyKey = `idem-${activeLedger.id}-${amountPaid}-${paymentMethod}-${Date.now()}`;
        const res = await api.collectFeeLedgerPayment(activeLedger.id, {
          amountPaid: Number(amountPaid),
          discount: Number(discount || 0),
          fine: Number(fine || 0),
          paymentMethod,
          transactionReference: transactionRef,
          remarks: remarks.trim() || `Payment towards ${activeLedger.feeMonth || activeLedger.feeType}`,
          idempotencyKey,
        });

        const paymentObj = res.payment || (res as any).receipt;
        if (res.success && paymentObj) {
          onPaymentSuccess(paymentObj, res.ledger);
          onClose();
        } else {
          setErrorMsg('Failed to process payment. Please try again.');
        }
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
        {/* Header with Student Photo */}
        <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            {studentPhotoUrl && !photoError ? (
              <img
                src={studentPhotoUrl}
                alt={student.name}
                className="w-11 h-11 rounded-xl object-cover border-2 border-emerald-400 shrink-0 shadow-xs"
                referrerPolicy="no-referrer"
                onError={() => setPhotoError(true)}
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold text-sm shrink-0 border border-emerald-500/40">
                {student.name.substring(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span>Collect Fee & Issue Receipt</span>
              </h3>
              <p className="text-xs text-slate-300">
                {student.name} • <span className="font-mono text-emerald-300 font-bold">{student.admissionNumber}</span> ({student.className}-{student.section})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg font-medium">
              {errorMsg}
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
                <option value="ALL_FULL_DUE">
                  🌟 Pay Full Due — Settle All Invoices (₹{totalOutstanding.toLocaleString('en-IN')})
                </option>
                {pendingLedgers.map((l, idx) => (
                  <option key={`${l.id}-${idx}`} value={l.id}>
                    {l.feeMonth || l.feeType} — Due: ₹{(l.pendingAmount || 0).toLocaleString('en-IN')} (Total: ₹
                    {(l.total || l.amount || 0).toLocaleString('en-IN')})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Full Due Summary Card */}
          {isPayFullActive && pendingLedgers.length > 0 && (
            <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-rose-950 text-xs">Full Outstanding Settlement</span>
                    <span className="px-2 py-0.5 rounded-full bg-rose-200/80 text-rose-900 text-[10px] font-extrabold">
                      {pendingLedgers.length} Bills
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Settle all current & previous pending invoices in one atomic transaction.
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-500 block">Total Base Due</span>
                  <span className="text-sm font-black font-mono text-rose-900">
                    ₹{baseDue.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Itemized List of Invoices to Clear */}
              <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                {pendingLedgers.map((l, idx) => {
                  const billDue = Number(
                    l.pendingAmount !== undefined
                      ? l.pendingAmount
                      : Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0))
                  );
                  const isBillOverdue = l.dueDate ? new Date(l.dueDate) < new Date(new Date().toDateString()) : false;
                  return (
                    <div
                      key={`${l.id}-${idx}`}
                      className="flex items-center justify-between text-[11px] p-2 bg-white rounded-lg border border-rose-100 shadow-2xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-800">{l.feeMonth || l.feeType}</span>
                        <div className="text-[10px] text-slate-500 font-mono">
                          Inv: {l.invoiceNumber || l.id} • Due:{' '}
                          <span className={isBillOverdue ? 'text-rose-700 font-bold' : ''}>
                            {l.dueDate || 'N/A'}
                          </span>
                        </div>
                      </div>
                      <span className="font-bold font-mono text-rose-800">
                        ₹{billDue.toLocaleString('en-IN')}
                      </span>
                    </div>
                  );
                })}
              </div>

              {isOverdue && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span>One or more invoices are overdue. Default ₹50 late fee applied (editable below).</span>
                </div>
              )}

              {/* Formula Card: Base Due + Fine - Discount = Final Payable */}
              <div className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-1.5 font-mono text-[11px]">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Total Base Due:</span>
                  <span>₹{baseDue.toLocaleString('en-IN')}</span>
                </div>
                {fine > 0 && (
                  <div className="flex items-center justify-between text-amber-700 font-semibold">
                    <span>(+) Late Fee / Fine:</span>
                    <span>+₹{fine.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {discount > 0 && (
                  <div className="flex items-center justify-between text-emerald-700 font-semibold">
                    <span>(−) Concession / Discount:</span>
                    <span>−₹{discount.toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="pt-1 border-t border-slate-200 flex items-center justify-between font-bold text-slate-900 text-xs">
                  <span>(=) Final Payable:</span>
                  <span className="text-emerald-800 font-black text-sm">
                    ₹{finalPayable.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Single Active Ledger Summary & Calculation Breakdown */}
          {activeLedger && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-900 text-xs">{activeLedger.feeType}</span>
                  <p className="text-[11px] text-slate-500">
                    Invoice: <span className="font-mono font-bold text-slate-700">{activeLedger.invoiceNumber || activeLedger.id}</span> • Due:{' '}
                    <span className={isOverdue ? 'font-bold text-rose-700' : ''}>{activeLedger.dueDate || 'N/A'}</span>
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-500 block">Base Due</span>
                  <span className="text-sm font-black font-mono text-slate-900">
                    ₹{baseDue.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {isOverdue && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span>Invoice is overdue! Default late fee of ₹50 applied (editable below).</span>
                </div>
              )}

              {/* Formula Card: Base Due + Fine - Discount = Final Payable */}
              <div className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-1.5 font-mono text-[11px]">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Base Due:</span>
                  <span>₹{baseDue.toLocaleString('en-IN')}</span>
                </div>
                {fine > 0 && (
                  <div className="flex items-center justify-between text-amber-700 font-semibold">
                    <span>(+) Late Fee / Fine:</span>
                    <span>+₹{fine.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {discount > 0 && (
                  <div className="flex items-center justify-between text-emerald-700 font-semibold">
                    <span>(−) Concession / Discount:</span>
                    <span>−₹{discount.toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="pt-1 border-t border-slate-200 flex items-center justify-between font-bold text-slate-900 text-xs">
                  <span>(=) Final Payable:</span>
                  <span className="text-emerald-800 font-black text-sm">₹{finalPayable.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>
          )}

          {/* Late Fee & Discount (Configurable by Admin) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-700 font-semibold">Late Fee / Fine (₹)</label>
                {fine > 0 && (
                  <button
                    type="button"
                    onClick={() => handleFineChange(0)}
                    className="text-[10px] text-rose-700 font-bold hover:underline cursor-pointer"
                  >
                    Waive (0)
                  </button>
                )}
              </div>
              <input
                type="number"
                min="0"
                value={fine}
                onChange={(e) => handleFineChange(Number(e.target.value))}
                placeholder="0"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden font-bold"
              />
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                Admin-editable. Default ₹50 for overdue bills.
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-700 font-semibold">Concession / Discount (₹)</label>
                {discount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleDiscountChange(0)}
                    className="text-[10px] text-slate-500 font-bold hover:underline cursor-pointer"
                  >
                    Reset (0)
                  </button>
                )}
              </div>
              <input
                type="number"
                min="0"
                value={discount}
                onChange={(e) => handleDiscountChange(Number(e.target.value))}
                placeholder="0"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden font-bold"
              />
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                Admin-editable. Decreases payable total.
              </span>
            </div>
          </div>

          {/* Payment Amount & Partial vs Full Settlement */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-700 font-semibold">Payment Amount (₹) *</label>
              {(activeLedger || isPayFullActive) && (
                <button
                  type="button"
                  onClick={handlePayFullRemaining}
                  className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
                >
                  Pay Full Balance (₹{finalPayable.toLocaleString('en-IN')})
                </button>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3 top-2 text-slate-400 font-bold">₹</span>
              <input
                type="number"
                min="0"
                max={finalPayable}
                step="1"
                value={amountPaid}
                onChange={(e) => setAmountPaid(Math.max(0, Number(e.target.value)))}
                className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-lg text-base font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                required
              />
            </div>

            {/* Live Settlement Status Preview */}
            <div className="mt-1.5 flex items-center justify-between text-[11px]">
              <span className="text-slate-500">
                Status: {remainingBalance === 0 ? (
                  <strong className="text-emerald-700 font-bold">Full Settlement (₹0 remaining)</strong>
                ) : (
                  <strong className="text-amber-700 font-bold">Partial Payment</strong>
                )}
              </span>
              <span className="text-slate-700">
                Remaining Balance:{' '}
                <strong className={remainingBalance > 0 ? 'text-rose-700 font-mono font-bold' : 'text-emerald-700 font-mono font-bold'}>
                  ₹{remainingBalance.toLocaleString('en-IN')}
                </strong>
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
                  className={`py-2 px-2.5 rounded-lg border text-center font-bold text-xs transition-all cursor-pointer ${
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
              className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || (!activeLedger && !isPayFullActive)}
              className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-400 text-white font-semibold shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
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
