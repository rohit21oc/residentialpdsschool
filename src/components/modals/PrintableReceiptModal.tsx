import React, { useState } from 'react';
import { Printer, Download, Eye, X, Scissors, GraduationCap, Loader2, CheckCircle2 } from 'lucide-react';
import { FeePayment, SchoolSettings, Student, FeeLedgerEntry } from '../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { api } from '../../services/api';
import { getFileContentUrl } from '../../services/apiConfig';
import { fileUploadService } from '../../services/fileUploadService';
import { exportReceiptToPdf } from '../../utils/receiptPdfExporter';

export interface PrintableReceiptModalProps {
  payment: FeePayment | null;
  student?: Student | null;
  ledger?: FeeLedgerEntry | null;
  isOpen: boolean;
  onClose: () => void;
  settings?: SchoolSettings;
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
  const paidAmount = Number(payment.paidAmount ?? payment.amount ?? 0);
  const discountAmount = Number(payment.discount ?? ledger?.discount ?? 0);
  const fineAmount = Number(payment.fine ?? ledger?.fine ?? 0);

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
  const totalBillAmount = Number(payment.finalPayable ?? ledger?.total ?? ledger?.amount ?? paidAmount);
  const balanceDue = Number(
    payment.remainingBalance !== undefined
      ? payment.remainingBalance
      : payment.pendingAmount !== undefined
      ? payment.pendingAmount
      : ledger
      ? (ledger.pendingAmount ?? Math.max(0, totalBillAmount - (ledger.paidAmount || paidAmount)))
      : 0
  );

  const periodLabel = ledger?.feeMonth || ledger?.monthYear || ledger?.billingPeriod || payment.feeType;
  const invoiceNumber = payment.invoiceNumber || ledger?.invoiceNumber || ledger?.id || 'N/A';

  // Dynamic student photo resolution
  const photoKey = student?.photoFileKey || student?.photo;
  const studentPhotoUrl = photoKey
    ? (getFileContentUrl(photoKey) || fileUploadService.getFileUrl(photoKey))
    : '';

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
              {settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL'}
            </h3>
            <p className="text-[10px] text-slate-600 leading-tight mt-0.5">
              {settings.schoolAddress || 'Sheohar, Bihar - 843329'}
            </p>
            <p className="text-[9px] text-slate-500 mt-0.5 font-medium">
              CBSE Affiliation: {settings.affiliationNumber || '2130001'} • Code:{' '}
              {settings.schoolCode || 'SCH-091'} • Phone: {settings.contactNumber || '+91 94312 00000'}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span
            className={`inline-block px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded border ${
              isSchoolCopy
                ? 'bg-amber-100 text-amber-900 border-amber-300'
                : 'bg-emerald-100 text-emerald-900 border-emerald-300'
            }`}
          >
            {copyType}
          </span>
          <div className="text-[10px] font-bold text-slate-700 mt-1">
            Session: {payment.academicSession || ledger?.academicSession || settings.currentAcademicSession || '2026-2027'}
          </div>
        </div>
      </div>

      {/* Meta Bar with Student Details & Dynamic Photo */}
      <div className="flex items-center gap-3 p-2 bg-slate-50 border border-slate-200 rounded text-[10px] mb-2">
        {/* Dynamic Student Photo */}
        {studentPhotoUrl ? (
          <img
            src={studentPhotoUrl}
            alt={student?.name || payment.studentName}
            className="w-12 h-12 rounded-lg object-cover border border-slate-300 shadow-2xs shrink-0"
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
        ) : (
          <div className="w-12 h-12 rounded-lg bg-emerald-800 text-white flex items-center justify-center font-bold text-xs shrink-0 border border-emerald-700">
            {(student?.name || payment.studentName || 'ST').substring(0, 2).toUpperCase()}
          </div>
        )}

        <div className="grid grid-cols-4 gap-x-3 gap-y-1 flex-1">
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
              {student?.fatherName || student?.guardianName || student?.parentName || 'Parent / Guardian'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-[9px]">Payment Mode</span>
            <strong className="text-emerald-800 font-semibold truncate block">
              {payment.paymentMethod}{' '}
              {payment.transactionReference ? `(${payment.transactionReference})` : ''}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[9px]">Invoice / Bill Ref</span>
            <strong className="text-slate-800 font-mono truncate block">{invoiceNumber}</strong>
          </div>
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
                Less: Scholarship / Fee Concession / Discount
              </td>
              <td className="p-1 text-right font-bold">
                -₹{discountAmount.toLocaleString('en-IN')}
              </td>
            </tr>
          )}

          {/* Fine if applicable */}
          {fineAmount > 0 && (
            <tr className="border-b border-slate-200 text-rose-800 bg-rose-50/50">
              <td className="p-1 border-r border-slate-300 text-center">+</td>
              <td colSpan={2} className="p-1 border-r border-slate-300 font-medium">
                Add: Overdue Late Fee Surcharge / Fine
              </td>
              <td className="p-1 text-right font-bold text-rose-700">
                +₹{fineAmount.toLocaleString('en-IN')}
              </td>
            </tr>
          )}

          {/* Total Row */}
          <tr className="bg-slate-100 font-bold border-t border-slate-400">
            <td colSpan={3} className="p-1 border-r border-slate-300 text-right text-slate-800">
              Total Amount Deposited This Transaction:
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
        <div className="text-right border-l border-slate-300 pl-3 shrink-0">
          <span className={`text-[9px] block font-bold ${balanceDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
            {balanceDue > 0 ? 'Remaining Balance Due:' : 'Status:'}
          </span>
          <strong className={`font-black ${balanceDue > 0 ? 'text-rose-800 text-xs' : 'text-emerald-800 text-xs'}`}>
            {balanceDue > 0 ? `₹${balanceDue.toLocaleString('en-IN')}` : 'PAID IN FULL (NIL)'}
          </strong>
        </div>
      </div>

      {/* Footer / Signatures */}
      <div className="flex items-end justify-between pt-1 border-t border-slate-300 text-[9px] text-slate-500">
        <div>
          <p className="italic leading-tight">
            * Computer generated official receipt. Valid for all school and statutory accounts.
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
  ledger,
  isOpen,
  onClose,
  settings: customSettings,
}) => {
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadSuccess, setDownloadSuccess] = useState<boolean>(false);

  if (!isOpen || !payment) return null;

  const defaultSettings: SchoolSettings = {
    schoolName: 'Residential PDS Public School',
    schoolAddress: 'Sheohar, Bihar - 843329',
    schoolLogo: '',
    contactEmail: 'accounts@pdsschool.edu.in',
    contactNumber: '+91 94312 00000',
    affiliationNumber: '2130001',
    schoolCode: 'SCH-091',
    currentAcademicSession: '2026-2027',
  } as any;

  const settings = customSettings || defaultSettings;

  // Find associated student and ledger if not passed directly
  const allStudents = api.getStudents();
  const resolvedStudent =
    student ||
    allStudents.find(
      (s) => s.id === payment.studentId || s.admissionNumber === payment.admissionNumber
    ) ||
    null;

  const allLedgers = api.getFeeLedgersSync();
  const resolvedLedger =
    ledger ||
    allLedgers.find(
      (l) =>
        (payment.ledgerId && l.id === payment.ledgerId) ||
        (payment.receiptNumber && l.receiptNumber === payment.receiptNumber) ||
        (payment.invoiceNumber && l.invoiceNumber === payment.invoiceNumber) ||
        (l.studentId === payment.studentId &&
          (l.feeType === payment.feeType ||
            (payment.feeType && l.feeMonth && payment.feeType.includes(l.feeMonth))))
    ) ||
    null;

  const handlePrint = () => {
    document.body.classList.add('receipt-modal-print-active');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('receipt-modal-print-active');
    }, 1000);
  };

  const handleDownload = async () => {
    setIsDownloading(true);
    setDownloadSuccess(false);
    try {
      const success = await exportReceiptToPdf(
        'printable-receipt-a4-area',
        `Receipt-${payment.receiptNumber || 'FeePayment'}.pdf`
      );
      if (success) {
        setDownloadSuccess(true);
        setTimeout(() => setDownloadSuccess(false), 3000);
      }
    } catch (e) {
      console.error('Failed to download receipt PDF:', e);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      {/* Container styled specifically for A4 portrait printing */}
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl my-4 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0">
        {/* Controls Toolbar: Preview | Download | Print (hidden during print) */}
        <div className="px-5 py-3.5 bg-slate-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden border-b border-slate-800">
          <div>
            <div className="text-xs font-bold flex items-center gap-2">
              <span className="text-emerald-400 font-mono text-sm">#{payment.receiptNumber}</span>
              <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
                Official A4 Dual Receipt
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Available immediately: Preview, sharp A4 PDF Download, and Print.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* 1. Preview Indicator */}
            <div className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium border border-slate-700">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              <span>Preview</span>
            </div>

            {/* 2. Download A4 PDF */}
            <button
              id="btn-download-receipt-pdf"
              onClick={handleDownload}
              disabled={isDownloading}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors border border-slate-700 shadow-xs disabled:opacity-50"
              title="Download sharp A4 PDF receipt"
            >
              {isDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              ) : downloadSuccess ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Download className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>{isDownloading ? 'Generating...' : downloadSuccess ? 'Downloaded!' : 'Download PDF'}</span>
            </button>

            {/* 3. Print A4 Receipt */}
            <button
              id="btn-print-action"
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs"
              title="Print directly to A4 paper"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4</span>
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors ml-1"
              title="Close receipt preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Paper Area (A4 Portrait Layout with 2 Copies) */}
        <div
          id="printable-receipt-a4-area"
          className="p-4 sm:p-5 bg-white font-sans text-slate-900 print:p-2 space-y-2.5 print:space-y-2 overflow-y-auto max-h-[82vh] print:max-h-none print:overflow-visible"
        >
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
            <div className="relative inline-flex items-center gap-1.5 bg-white px-3 text-[9px] font-mono text-slate-500 uppercase tracking-widest print:text-slate-600">
              <Scissors className="w-3 h-3 text-slate-400" />
              <span>Cut Along This Perforation Line</span>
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
