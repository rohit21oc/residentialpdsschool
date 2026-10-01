import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, X, Scissors, GraduationCap, CheckCircle2 } from 'lucide-react';
import { FeePayment, SchoolSettings, Student, FeeLedgerEntry } from '../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { api } from '../../services/api';
import { numberToIndianWords } from '../../utils/numberToWords';
import { exportReceiptToPdf } from '../../utils/receiptPdfExporter';

// Re-export numberToIndianWords for backwards compatibility across other modals
export { numberToIndianWords };

interface PrintableReceiptModalProps {
  payment: FeePayment | null;
  student?: Student | null;
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
}

interface ReceiptSlipProps {
  copyType: 'SCHOOL COPY' | 'STUDENT COPY';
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
  const isSchoolCopy = copyType === 'SCHOOL COPY';
  const paidAmount = Number(payment.amount) || 0;
  const discountAmount = Number(payment.discount || ledger?.discount || 0);
  const fineAmount = Number(ledger?.fine || 0);

  // Dynamic breakdown items from ledger if available, else standard payment item
  const rawBreakdownItems =
    ledger?.breakdown && ledger.breakdown.length > 0
      ? ledger.breakdown
      : [
          {
            head: payment.feeType || 'Tuition & School Fee',
            amount: paidAmount,
          },
        ];

  // Group excess breakdown items if more than 4 to preserve exact total without overflow
  const breakdownItems =
    rawBreakdownItems.length <= 4
      ? rawBreakdownItems
      : [
          ...rawBreakdownItems.slice(0, 3),
          {
            head: `Other Sundry Fees (${rawBreakdownItems.length - 3} Heads)`,
            amount: rawBreakdownItems
              .slice(3)
              .reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
          },
        ];

  // Outstanding dues calculation
  const totalBillAmount = ledger ? Number(ledger.total ?? ledger.amount ?? 0) : paidAmount;
  const balanceDue = ledger
    ? Number(ledger.pendingAmount ?? Math.max(0, totalBillAmount - (ledger.paidAmount || paidAmount)))
    : 0;

  const periodLabel = ledger?.feeMonth || ledger?.monthYear || ledger?.billingPeriod || payment.feeType || 'Monthly Tuition';

  return (
    <div className="receipt-slip-item border border-slate-300 rounded-lg p-2.5 bg-white text-slate-900 print:border-slate-400 print:p-2.5 print:rounded-none flex flex-col justify-between h-[132mm] max-h-[132mm] overflow-hidden box-border">
      {/* 1. Header */}
      <div>
        <div className="flex items-start justify-between border-b-2 border-slate-800 pb-1.5 mb-1.5">
          <div className="flex items-center gap-2">
            {getSchoolLogoSrc(settings.schoolLogo) ? (
              <img
                src={getSchoolLogoSrc(settings.schoolLogo)}
                alt={settings.schoolName}
                className="w-10 h-10 object-contain border border-slate-200 rounded p-0.5 bg-white shrink-0"
                referrerPolicy="no-referrer"
                onError={handleLogoError}
              />
            ) : (
              <div className="w-10 h-10 rounded bg-[#0B1F4B] text-amber-300 flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5 text-amber-400" />
              </div>
            )}
            <div>
              <h3 className="text-[13px] font-black uppercase tracking-wide text-slate-900 leading-tight font-serif">
                {settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR'}
              </h3>
              <p className="text-[9px] text-slate-600 leading-tight mt-0.5">
                {settings.schoolAddress || 'Sheohar, Bihar - 843329'}
              </p>
              <p className="text-[8px] text-slate-500 mt-0.5 font-medium">
                CBSE Affiliation: {settings.affiliationNumber || '10030206405'} • Code:{' '}
                {settings.schoolCode || 'SCH-091'} • Phone: {settings.contactNumber || '+91 98350 12345'}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span
              className={`inline-block px-2.5 py-0.5 text-[8.5px] font-black uppercase tracking-wider rounded border ${
                isSchoolCopy
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-blue-100 text-blue-900 border-blue-300'
              }`}
            >
              {copyType}
            </span>
            <div className="text-[9px] font-bold text-slate-700 mt-0.5">
              Session: {payment.academicSession || settings.currentAcademicSession || '2026-2027'}
            </div>
          </div>
        </div>

        {/* 2. Meta Particulars Bar (4 Columns x 2 Rows) */}
        <div className="grid grid-cols-4 gap-x-2 gap-y-1 p-1.5 bg-slate-50 border border-slate-200 rounded text-[9.5px] mb-1.5">
          <div>
            <span className="text-slate-500 block text-[8px] leading-tight">Receipt Number</span>
            <strong className="text-blue-950 font-mono font-bold text-[10px] truncate block">
              {payment.receiptNumber || 'REC-N/A'}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[8px] leading-tight">Date of Deposit</span>
            <strong className="text-slate-900 font-semibold truncate block">{payment.paymentDate || 'N/A'}</strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[8px] leading-tight">Admission Number</span>
            <strong className="text-slate-900 font-mono font-semibold truncate block">
              {student?.admissionNumber || payment.admissionNumber || 'N/A'}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[8px] leading-tight">Student Name</span>
            <strong className="text-slate-900 text-[10px] font-bold truncate block">
              {student?.name || payment.studentName || 'Student'}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[8px] leading-tight">Class & Section</span>
            <strong className="text-slate-900 font-semibold truncate block">
              {payment.className || student?.className || 'Class 10'} -{' '}
              {payment.section || student?.section || 'A'}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[8px] leading-tight">Parent / Guardian</span>
            <span className="text-slate-800 font-medium truncate block">
              {student?.fatherName || student?.guardianName || student?.parentName || 'Parent / Guardian'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-[8px] leading-tight">Payment Mode</span>
            <strong className="text-emerald-800 font-semibold truncate block">
              {payment.paymentMethod || 'Cash'}{' '}
              {payment.transactionReference ? `(${payment.transactionReference})` : ''}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[8px] leading-tight">Period / Fee Month</span>
            <strong className="text-slate-800 truncate block">{periodLabel}</strong>
          </div>
        </div>

        {/* 3. Fee Breakdown Table */}
        <table className="w-full text-left border border-slate-300 text-[9.5px] mb-1">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 text-slate-800 font-bold">
              <th className="p-1 border-r border-slate-300 w-8 text-center text-[9px]">#</th>
              <th className="p-1 border-r border-slate-300 text-[9px]">Fee Particulars / Head</th>
              <th className="p-1 border-r border-slate-300 w-28 text-center text-[9px]">Period</th>
              <th className="p-1 text-right w-24 text-[9px]">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {breakdownItems.map((item, idx) => (
              <tr key={idx} className="border-b border-slate-200">
                <td className="p-1 border-r border-slate-300 text-center text-slate-500 text-[8.5px]">{idx + 1}</td>
                <td className="p-1 border-r border-slate-300 font-medium text-slate-800 truncate max-w-[200px]">
                  {item.head}
                </td>
                <td className="p-1 border-r border-slate-300 text-center text-slate-600 text-[8.5px] truncate max-w-[100px]">
                  {periodLabel}
                </td>
                <td className="p-1 text-right font-semibold text-slate-900 font-mono">
                  ₹{(Number(item.amount) || 0).toLocaleString('en-IN')}
                </td>
              </tr>
            ))}

            {/* Discount if applicable */}
            {discountAmount > 0 && (
              <tr className="border-b border-slate-200 text-emerald-800 bg-emerald-50/50">
                <td className="p-1 border-r border-slate-300 text-center text-[8.5px]">-</td>
                <td colSpan={2} className="p-1 border-r border-slate-300 font-medium">
                  Less: Scholarship / Fee Concession
                </td>
                <td className="p-1 text-right font-bold font-mono">
                  -₹{discountAmount.toLocaleString('en-IN')}
                </td>
              </tr>
            )}

            {/* Fine if applicable */}
            {fineAmount > 0 && (
              <tr className="border-b border-slate-200 text-red-800 bg-red-50/50">
                <td className="p-1 border-r border-slate-300 text-center text-[8.5px]">+</td>
                <td colSpan={2} className="p-1 border-r border-slate-300 font-medium">
                  Add: Late Fee Surcharge
                </td>
                <td className="p-1 text-right font-bold font-mono">
                  +₹{fineAmount.toLocaleString('en-IN')}
                </td>
              </tr>
            )}

            {/* Total Row */}
            <tr className="bg-slate-100 font-bold border-t border-slate-400">
              <td colSpan={3} className="p-1 border-r border-slate-300 text-right text-[9.5px]">
                Total Amount Deposited:
              </td>
              <td className="p-1 text-right text-[10.5px] font-black text-emerald-800 font-mono">
                ₹{paidAmount.toLocaleString('en-IN')}
              </td>
            </tr>
          </tbody>
        </table>

        {/* 4. Amount in Words & Outstanding Dues Bar */}
        <div className="flex items-center justify-between text-[9px] p-1 bg-slate-50 border border-slate-200 rounded mb-1">
          <div className="flex-1 pr-2">
            <span className="text-slate-500 text-[8px] block">Amount in words:</span>
            <strong className="text-slate-900 italic font-semibold truncate block">
              {numberToIndianWords(paidAmount)}
            </strong>
          </div>
          {balanceDue > 0 && (
            <div className="text-right border-l border-slate-300 pl-2 shrink-0">
              <span className="text-amber-700 text-[8px] block font-bold">Outstanding Dues:</span>
              <strong className="text-amber-800 font-black font-mono">
                ₹{balanceDue.toLocaleString('en-IN')}
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* 5. Footer & Signatures */}
      <div className="flex items-end justify-between pt-1 border-t border-slate-300 text-[8px] text-slate-500 mt-auto">
        <div>
          <p className="italic leading-tight">
            * Computer generated receipt. Retain this receipt for income tax deduction & school records.
          </p>
          <p className="text-[7.5px] text-slate-400 mt-0.5">
            Collected by: {payment.collectedBy || 'Accounts Office'} • System Verified
          </p>
        </div>

        <div className="flex items-end gap-5 text-center">
          <div>
            <div className="h-4 border-b border-dashed border-slate-400 w-22 mb-0.5"></div>
            <span className="font-semibold text-slate-700 block text-[7.5px]">
              Depositor Signature
            </span>
          </div>
          <div>
            <div className="h-4 border-b border-dashed border-slate-400 w-26 mb-0.5"></div>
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
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  // Manage body class for @media print isolation
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('receipt-modal-active');
    } else {
      document.body.classList.remove('receipt-modal-active');
    }
    return () => {
      document.body.classList.remove('receipt-modal-active');
    };
  }, [isOpen]);

  if (!isOpen || !payment) return null;

  // Resolve associated student
  const allStudents = api.getStudents();
  const resolvedStudent =
    student ||
    allStudents.find(
      (s) => s.id === payment.studentId || s.admissionNumber === payment.admissionNumber
    ) ||
    null;

  // Resolve associated ledger
  const allLedgers = api.getFeeLedgersSync();
  const resolvedLedger =
    allLedgers.find(
      (l) =>
        (payment.receiptNumber && l.receiptNumber === payment.receiptNumber) ||
        (l.studentId === payment.studentId &&
          (l.feeType === payment.feeType ||
            (payment.feeType && l.feeMonth && payment.feeType.includes(l.feeMonth))))
    ) || null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    setIsExportingPdf(true);
    try {
      const ok = exportReceiptToPdf({
        payment,
        student: resolvedStudent,
        ledger: resolvedLedger,
        settings,
      });
      if (ok) {
        setDownloadSuccess(true);
        setTimeout(() => setDownloadSuccess(false), 3000);
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const modalContent = (
    <div
      id="receipt-modal-portal-root"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto print:p-0 print:bg-white print:static print:overflow-visible print:block print:h-auto print:w-full"
    >
      {/* Modal Container */}
      <div
        id="receipt-modal-dialog"
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl my-6 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0 print:rounded-none"
      >
        {/* Controls Toolbar (strictly hidden during print) */}
        <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <div className="text-xs font-bold flex items-center gap-2">
              <span>Fee Receipt #{payment.receiptNumber}</span>
              <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 font-semibold">
                Two-Copy A4 Print Layout • 1 Page
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              School Copy and Student Copy formatted to fit on a single A4 portrait sheet.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {downloadSuccess && (
              <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Downloaded!</span>
              </span>
            )}

            <button
              id="btn-download-pdf"
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer disabled:opacity-50"
              title="Download single-page vector A4 PDF"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Generating...' : 'Download PDF'}</span>
            </button>

            <button
              id="btn-print-action"
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              title="Print 1-page A4 document"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4 Receipt (2 Copies)</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close receipt preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Area: Single A4 Sheet containing exactly 2 copies (School Copy + Student Copy) */}
        <div
          id="printable-fee-receipt-container"
          className="p-3 bg-white font-sans text-slate-900 print:p-0 flex flex-col justify-between h-[272mm] max-h-[272mm] overflow-hidden box-border"
        >
          {/* COPY 1: SCHOOL COPY */}
          <ReceiptSlip
            copyType="SCHOOL COPY"
            payment={payment}
            student={resolvedStudent}
            ledger={resolvedLedger}
            settings={settings}
          />

          {/* PERFORATION / CUTTING LINE */}
          <div className="relative py-1 text-center my-auto shrink-0 print:my-0.5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-dashed border-slate-400"></div>
            </div>
            <div className="relative inline-flex items-center gap-1.5 bg-white px-2.5 text-[8px] font-mono text-slate-500 uppercase tracking-widest print:text-slate-600">
              <Scissors className="w-3 h-3 text-slate-400" />
              <span>Cut Along This Line</span>
              <Scissors className="w-3 h-3 text-slate-400" />
            </div>
          </div>

          {/* COPY 2: STUDENT COPY */}
          <ReceiptSlip
            copyType="STUDENT COPY"
            payment={payment}
            student={resolvedStudent}
            ledger={resolvedLedger}
            settings={settings}
          />
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
