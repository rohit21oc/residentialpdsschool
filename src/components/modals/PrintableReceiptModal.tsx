import React from 'react';
import { Printer, X, Scissors, GraduationCap } from 'lucide-react';
import { FeePayment, SchoolSettings, Student, FeeLedgerEntry } from '../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { api } from '../../services/api';

interface PrintableReceiptModalProps {
  payment: FeePayment | null;
  student?: Student | null;
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
}

/**
 * Converts any numeric amount into Indian Currency Words (e.g. Lakhs, Thousands, Hundreds)
 * Fully dynamic — no hardcoded amounts.
 */
export function numberToIndianWords(num: number): string {
  const val = Math.round(Math.abs(Number(num) || 0));
  if (val === 0) return 'Zero Rupees Only';

  const units = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const teens = [
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertTwoDigits = (n: number): string => {
    if (n < 10) return units[n];
    if (n < 20) return teens[n - 10];
    const unit = n % 10;
    return `${tens[Math.floor(n / 10)]}${unit ? ' ' + units[unit] : ''}`;
  };

  const convertThreeDigits = (n: number): string => {
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    let res = '';
    if (hundred > 0) {
      res += `${units[hundred]} Hundred`;
      if (rest > 0) res += ' ';
    }
    if (rest > 0) {
      res += convertTwoDigits(rest);
    }
    return res;
  };

  let words = '';
  const crore = Math.floor(val / 10000000);
  let remainder = val % 10000000;

  const lakh = Math.floor(remainder / 100000);
  remainder = remainder % 100000;

  const thousand = Math.floor(remainder / 1000);
  remainder = remainder % 1000;

  if (crore > 0) {
    words += `${convertTwoDigits(crore)} Crore `;
  }
  if (lakh > 0) {
    words += `${convertTwoDigits(lakh)} Lakh `;
  }
  if (thousand > 0) {
    words += `${convertTwoDigits(thousand)} Thousand `;
  }
  if (remainder > 0) {
    words += convertThreeDigits(remainder);
  }

  return `${words.trim()} Rupees Only`;
}

interface ReceiptSlipProps {
  copyType: 'SCHOOL COPY (ACCOUNTS)' | 'STUDENT / PARENT COPY';
  payment: FeePayment;
  student: Student | null;
  ledger: FeeLedgerEntry | null;
  settings: SchoolSettings;
}

const ReceiptSlip: React.FC<ReceiptSlipProps> = ({
  copyType,
  payment,
  student,
  ledger,
  settings,
}) => {
  const isSchoolCopy = copyType.startsWith('SCHOOL');
  const paidAmount = Number(payment.amount) || 0;
  const discountAmount = Number(payment.discount || ledger?.discount || 0);
  const fineAmount = Number(ledger?.fine || 0);

  // Dynamic breakdown items from ledger if available, else standard payment item
  const breakdownItems =
    ledger?.breakdown && ledger.breakdown.length > 0
      ? ledger.breakdown
      : [
          {
            head: payment.feeType || 'Tuition & School Fee',
            amount: paidAmount,
          },
        ];

  // Outstanding dues calculation
  const totalBillAmount = ledger ? Number(ledger.total ?? ledger.amount ?? 0) : paidAmount;
  const balanceDue = ledger
    ? Number(ledger.pendingAmount ?? Math.max(0, totalBillAmount - (ledger.paidAmount || paidAmount)))
    : 0;

  const periodLabel = ledger?.feeMonth || ledger?.monthYear || ledger?.billingPeriod || payment.feeType;

  return (
    <div className="border border-slate-300 rounded-lg p-3 bg-white text-slate-900 print:border-slate-400 print:p-2.5 print:rounded-none">
      {/* Header */}
      <div className="flex items-start justify-between border-b-2 border-slate-800 pb-2 mb-2">
        <div className="flex items-center gap-2.5">
          {getSchoolLogoSrc(settings.schoolLogo) ? (
            <img
              src={getSchoolLogoSrc(settings.schoolLogo)}
              alt={settings.schoolName}
              className="w-12 h-12 object-contain border border-slate-200 rounded p-0.5 bg-white shrink-0"
              referrerPolicy="no-referrer"
              onError={handleLogoError}
            />
          ) : (
            <div className="w-12 h-12 rounded bg-blue-900 text-amber-300 flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6 text-amber-400" />
            </div>
          )}
          <div>
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-900 leading-tight">
              {settings.schoolName}
            </h3>
            <p className="text-[10px] text-slate-600 leading-tight mt-0.5">
              {settings.schoolAddress}
            </p>
            <p className="text-[9px] text-slate-500 mt-0.5 font-medium">
              Affiliation Code: {settings.affiliationCode || settings.affiliationNumber || '10030206405'} • Code:{' '}
              {settings.schoolCode || 'SCH-091'} • Phone: {settings.contactNumber}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span
            className={`inline-block px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded border ${
              isSchoolCopy
                ? 'bg-amber-100 text-amber-900 border-amber-300'
                : 'bg-blue-100 text-blue-900 border-blue-300'
            }`}
          >
            {copyType}
          </span>
          <div className="text-[10px] font-bold text-slate-700 mt-1">
            Session: {payment.academicSession || settings.currentAcademicSession}
          </div>
        </div>
      </div>

      {/* Meta Bar */}
      <div className="grid grid-cols-4 gap-1.5 p-1.5 bg-slate-50 border border-slate-200 rounded text-[10px] mb-2">
        <div>
          <span className="text-slate-500 block text-[9px]">Receipt Number</span>
          <strong className="text-blue-950 font-mono font-bold text-[11px]">
            {payment.receiptNumber}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block text-[9px]">Date of Deposit</span>
          <strong className="text-slate-900 font-semibold">{payment.paymentDate}</strong>
        </div>
        <div>
          <span className="text-slate-500 block text-[9px]">Admission Number</span>
          <strong className="text-slate-900 font-mono font-semibold">
            {student?.admissionNumber || payment.admissionNumber || 'N/A'}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block text-[9px]">Student Name</span>
          <strong className="text-slate-900 text-[11px] font-bold truncate block">
            {student?.name || payment.studentName}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block text-[9px]">Class & Section</span>
          <strong className="text-slate-900 font-semibold">
            {payment.className || student?.className || 'Class 10'} -{' '}
            {payment.section || student?.section || 'A'}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block text-[9px]">Parent / Guardian</span>
          <span className="text-slate-800 font-medium truncate block">
            {student?.fatherName || student?.guardianName || 'Parent / Guardian'}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block text-[9px]">Payment Mode</span>
          <strong className="text-emerald-800 font-semibold">
            {payment.paymentMethod}{' '}
            {payment.transactionReference ? `(${payment.transactionReference})` : ''}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 block text-[9px]">Period / Fee Month</span>
          <strong className="text-slate-800 truncate block">{periodLabel}</strong>
        </div>
      </div>

      {/* Fee Breakdown Table */}
      <table className="w-full text-left border border-slate-300 text-[10px] mb-1.5">
        <thead>
          <tr className="bg-slate-100 border-b border-slate-300 text-slate-800 font-bold">
            <th className="p-1 border-r border-slate-300 w-8 text-center">#</th>
            <th className="p-1 border-r border-slate-300">Fee Particulars / Head</th>
            <th className="p-1 border-r border-slate-300 w-28 text-center">Period</th>
            <th className="p-1 text-right w-24">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          {breakdownItems.map((item, idx) => (
            <tr key={idx} className="border-b border-slate-200">
              <td className="p-1 border-r border-slate-300 text-center text-slate-500">{idx + 1}</td>
              <td className="p-1 border-r border-slate-300 font-medium text-slate-800">
                {item.head}
              </td>
              <td className="p-1 border-r border-slate-300 text-center text-slate-600 text-[9px]">
                {periodLabel}
              </td>
              <td className="p-1 text-right font-semibold text-slate-900">
                ₹{(Number(item.amount) || 0).toLocaleString('en-IN')}
              </td>
            </tr>
          ))}

          {/* Discount if applicable */}
          {discountAmount > 0 && (
            <tr className="border-b border-slate-200 text-emerald-800 bg-emerald-50/50">
              <td className="p-1 border-r border-slate-300 text-center">-</td>
              <td colSpan={2} className="p-1 border-r border-slate-300 font-medium">
                Less: Scholarship / Fee Concession
              </td>
              <td className="p-1 text-right font-bold">
                -₹{discountAmount.toLocaleString('en-IN')}
              </td>
            </tr>
          )}

          {/* Fine if applicable */}
          {fineAmount > 0 && (
            <tr className="border-b border-slate-200 text-red-800 bg-red-50/50">
              <td className="p-1 border-r border-slate-300 text-center">+</td>
              <td colSpan={2} className="p-1 border-r border-slate-300 font-medium">
                Add: Late Fee Surcharge
              </td>
              <td className="p-1 text-right font-bold">
                +₹{fineAmount.toLocaleString('en-IN')}
              </td>
            </tr>
          )}

          {/* Total Row */}
          <tr className="bg-slate-100 font-bold border-t border-slate-400">
            <td colSpan={3} className="p-1 border-r border-slate-300 text-right">
              Total Amount Deposited:
            </td>
            <td className="p-1 text-right text-[11px] font-black text-emerald-800">
              ₹{paidAmount.toLocaleString('en-IN')}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Amount in words & Balance due */}
      <div className="flex items-center justify-between text-[10px] p-1.5 bg-slate-50 border border-slate-200 rounded mb-2">
        <div className="flex-1 pr-2">
          <span className="text-slate-500 text-[9px] block">Amount in words:</span>
          <strong className="text-slate-900 italic font-semibold">
            {numberToIndianWords(paidAmount)}
          </strong>
        </div>
        {balanceDue > 0 && (
          <div className="text-right border-l border-slate-300 pl-2 shrink-0">
            <span className="text-amber-700 text-[9px] block font-bold">Outstanding Dues:</span>
            <strong className="text-amber-800 font-black">
              ₹{balanceDue.toLocaleString('en-IN')}
            </strong>
          </div>
        )}
      </div>

      {/* Footer / Signatures */}
      <div className="flex items-end justify-between pt-1 border-t border-slate-300 text-[9px] text-slate-500">
        <div>
          <p className="italic leading-tight">
            * Computer generated receipt. Retain this receipt for income tax deduction & school records.
          </p>
          <p className="text-[8px] text-slate-400 mt-0.5">
            Collected by: {payment.collectedBy || 'Accounts Office'}
          </p>
        </div>

        <div className="flex items-end gap-6 text-center">
          <div>
            <div className="h-6 border-b border-dashed border-slate-400 w-24 mb-0.5"></div>
            <span className="font-semibold text-slate-700 block text-[8px]">
              Depositor Signature
            </span>
          </div>
          <div>
            <div className="h-6 border-b border-dashed border-slate-400 w-28 mb-0.5"></div>
            <span className="font-bold text-slate-800 block text-[8px]">
              Authorized Signatory
            </span>
            <span className="text-[7px] text-slate-500 block">Accounts Department</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PrintableReceiptModal: React.FC<PrintableReceiptModalProps> = ({
  payment,
  student,
  isOpen,
  onClose,
  settings,
}) => {
  if (!isOpen || !payment) return null;

  const handlePrint = () => {
    window.print();
  };

  // Find associated student and ledger if available
  const allStudents = api.getStudents();
  const resolvedStudent =
    student ||
    allStudents.find(
      (s) => s.id === payment.studentId || s.admissionNumber === payment.admissionNumber
    ) ||
    null;

  const allLedgers = api.getFeeLedgersSync();
  const resolvedLedger =
    allLedgers.find(
      (l) =>
        (payment.receiptNumber && l.receiptNumber === payment.receiptNumber) ||
        (l.studentId === payment.studentId &&
          (l.feeType === payment.feeType ||
            (payment.feeType && l.feeMonth && payment.feeType.includes(l.feeMonth))))
    ) || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      {/* Container styled specifically for A4 portrait printing */}
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl my-6 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0">
        {/* Controls Toolbar (hidden during print) */}
        <div className="px-6 py-3 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div>
            <div className="text-xs font-bold flex items-center gap-2">
              <span>Fee Receipt #{payment.receiptNumber}</span>
              <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 font-semibold">
                Two-Copy A4 Print Layout
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Contains School Copy and Student Copy separated by perforated cut line.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              id="btn-print-action"
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4 Receipt (2 Copies)</span>
            </button>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Paper Area (A4 Portrait Layout with 2 Copies) */}
        <div className="p-5 bg-white font-sans text-slate-900 print:p-2 space-y-3 print:space-y-2">
          {/* COPY 1: SCHOOL COPY */}
          <ReceiptSlip
            copyType="SCHOOL COPY (ACCOUNTS)"
            payment={payment}
            student={resolvedStudent}
            ledger={resolvedLedger}
            settings={settings}
          />

          {/* PERFORATION / CUTTING LINE */}
          <div className="relative py-1 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-dashed border-slate-400"></div>
            </div>
            <div className="relative inline-flex items-center gap-1.5 bg-white px-3 text-[10px] font-mono text-slate-400 uppercase tracking-widest print:text-slate-600">
              <Scissors className="w-3 h-3 text-slate-400" />
              <span>Cut Along This Line</span>
              <Scissors className="w-3 h-3 text-slate-400" />
            </div>
          </div>

          {/* COPY 2: STUDENT / PARENT COPY */}
          <ReceiptSlip
            copyType="STUDENT / PARENT COPY"
            payment={payment}
            student={resolvedStudent}
            ledger={resolvedLedger}
            settings={settings}
          />
        </div>
      </div>
    </div>
  );
};
