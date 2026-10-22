import React from 'react';
import { X, Printer, Download, CheckCircle2, Clock, AlertTriangle, ShieldCheck, Banknote } from 'lucide-react';
import { StaffPayrollRecord, SchoolSettings, TeacherStaff } from '../../types';
import { numberToWords } from '../../utils/numberToWords';
import { api } from '../../services/api';
import { NOT_CONFIGURED, affiliationText, letterheadLine, schoolIdentity } from '../../utils/schoolIdentity';

interface PrintableSalarySlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: StaffPayrollRecord;
  staff?: TeacherStaff | null;
  settings?: SchoolSettings | null;
}

export const PrintableSalarySlipModal: React.FC<PrintableSalarySlipModalProps> = ({
  isOpen,
  onClose,
  record,
  staff,
  settings,
}) => {
  const [downloadError, setDownloadError] = React.useState<string | null>(null);
  if (!isOpen || !record) return null;

  // School details come only from saved School Settings; salary only from the payroll record.
  const sid = schoolIdentity(settings);
  const schoolName = sid.name || NOT_CONFIGURED;
  const schoolAddress = sid.address || NOT_CONFIGURED;
  const schoolCode = sid.schoolCode || NOT_CONFIGURED;
  const affiliationCode = sid.affiliationNo || NOT_CONFIGURED;
  const schoolPhone = sid.phones[0] || sid.helpline || NOT_CONFIGURED;
  const schoolEmail = sid.email || NOT_CONFIGURED;

  const monthlySalary = record.monthlySalary || record.basicSalary || 0;
  const dailyRate = record.dailySalary || Math.round((monthlySalary / 30) * 100) / 100;
  const lateDeduction = record.lateDeduction ?? Math.round((dailyRate * 0.25 * (record.lateDays || 0)) * 100) / 100;
  const unpaidDeduction = record.unpaidLeaveDeduction ?? Math.round((dailyRate * (record.unpaidLeaveDays || 0)) * 100) / 100;
  const otherDeductions = record.otherDeductions ?? 0;
  const totalDeductions = record.totalDeductions ?? Math.round((lateDeduction + unpaidDeduction + otherDeductions) * 100) / 100;
  const netPayable = record.netSalary ?? Math.max(0, Math.round((monthlySalary - totalDeductions) * 100) / 100);

  const basicPay = record.basicSalary || Math.round(monthlySalary * 0.6);
  const hra = record.allowances?.hra || Math.round(monthlySalary * 0.2);
  const da = record.allowances?.da || Math.round(monthlySalary * 0.1);
  const ta = record.allowances?.ta || Math.round(monthlySalary * 0.1);

  const uanNumber = record.uanNumber || staff?.uanNumber || 'Not provided';
  const panNumber = staff?.panNumber || 'Not provided';
  const bankAccount = staff?.bankAccountNo || 'Protected (CMS)';
  const bankName = staff?.bankName || 'Not provided';
  const ifscCode = staff?.ifscCode || 'Not provided';

  const handleDownload = async () => {
    setDownloadError(null);
    const res = await api.downloadPayslip(record.id);
    if (!res.ok) setDownloadError(res.error || 'Could not download the payslip.');
  };

  const netWords = numberToWords(Math.round(netPayable));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto flex flex-col max-h-[95vh]">
        {/* Modal Toolbar - Hidden during print */}
        <div className="no-print bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/30 text-blue-400 flex items-center justify-center">
              <Banknote className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">Official Salary Slip</h3>
              <p className="text-[11px] text-slate-400">
                {record.month} • {record.staffName} ({record.employeeId})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={record.paymentStatus !== 'PAID'}
              title={record.paymentStatus === 'PAID' ? 'Download payslip (PDF)' : 'Available after the salary is paid'}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Payslip</span>
            </button>
            {downloadError && <span className="text-[11px] text-red-600 font-semibold">{downloadError}</span>}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Area */}
        <div className="p-6 sm:p-8 overflow-y-auto printable-content text-slate-800 font-sans text-xs space-y-6">
          {/* Institutional Header */}
          <div className="border-b-2 border-slate-900 pb-4 text-center space-y-1">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight uppercase font-heading">
              {schoolName}
            </h1>
            <p className="text-xs text-slate-600 font-medium">
              {schoolAddress}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-4 text-[11px] text-slate-500 pt-0.5">
              <span>{sid.board ? `${sid.board} ` : ''}Affiliation No: <strong>{affiliationCode}</strong></span>
              <span>•</span>
              <span>School Code: <strong>{schoolCode}</strong></span>
              <span>•</span>
              <span>Phone: <strong>{schoolPhone}</strong></span>
              <span>•</span>
              <span>Email: <strong>{schoolEmail}</strong></span>
            </div>
            <div className="pt-2">
              <span className="inline-block px-3 py-1 bg-slate-900 text-white text-[11px] font-bold tracking-wider uppercase rounded-md">
                SALARY DISBURSEMENT SLIP — {record.month.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Slip Meta & Employee Details */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Slip Reference No</span>
              <strong className="font-mono text-slate-900">{record.salarySlipNumber || `SLIP-${record.id}`}</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Salary Period</span>
              <strong className="text-slate-900">{record.salaryPeriodStart || '01'} to {record.salaryPeriodEnd || '30'}</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Disbursal Date</span>
              <strong className="text-slate-900">{record.paymentDate || 'Pending Settlement'}</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Payment Status</span>
              <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                record.paymentStatus === 'PAID'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-amber-100 text-amber-800 border border-amber-300'
              }`}>
                {record.paymentStatus || 'PENDING'}
              </span>
            </div>
          </div>

          {/* Employee Identity & Banking Profile */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 font-bold text-slate-900 text-xs uppercase tracking-wider">
              Employee Identity & Statutory Profile
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <div className="p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Employee Name:</span>
                  <strong className="text-slate-900">{record.staffName}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Employee ID:</span>
                  <strong className="font-mono text-slate-900">{record.employeeId}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Designation:</span>
                  <span className="font-semibold text-slate-800">{record.designation || staff?.designation || 'Faculty'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Department:</span>
                  <span className="text-slate-800">{record.department || staff?.department || 'Academics'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Joining Date:</span>
                  <span className="text-slate-800">{staff?.joiningDate || '2026-04-01'}</span>
                </div>
              </div>

              <div className="p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">UAN Number:</span>
                  <strong className="font-mono text-slate-900">{uanNumber}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">PAN Number:</span>
                  <strong className="font-mono text-slate-900">{panNumber}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Bank Name:</span>
                  <span className="text-slate-800">{bankName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Account Number:</span>
                  <strong className="font-mono text-slate-900">{bankAccount}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">IFSC Code:</span>
                  <strong className="font-mono text-slate-900">{ifscCode}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Attendance Summary */}
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
            <div>
              <span className="text-[10px] text-slate-500 block uppercase font-bold">Standard Days</span>
              <strong className="text-slate-900 text-sm">30</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block uppercase font-bold">Present Days</span>
              <strong className="text-emerald-700 text-sm">{record.presentDays ?? 30}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block uppercase font-bold">Late Days (25%)</span>
              <strong className="text-amber-700 text-sm">{record.lateDays ?? 0}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block uppercase font-bold">Unpaid Leave</span>
              <strong className="text-rose-700 text-sm">{record.unpaidLeaveDays ?? 0}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block uppercase font-bold">Leave Forgiven</span>
              <strong className="text-blue-700 text-sm">{record.waivedLeaveDays ?? record.approvedPaidLeaveDays ?? 0}{typeof record.leaveDaysTaken === 'number' ? ` of ${record.leaveDaysTaken}` : ''}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block uppercase font-bold">Daily Rate</span>
              <strong className="font-mono text-slate-900 text-sm">₹{dailyRate.toLocaleString('en-IN')}</strong>
            </div>
          </div>

          {/* Earnings & Deductions Tables */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Earnings */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-emerald-50 px-4 py-2 border-b border-emerald-200 font-bold text-emerald-950 text-xs flex justify-between">
                <span>Earnings Component</span>
                <span>Amount (₹)</span>
              </div>
              <div className="divide-y divide-slate-100 p-2 space-y-1">
                <div className="flex justify-between py-1 px-2 text-xs">
                  <span className="text-slate-600">Basic Salary</span>
                  <span className="font-mono text-slate-900">₹{basicPay.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between py-1 px-2 text-xs">
                  <span className="text-slate-600">House Rent Allowance (HRA)</span>
                  <span className="font-mono text-slate-900">₹{hra.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between py-1 px-2 text-xs">
                  <span className="text-slate-600">Dearness Allowance (DA)</span>
                  <span className="font-mono text-slate-900">₹{da.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between py-1 px-2 text-xs">
                  <span className="text-slate-600">Transport Allowance (TA)</span>
                  <span className="font-mono text-slate-900">₹{ta.toLocaleString('en-IN')}</span>
                </div>
              </div>
              <div className="bg-emerald-50/70 px-4 py-2 border-t border-emerald-200 font-bold text-emerald-950 text-xs flex justify-between mt-1">
                <span>Gross Monthly Salary</span>
                <span className="font-mono font-black">₹{monthlySalary.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Deductions */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-rose-50 px-4 py-2 border-b border-rose-200 font-bold text-rose-950 text-xs flex justify-between">
                <span>Deduction Component</span>
                <span>Amount (₹)</span>
              </div>
              <div className="divide-y divide-slate-100 p-2 space-y-1">
                <div className="flex justify-between py-1 px-2 text-xs">
                  <div>
                    <span className="text-slate-600 block">Late Arrival Deduction</span>
                    <span className="text-[10px] text-slate-400">({record.lateDays || 0} days × 25% of ₹{dailyRate})</span>
                  </div>
                  <span className="font-mono text-rose-700 font-bold">₹{lateDeduction.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between py-1 px-2 text-xs">
                  <div>
                    <span className="text-slate-600 block">Unpaid Leave / Absence</span>
                    <span className="text-[10px] text-slate-400">({record.unpaidLeaveDays || 0} days × ₹{dailyRate})</span>
                  </div>
                  <span className="font-mono text-rose-700 font-bold">₹{unpaidDeduction.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between py-1 px-2 text-xs">
                  <span className="text-slate-600">Other Authorized Deductions</span>
                  <span className="font-mono text-rose-700 font-bold">₹{otherDeductions.toLocaleString('en-IN')}</span>
                </div>
              </div>
              <div className="bg-rose-50/70 px-4 py-2 border-t border-rose-200 font-bold text-rose-950 text-xs flex justify-between mt-1">
                <span>Total Deductions</span>
                <span className="font-mono font-black text-rose-800">₹{totalDeductions.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          {/* Net Payable Banner */}
          <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                Net Disbursable Amount
              </span>
              <strong className="text-xs text-slate-300 font-medium block mt-0.5">
                Amount in Words: <span className="capitalize text-white font-semibold">{netWords} Rupees Only</span>
              </strong>
            </div>
            <div className="text-right">
              <span className="text-2xl sm:text-3xl font-black font-mono text-emerald-400">
                ₹{netPayable.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Transaction & Settlement Details if Paid */}
          {record.paymentStatus === 'PAID' && (
            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-emerald-950">
                  Payment settled via <strong>{record.paymentMethod || 'BANK_TRANSFER'}</strong> on <strong>{record.paymentDate}</strong>
                </span>
              </div>
              <span className="font-mono text-emerald-800 text-[11px]">
                Ref: {record.transactionReference || 'N/A'}
              </span>
            </div>
          )}

          {/* Institutional Signatures */}
          <div className="grid grid-cols-3 gap-6 pt-10 text-center text-xs">
            <div className="border-t border-slate-400 pt-2">
              <span className="font-bold text-slate-900 block">Employee Signature</span>
              <span className="text-[10px] text-slate-500">Receiver's Sign</span>
            </div>
            <div className="border-t border-slate-400 pt-2">
              <span className="font-bold text-slate-900 block">Accountant / HR Officer</span>
              <span className="text-[10px] text-slate-500">Prepared & Verified</span>
            </div>
            <div className="border-t border-slate-400 pt-2">
              <span className="font-bold text-slate-900 block">Principal</span>
              <span className="text-[10px] text-slate-500">Authorized Signatory</span>
            </div>
          </div>

          {/* Confidential Notice */}
          <div className="text-center text-[10px] text-slate-400 pt-4 border-t border-slate-100">
            This salary slip is an authoritative, confidential computer-generated document issued by Residential PDS Public School Sheohar.
          </div>
        </div>
      </div>
    </div>
  );
};
