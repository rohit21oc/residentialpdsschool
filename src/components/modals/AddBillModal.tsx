import React, { useState } from 'react';
import { X, PlusCircle, Calendar, DollarSign, FileText, CheckCircle2 } from 'lucide-react';
import { Student, FeeLedgerEntry } from '../../types';
import { api } from '../../services/api';

interface AddBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student;
  onBillAdded: (newLedger: FeeLedgerEntry) => void;
}

const PRESET_FEE_TYPES = [
  'Examination Fee',
  'Uniform',
  'Books & Stationery',
  'ID Card',
  'Medical/Health',
  'Transport',
  'Hostel',
  'Mess',
  'Miscellaneous',
  'Other / Custom Fee',
];

const FREQUENCIES = [
  { value: 'ONE_TIME', label: 'One-Time Charge' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'ANNUAL', label: 'Annual / Session' },
  { value: 'EVENT_BASED', label: 'Event Based' },
];

export const AddBillModal: React.FC<AddBillModalProps> = ({
  isOpen,
  onClose,
  student,
  onBillAdded,
}) => {
  const [feeType, setFeeType] = useState<string>(PRESET_FEE_TYPES[0]);
  const [customFeeType, setCustomFeeType] = useState<string>('');
  const [description, setDescription] = useState<string>('Term 1 Examination & Assessment Fee');
  const [amount, setAmount] = useState<number>(1500);
  const [dueDate, setDueDate] = useState<string>(
    new Date(Date.now() + 15 * 86400000).toISOString().substring(0, 10)
  );
  const [frequency, setFrequency] = useState<string>('ONE_TIME');
  const [applicableMonth, setApplicableMonth] = useState<string>(
    new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  );
  const [remarks, setRemarks] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFeeTypeChange = (selected: string) => {
    setFeeType(selected);
    if (selected === 'Examination Fee') {
      setDescription('Term Examination & Assessment Fee');
      setAmount(1500);
    } else if (selected === 'Uniform') {
      setDescription('School Regular Uniform Set & Sports Kit');
      setAmount(2800);
    } else if (selected === 'Books & Stationery') {
      setDescription('Annual Book Pack, Notebooks & Art Material');
      setAmount(3400);
    } else if (selected === 'ID Card') {
      setDescription('Smart RFID Student Identity Card');
      setAmount(250);
    } else if (selected === 'Medical/Health') {
      setDescription('Annual Comprehensive Health Checkup & First Aid');
      setAmount(500);
    } else if (selected === 'Transport') {
      setDescription(`Bus Transport Fee - Route: ${student.transportStopName || 'Assigned Route'}`);
      setAmount(student.transportMonthlyFee || 1800);
    } else if (selected === 'Hostel') {
      setDescription('Hostel Accommodation Charges');
      setAmount(student.hostelMonthlyFee || 6000);
    } else if (selected === 'Mess') {
      setDescription('Mess & Dining Charges');
      setAmount(student.messMonthlyFee || 3200);
    } else if (selected === 'Miscellaneous') {
      setDescription('School Activity / Excursion Charges');
      setAmount(800);
    } else {
      setDescription('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveFeeType = feeType === 'Other / Custom Fee' ? customFeeType.trim() : feeType;
    if (!effectiveFeeType) {
      setErrorMsg('Please enter a valid Fee Type');
      return;
    }
    if (amount <= 0) {
      setErrorMsg('Amount must be greater than zero');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await api.addFeeLedgerBill({
        studentId: student.id,
        feeType: effectiveFeeType,
        description: description.trim() || effectiveFeeType,
        amount: Number(amount),
        dueDate,
        frequency,
        applicableMonth,
        remarks: remarks.trim(),
        academicSession: student.academicSession,
      });

      if (res.success && res.ledger) {
        onBillAdded(res.ledger);
        onClose();
      } else {
        setErrorMsg('Failed to save bill. Please try again.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An error occurred while creating the bill.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-indigo-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-500/20 text-indigo-300 rounded-lg">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">Add New Bill to Student Ledger</h3>
              <p className="text-xs text-indigo-200">
                {student.name} • {student.admissionNumber} ({student.className})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-indigo-200 hover:text-white hover:bg-indigo-900 rounded-lg transition-colors"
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

          {/* Fee Type Selector */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1">Fee Category / Head *</label>
            <select
              value={feeType}
              onChange={(e) => handleFeeTypeChange(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
            >
              {PRESET_FEE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          {feeType === 'Other / Custom Fee' && (
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Custom Fee Head Name *</label>
              <input
                type="text"
                value={customFeeType}
                onChange={(e) => setCustomFeeType(e.target.value)}
                placeholder="e.g. Science Olympiad Fee, Karate Training, etc."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                required
              />
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1">Item Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Term 1 Assessment & Lab Practical Fee"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
            />
          </div>

          {/* Amount & Due Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Amount (₹) *</label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-slate-400 font-bold">₹</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={amount}
                  onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
                  className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-lg font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1">Due Date *</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                required
              />
            </div>
          </div>

          {/* Frequency & Applicable Month/Event */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">Billing Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              >
                {FREQUENCIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1">Applicable Period / Event</label>
              <input
                type="text"
                value={applicableMonth}
                onChange={(e) => setApplicableMonth(e.target.value)}
                placeholder="e.g. October 2026, Term 1, Annual"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>
          </div>

          {/* Optional Remarks */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1">Optional Remarks / Notes</label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Any administrative note or approval reference..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
            />
          </div>

          {/* Real MongoDB persistence notice */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-2 text-slate-600">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="text-[11px]">
              This bill will be permanently persisted in MongoDB and immediately displayed in the student's dynamic ledger.
            </span>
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
              disabled={isSubmitting}
              className="px-5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:bg-indigo-400 text-white font-semibold shadow-xs transition-colors inline-flex items-center gap-1.5"
            >
              {isSubmitting ? (
                <span>Saving Bill...</span>
              ) : (
                <>
                  <PlusCircle className="w-4 h-4" />
                  <span>Create & Post Bill (₹{amount.toLocaleString('en-IN')})</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
