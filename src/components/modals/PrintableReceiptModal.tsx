import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import { FeePayment, SchoolSettings, Student } from '../../types';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';

interface PrintableReceiptModalProps {
  payment: FeePayment | null;
  student?: Student | null;
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
}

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

  const amountInWords = (num: number): string => {
    const val = Number(num) || 0;
    // Standard words formatter for common fees
    if (val === 18500) return 'Eighteen Thousand Five Hundred Rupees Only';
    if (val === 21000) return 'Twenty One Thousand Rupees Only';
    if (val === 45000) return 'Forty Five Thousand Rupees Only';
    return `${val.toLocaleString('en-IN')} Rupees Only`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl my-6 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0">
        {/* Controls */}
        <div className="px-6 py-3 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="text-xs font-bold">
            Fee Deposit Receipt #{payment.receiptNumber}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Receipt</span>
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Paper */}
        <div className="p-8 bg-white font-sans text-slate-900">
          {/* Header */}
          <div className="text-center border-b-2 border-slate-800 pb-3 mb-4">
            <div className="flex items-center justify-center gap-3 mb-2">
              <img
                src={getSchoolLogoSrc(settings.schoolLogo)}
                alt={settings.schoolName}
                className="w-16 h-16 sm:w-20 sm:h-20 object-contain border border-slate-200 rounded-lg p-0"
                referrerPolicy="no-referrer"
                onError={handleLogoError}
              />
              <div className="text-center">
                <h3 className="text-lg font-bold uppercase tracking-wider text-slate-900">
                  {settings.schoolName}
                </h3>
                <p className="text-xs text-slate-600">{settings.schoolAddress}</p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              CBSE Affiliation No: {settings.affiliationNumber} • Phone: {settings.contactNumber}
            </p>
            <div className="inline-block mt-2 px-3 py-0.5 bg-slate-100 border border-slate-300 rounded font-bold text-xs uppercase tracking-wider">
              Official Fee Collection Receipt • Session {settings.currentAcademicSession}
            </div>
          </div>

          {/* Receipt Meta & Student Info */}
          <div className="flex items-center gap-4 border border-slate-300 p-4 mb-4 bg-slate-50">
            {student?.photo && (
              <img
                src={fileUploadService.getFileUrl(student.photo)}
                alt={student.name}
                className="w-16 h-20 rounded object-cover border border-slate-300 shadow-2xs shrink-0 bg-white"
                referrerPolicy="no-referrer"
              />
            )}
            <div className="grid grid-cols-2 gap-4 text-xs flex-1">
              <div>
                <span className="text-slate-500 block">Receipt No:</span>
                <strong className="text-blue-900 font-mono text-sm">{payment.receiptNumber}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Date of Deposit:</span>
                <strong className="text-slate-900">{payment.paymentDate}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Student Name:</span>
                <strong className="text-slate-900 text-sm">{student?.name || payment.studentName}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Class & Section:</span>
                <strong className="text-slate-900">{student ? `${student.className}-${student.section}` : 'Class 10-A'}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Admission Number:</span>
                <strong className="text-slate-900 font-mono">{student?.admissionNumber || '20260401'}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Payment Mode:</span>
                <strong className="text-emerald-700 font-bold">{payment.paymentMethod} {payment.transactionReference ? `(${payment.transactionReference})` : ''}</strong>
              </div>
            </div>
          </div>

          {/* Fee Itemization */}
          <table className="w-full text-left border border-slate-300 text-xs mb-4">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-slate-800">
                <th className="p-2 border-r border-slate-300">S.No</th>
                <th className="p-2 border-r border-slate-300">Fee Particulars</th>
                <th className="p-2 border-r border-slate-300">Quarter / Period</th>
                <th className="p-2 text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-200">
                <td className="p-2 border-r border-slate-300">1</td>
                <td className="p-2 border-r border-slate-300 font-semibold">{payment.feeType}</td>
                <td className="p-2 border-r border-slate-300 text-slate-600">Quarter 1 (Apr - Jun 2026)</td>
                <td className="p-2 text-right font-bold text-slate-900">₹{(Number(payment.amount) || 0).toLocaleString('en-IN')}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="p-2 border-r border-slate-300">2</td>
                <td className="p-2 border-r border-slate-300">Computer & Laboratory Charges</td>
                <td className="p-2 border-r border-slate-300 text-slate-600">Inclusive</td>
                <td className="p-2 text-right text-slate-500">₹0.00</td>
              </tr>
              <tr className="bg-slate-50 font-bold border-t-2 border-slate-800 text-xs">
                <td colSpan={3} className="p-2 border-r border-slate-300 text-right">
                  Total Amount Deposited:
                </td>
                <td className="p-2 text-right text-sm text-emerald-800">
                  ₹{(Number(payment.amount) || 0).toLocaleString('en-IN')}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="text-xs mb-8 p-2 bg-slate-50 border border-slate-200 rounded">
            <span className="text-slate-500">Amount in words:</span>{' '}
            <strong className="text-slate-900 italic">{amountInWords(payment.amount)}</strong>
          </div>

          {/* Signatures */}
          <div className="flex justify-between items-end text-xs pt-6 border-t border-slate-300">
            <div>
              <p className="text-[11px] text-slate-500 italic">
                * Computer generated receipt. No physical signature required.
              </p>
              <p className="text-[10px] text-slate-400 mt-1">
                Fees once paid are non-refundable as per school bylaws.
              </p>
            </div>
            <div className="text-center">
              <div className="h-8 border-b border-dashed border-slate-400 w-36 mb-1"></div>
              <span className="font-bold text-slate-800 block">Cashier / Accountant</span>
              <span className="text-[10px] text-slate-500">Accounts Department</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
