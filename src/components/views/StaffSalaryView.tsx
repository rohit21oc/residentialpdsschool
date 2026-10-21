import React, { useState, useEffect, useMemo } from 'react';
import {
  Banknote,
  Search,
  Filter,
  Calendar,
  Printer,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Eye,
  CreditCard,
  Building2,
  User,
  ShieldCheck,
  Plus,
  Sparkles,
  DollarSign,
  Download,
  History,
  Check,
  ChevronRight,
  TrendingDown,
  Info,
} from 'lucide-react';
import { StaffPayrollRecord, TeacherStaff, UserRole, SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { SalaryDetailModal } from '../modals/SalaryDetailModal';
import { PrintableSalarySlipModal } from '../modals/PrintableSalarySlipModal';
import { MarkSalaryPaidModal } from '../modals/MarkSalaryPaidModal';

interface StaffSalaryViewProps {
  userRole?: UserRole;
  currentUser?: any;
  settings?: SchoolSettings | null;
}

const MONTH_OPTIONS = [
  { value: '01', name: 'January' },
  { value: '02', name: 'February' },
  { value: '03', name: 'March' },
  { value: '04', name: 'April' },
  { value: '05', name: 'May' },
  { value: '06', name: 'June' },
  { value: '07', name: 'July' },
  { value: '08', name: 'August' },
  { value: '09', name: 'September' },
  { value: '10', name: 'October' },
  { value: '11', name: 'November' },
  { value: '12', name: 'December' },
];

const PAYMENT_METHOD_LABELS: Record<string, string> = { BANK_TRANSFER: 'Bank transfer', UPI: 'UPI', CHEQUE: 'Cheque', CASH: 'Cash' };
const formatPaymentMethod = (m?: string) => (m ? PAYMENT_METHOD_LABELS[m] || m : '—');

export const StaffSalaryView: React.FC<StaffSalaryViewProps> = ({
  userRole = 'SUPER_ADMIN',
  currentUser,
  settings,
}) => {
  // Authorization Check
  const canViewPayroll = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'HR_STAFF'].includes(
    userRole
  );
  const canManagePayroll = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'HR_STAFF'].includes(
    userRole
  );

  // School timezone (Asia/Kolkata). Payroll is generated for completed months, so the screen opens
  // on the most recent completed month.
  const istParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date());
  const istYear = Number(istParts.find((p) => p.type === 'year')?.value);
  const istMonth = Number(istParts.find((p) => p.type === 'month')?.value);
  const currentYear = istMonth === 1 ? istYear - 1 : istYear;
  const defaultMonthStr = String(istMonth === 1 ? 12 : istMonth - 1).padStart(2, '0');

  // Filter States
  const [selectedMonth, setSelectedMonth] = useState(defaultMonthStr);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'PENDING'>('ALL');

  // Data States
  const [payrollRecords, setPayrollRecords] = useState<StaffPayrollRecord[]>([]);
  const [staffList, setStaffList] = useState<TeacherStaff[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal States
  const [selectedDetailRecord, setSelectedDetailRecord] = useState<StaffPayrollRecord | null>(null);
  const [selectedPrintRecord, setSelectedPrintRecord] = useState<StaffPayrollRecord | null>(null);
  const [selectedPayRecord, setSelectedPayRecord] = useState<StaffPayrollRecord | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showHistoryStaffId, setShowHistoryStaffId] = useState<string | null>(null);

  // Generate Modal Form State
  const [genMonth, setGenMonth] = useState(defaultMonthStr);
  const [genYear, setGenYear] = useState(currentYear);
  const [genForce, setGenForce] = useState(false);

  // Load Data
  const loadPayrollData = async () => {
    setIsLoading(true);
    setActionMessage(null);
    try {
      const monthPrefix = `${selectedYear}-${selectedMonth}`;
      const staffMembers = api.getStaff();
      setStaffList(staffMembers);

      const res = await api.fetchStaffPayrollAsync({
        month: monthPrefix,
        year: selectedYear,
      });

      if (res && res.records) {
        setPayrollRecords(res.records);
      } else {
        setPayrollRecords(api.getStaffPayroll());
        setActionMessage({ type: 'error', text: 'Unable to load the latest payroll. Showing the last saved data — please refresh.' });
      }
    } catch (err: any) {
      console.error('Error loading payroll data:', err);
      setPayrollRecords(api.getStaffPayroll());
      setActionMessage({ type: 'error', text: 'Unable to load the latest payroll. Showing the last saved data — please refresh.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (canViewPayroll) {
      loadPayrollData();
    }
  }, [selectedMonth, selectedYear, canViewPayroll]);

  // Handle Manual Payroll Generation
  const handleGeneratePayroll = async () => {
    setIsGenerating(true);
    setActionMessage(null);
    try {
      const targetMonthKey = `${genYear}-${genMonth}`;
      const res = await api.generateStaffPayrollAsync(targetMonthKey, genYear, genForce);
      if (res.success) {
        const missing = res.notConfigured || [];
        setActionMessage({
          type: missing.length ? 'error' : 'success',
          text:
            res.message +
            (missing.length
              ? ` Set a salary for: ${missing.map((m) => `${m.name}${m.employeeId ? ` (${m.employeeId})` : ''}`).join(', ')}.`
              : ''),
        });
        setShowGenerateModal(false);
        // Switch view filter to generated month to view results immediately
        setSelectedMonth(genMonth);
        setSelectedYear(genYear);
        await loadPayrollData();
      } else {
        setActionMessage({
          type: 'error',
          text: res.message || 'Failed to generate payroll. Please try again.',
        });
      }
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err?.message || 'Error occurred while generating payroll.',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  // Filtered Records for Selected Month & Criteria
  const filteredRecords = useMemo(() => {
    const monthKey = `${selectedYear}-${selectedMonth}`;
    const monthName = MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.name || '';

    return payrollRecords.filter((rec) => {
      // Month match (either payrollMonth format YYYY-MM or month name)
      const matchesMonth =
        rec.payrollMonth === monthKey ||
        (rec.year === selectedYear && rec.month.toLowerCase().includes(monthName.toLowerCase()));

      if (!matchesMonth) return false;

      // Status filter
      if (statusFilter !== 'ALL' && rec.paymentStatus !== statusFilter) {
        return false;
      }

      // Department filter
      if (departmentFilter !== 'ALL' && (rec.department || '').toUpperCase() !== departmentFilter) {
        return false;
      }

      // Search Query: Name, Employee ID, or UAN Number
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = (rec.staffName || '').toLowerCase().includes(q);
        const matchesEmpId = (rec.employeeId || '').toLowerCase().includes(q);
        const matchesUan = (rec.uanNumber || '').toLowerCase().includes(q);
        if (!matchesName && !matchesEmpId && !matchesUan) {
          return false;
        }
      }

      return true;
    });
  }, [payrollRecords, selectedMonth, selectedYear, statusFilter, departmentFilter, searchQuery]);

  // Aggregate Dashboard Metrics
  const metrics = useMemo(() => {
    let totalMonthlyGross = 0;
    let totalNetPayable = 0;
    let totalLateDeductions = 0;
    let totalLeaveDeductions = 0;
    let totalOtherDeductions = 0;
    let totalDeductions = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let paidAmount = 0;
    let pendingAmount = 0;

    filteredRecords.forEach((rec) => {
      const gross = rec.monthlySalary || rec.grossSalary || 0;
      const net = rec.netSalary || 0;
      const late = rec.lateDeduction || 0;
      const leave = rec.unpaidLeaveDeduction || 0;
      const other = rec.otherDeductions || 0;

      totalMonthlyGross += gross;
      totalNetPayable += net;
      totalLateDeductions += late;
      totalLeaveDeductions += leave;
      totalOtherDeductions += other;
      totalDeductions += rec.totalDeductions || late + leave + other;

      if (rec.paymentStatus === 'PAID') {
        paidCount++;
        paidAmount += net;
      } else {
        pendingCount++;
        pendingAmount += net;
      }
    });

    return {
      recordCount: filteredRecords.length,
      totalMonthlyGross,
      totalNetPayable,
      totalLateDeductions,
      totalLeaveDeductions,
      totalOtherDeductions,
      totalDeductions,
      paidCount,
      pendingCount,
      paidAmount,
      pendingAmount,
    };
  }, [filteredRecords]);

  // Staff lookup helper for full details
  const getStaffForRecord = (rec: StaffPayrollRecord): TeacherStaff | null => {
    return (
      staffList.find(
        (s) => s.id === rec.staffId || (s.employeeId && s.employeeId.toUpperCase() === (rec.employeeId || '').toUpperCase())
      ) || null
    );
  };

  // History list for single staff modal
  const staffHistoryRecords = useMemo(() => {
    if (!showHistoryStaffId) return [];
    return payrollRecords
      .filter((p) => p.staffId === showHistoryStaffId || p.employeeId === showHistoryStaffId)
      .sort((a, b) => (b.salaryPeriodEnd || b.month).localeCompare(a.salaryPeriodEnd || a.month));
  }, [payrollRecords, showHistoryStaffId]);

  if (!canViewPayroll) {
    return (
      <div className="p-8 text-center max-w-lg mx-auto my-12 bg-white rounded-3xl border border-rose-200 shadow-sm">
        <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-2">Payroll Access Restricted</h2>
        <p className="text-sm text-slate-600">
          Staff salary and payroll records are strictly confidential. You do not have permissions to access the Institutional Payroll Module.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* 1. Module Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shadow-md shadow-emerald-600/20">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Staff Salary & Payroll Management
              </h1>
              <p className="text-xs text-slate-500">
                RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR • Automated monthly calculations, attendance deductions & pay slips
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={loadPayrollData}
            disabled={isLoading}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {canManagePayroll && (
            <button
              type="button"
              onClick={() => {
                setGenMonth(selectedMonth);
                setGenYear(selectedYear);
                setShowGenerateModal(true);
              }}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition-all"
            >
              <Sparkles className="w-4 h-4 text-emerald-200" />
              <span>Generate Payroll</span>
            </button>
          )}
        </div>
      </div>

      {/* Action Notification Alert */}
      {actionMessage && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs animate-in fade-in ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="font-medium">{actionMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-slate-400 hover:text-slate-600 font-bold px-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* 2. Payroll Dashboard Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Total Monthly Payroll */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] uppercase font-bold tracking-wider">Gross Payroll</span>
            <Building2 className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-900 font-mono">
            ₹{metrics.totalMonthlyGross.toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-slate-400">
            {metrics.recordCount} staff members active
          </p>
        </div>

        {/* Total Deductions */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] uppercase font-bold tracking-wider">Total Deductions</span>
            <TrendingDown className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-lg sm:text-xl font-black text-rose-700 font-mono">
            ₹{metrics.totalDeductions.toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-slate-400">
            Late: ₹{metrics.totalLateDeductions.toLocaleString('en-IN')} • Leave: ₹{metrics.totalLeaveDeductions.toLocaleString('en-IN')}
          </p>
        </div>

        {/* Net Disbursable */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] uppercase font-bold tracking-wider">Net Payable</span>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-lg sm:text-xl font-black text-emerald-700 font-mono">
            ₹{metrics.totalNetPayable.toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-slate-400">
            Post attendance deductions
          </p>
        </div>

        {/* Paid Salaries */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] uppercase font-bold tracking-wider">Paid Salaries</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-900 font-mono">
            {metrics.paidCount}{' '}
            <span className="text-xs font-semibold text-slate-400">
              (₹{metrics.paidAmount.toLocaleString('en-IN')})
            </span>
          </div>
          <p className="text-[10px] text-emerald-600 font-medium">Disbursed successfully</p>
        </div>

        {/* Pending Salaries */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-1 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] uppercase font-bold tracking-wider">Pending Salaries</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg sm:text-xl font-black text-amber-700 font-mono">
            {metrics.pendingCount}{' '}
            <span className="text-xs font-semibold text-slate-400">
              (₹{metrics.pendingAmount.toLocaleString('en-IN')})
            </span>
          </div>
          <p className="text-[10px] text-amber-600 font-medium">Awaiting disbursement</p>
        </div>
      </div>

      {/* 3. Controls & Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Month Selector */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Payroll Month
            </label>
            <div className="relative">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Year Selector */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Year
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
              <option value={2027}>2027</option>
            </select>
          </div>

          {/* Department Filter */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Department
            </label>
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">All Departments</option>
              <option value="ACADEMICS">Academics</option>
              <option value="ADMINISTRATION">Administration</option>
              <option value="SCIENCE">Science</option>
              <option value="MATHEMATICS">Mathematics</option>
              <option value="LANGUAGES">Languages</option>
              <option value="SPORTS">Sports & Physical Ed.</option>
              <option value="HOSTEL">Hostel Management</option>
              <option value="TRANSPORT">Transport</option>
            </select>
          </div>

          {/* Payment Status Filter */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Payment Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">Paid Only</option>
              <option value="PENDING">Pending Only</option>
            </select>
          </div>

          {/* Search Query: Name, Emp ID, UAN */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Search Staff
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, ID or UAN..."
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 4. Salary Table with one staff member per row */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-bold text-xs text-slate-900">
              Salary Register for {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.name} {selectedYear}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
              {filteredRecords.length} records
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span>Daily Salary = Monthly / 30</span>
            <span>•</span>
            <span>Late = 25% of 1 Day</span>
            <span>•</span>
            <span>Unpaid Leave = 1 Day</span>
          </div>
        </div>

        {/* Phone layout: one card per salary record (the table below is used on tablets and desktops) */}
        <ul className="md:hidden divide-y divide-slate-100" aria-label="Salary register">
          {isLoading ? (
            <li className="py-10 text-center text-slate-500 text-xs" role="status">Loading payroll register…</li>
          ) : filteredRecords.length === 0 ? (
            <li className="py-10 px-4 text-center text-slate-500 text-xs">
              No payroll records for {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.name} {selectedYear}.
            </li>
          ) : (
            filteredRecords.map((rec) => {
              const isPaid = rec.paymentStatus === 'PAID';
              const totalDed = (rec.lateDeduction || 0) + (rec.unpaidLeaveDeduction || 0) + (rec.otherDeductions || 0);
              return (
                <li key={`card-${rec.id}`} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 break-words">{rec.staffName}</div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono">{rec.employeeId}</span>
                        {rec.designation ? ` • ${rec.designation}` : ''}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isPaid ? 'PAID' : 'PENDING'}
                    </span>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <dt className="text-slate-500">Monthly</dt>
                      <dd className="font-mono font-semibold">₹{(rec.monthlySalary || rec.grossSalary || 0).toLocaleString('en-IN')}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Deductions</dt>
                      <dd className="font-mono font-semibold text-rose-700">{totalDed > 0 ? `-₹${totalDed.toLocaleString('en-IN')}` : '₹0'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Net</dt>
                      <dd className="font-mono font-bold text-emerald-800">₹{(rec.netSalary || 0).toLocaleString('en-IN')}</dd>
                    </div>
                  </dl>
                  {isPaid && (
                    <p className="text-[11px] text-slate-500">
                      Paid {rec.paymentDate || ''}{rec.paymentMethod ? ` • ${formatPaymentMethod(rec.paymentMethod)}` : ''}
                      {rec.transactionReference ? ` • Ref ${rec.transactionReference}` : ''}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setSelectedDetailRecord(rec)} className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold">
                      <Eye className="w-4 h-4" /> Details
                    </button>
                    <button type="button" onClick={() => setSelectedPrintRecord(rec)} className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-lg bg-blue-50 text-blue-800 text-xs font-semibold">
                      <Printer className="w-4 h-4" /> Slip
                    </button>
                    {canManagePayroll && !isPaid && (
                      <button type="button" onClick={() => setSelectedPayRecord(rec)} className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold">
                        <CreditCard className="w-4 h-4" /> Mark paid
                      </button>
                    )}
                    <button type="button" onClick={() => setShowHistoryStaffId(rec.staffId)} className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-lg bg-purple-50 text-purple-800 text-xs font-semibold">
                      <History className="w-4 h-4" /> History
                    </button>
                  </div>
                </li>
              );
            })
          )}
        </ul>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100/70 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Staff Member & ID</th>
                <th className="py-3 px-3">Designation</th>
                <th className="py-3 px-3">Monthly Salary</th>
                <th className="py-3 px-3 text-rose-700">Late Ded.</th>
                <th className="py-3 px-3 text-rose-700">Leave Ded.</th>
                <th className="py-3 px-3 text-slate-600">Other Ded.</th>
                <th className="py-3 px-3 text-emerald-800">Net Payable</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Payment Date</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-600" />
                    <span>Loading payroll register...</span>
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400 space-y-2">
                    <Info className="w-8 h-8 mx-auto text-slate-300" />
                    <p className="font-semibold text-slate-600 text-sm">
                      No payroll records found for {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.name} {selectedYear}
                    </p>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Salaries for completed months are calculated from attendance when this page loads. Use "Generate Payroll" to calculate a completed month or recalculate unpaid salaries.
                    </p>
                    {canManagePayroll && (
                      <button
                        type="button"
                        onClick={() => {
                          setGenMonth(selectedMonth);
                          setGenYear(selectedYear);
                          setShowGenerateModal(true);
                        }}
                        className="mt-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Generate for {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.name}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const monthlySalary = rec.monthlySalary || rec.grossSalary || 0;
                  const lateDeduction = rec.lateDeduction || 0;
                  const unpaidDeduction = rec.unpaidLeaveDeduction || 0;
                  const otherDeductions = rec.otherDeductions || 0;
                  const netSalary = rec.netSalary || 0;
                  const isPaid = rec.paymentStatus === 'PAID';

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* 1. Staff Name / Employee ID / UAN */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 font-black text-xs flex items-center justify-center shrink-0 border border-slate-200">
                            {rec.staffName.charAt(0)}
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 block leading-tight">
                              {rec.staffName}
                            </span>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5">
                              <span className="font-mono font-semibold">{rec.employeeId}</span>
                              {rec.uanNumber && (
                                <span className="font-mono text-emerald-700 bg-emerald-50 px-1 py-0.2 rounded border border-emerald-200">
                                  UAN: {rec.uanNumber}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 2. Designation */}
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-800 block leading-tight">
                          {rec.designation}
                        </span>
                        <span className="text-[10px] text-slate-400 capitalize">
                          {rec.department || 'Academics'}
                        </span>
                      </td>

                      {/* 3. Monthly Salary */}
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">
                        ₹{monthlySalary.toLocaleString('en-IN')}
                      </td>

                      {/* 4. Late Deduction */}
                      <td className="py-3 px-3 font-mono text-rose-700 font-semibold">
                        {lateDeduction > 0 ? (
                          <div>
                            <span>-₹{lateDeduction.toLocaleString('en-IN')}</span>
                            <span className="block text-[10px] text-rose-500 font-normal">
                              ({rec.lateDays || 0} late)
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400 font-normal">₹0</span>
                        )}
                      </td>

                      {/* 5. Unpaid Leave Deduction */}
                      <td className="py-3 px-3 font-mono text-rose-700 font-semibold">
                        {unpaidDeduction > 0 ? (
                          <div>
                            <span>-₹{unpaidDeduction.toLocaleString('en-IN')}</span>
                            <span className="block text-[10px] text-rose-500 font-normal">
                              ({rec.unpaidLeaveDays || 0} days)
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400 font-normal">₹0</span>
                        )}
                      </td>

                      {/* 6. Other Deductions */}
                      <td className="py-3 px-3 font-mono text-slate-600">
                        {otherDeductions > 0 ? (
                          `-₹${otherDeductions.toLocaleString('en-IN')}`
                        ) : (
                          <span className="text-slate-400">₹0</span>
                        )}
                      </td>

                      {/* 7. Net Payable */}
                      <td className="py-3 px-3 font-mono font-black text-emerald-800 text-sm">
                        ₹{netSalary.toLocaleString('en-IN')}
                      </td>

                      {/* 8. Payment Status */}
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            isPaid
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {isPaid ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>PAID</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>PENDING</span>
                            </>
                          )}
                        </span>
                      </td>

                      {/* 9. Payment Date */}
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                        {isPaid && rec.paymentDate ? (
                          <div>
                            <span className="font-semibold text-slate-800">{rec.paymentDate}</span>
                            <span className="block text-[10px] text-slate-400">
                              {rec.paymentMethod ? formatPaymentMethod(rec.paymentMethod) : '—'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Unpaid</span>
                        )}
                      </td>

                      {/* 10. Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* View Salary Details */}
                          <button
                            type="button"
                            title="View Salary Calculation Breakdown"
                            aria-label="View Salary Calculation Breakdown"
                            onClick={() => setSelectedDetailRecord(rec)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {/* Print Salary Slip */}
                          <button
                            type="button"
                            title="Download / Print Salary Slip"
                            aria-label="Download / Print Salary Slip"
                            onClick={() => setSelectedPrintRecord(rec)}
                            className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          {/* Mark as Paid (Only for authorized roles when pending) */}
                          {canManagePayroll && !isPaid && (
                            <button
                              type="button"
                              title="Mark Salary as Paid"
                              onClick={() => setSelectedPayRecord(rec)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 transition-colors shadow-2xs"
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>Pay</span>
                            </button>
                          )}

                          {/* View Payment History for this staff */}
                          <button
                            type="button"
                            title="View Staff Payment History"
                            aria-label="View Staff Payment History"
                            onClick={() => setShowHistoryStaffId(rec.staffId)}
                            className="p-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 transition-colors"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Generate Payroll Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden p-6 space-y-5 animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Automated Payroll Engine</h3>
                  <p className="text-[11px] text-slate-500">Calculate monthly salaries and attendance deductions</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGenerateModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Target Month</label>
                  <select
                    value={genMonth}
                    onChange={(e) => setGenMonth(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-slate-50"
                  >
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Target Year</label>
                  <select
                    value={genYear}
                    onChange={(e) => setGenYear(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-slate-50"
                  >
                    <option value={2026}>2026</option>
                    <option value={2025}>2025</option>
                    <option value={2027}>2027</option>
                  </select>
                </div>
              </div>

              {/* Deduction Rules Explanatory Box */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-[11px] text-slate-600">
                <div className="font-bold text-slate-800 flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 text-blue-600" />
                  <span>Institutional Attendance Deduction Policy</span>
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-slate-500">
                  <li><strong>Daily Salary Rate:</strong> Monthly Salary / 30</li>
                  <li><strong>Late Arrival:</strong> 25% of one day's salary per qualifying late day</li>
                  <li><strong>Unpaid Leave:</strong> 1 full day's salary per qualifying unpaid absence day</li>
                  <li>Approved paid leaves, holidays, and weekly offs are excluded</li>
                  <li>Days with no attendance marked are not deducted</li>
                  <li>Only completed months can be generated; paid salaries are never changed</li>
                </ul>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="genForceCheck"
                  checked={genForce}
                  onChange={(e) => setGenForce(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                />
                <label htmlFor="genForceCheck" className="text-slate-700 cursor-pointer font-medium">
                  Re-calculate existing unpaid records for this month
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowGenerateModal(false)}
                className="px-4 py-2 border border-slate-200 rounded-xl text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={handleGeneratePayroll}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-60"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-emerald-200" />
                    <span>Generate Payroll</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Staff Payment History Drawer / Modal */}
      {showHistoryStaffId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-purple-400" />
                <div>
                  <h3 className="font-bold text-sm">Historical Payroll Records</h3>
                  <p className="text-[11px] text-slate-400">
                    {staffHistoryRecords[0]?.staffName || 'Staff Member'} ({staffHistoryRecords[0]?.employeeId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryStaffId(null)}
                className="w-7 h-7 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center hover:bg-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
              {staffHistoryRecords.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  No previous salary slips generated for this staff member.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Month</th>
                      <th className="py-2.5 px-3">Gross</th>
                      <th className="py-2.5 px-3">Deductions</th>
                      <th className="py-2.5 px-3">Net Disbursed</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Slip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staffHistoryRecords.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{item.month}</td>
                        <td className="py-2.5 px-3 font-mono">₹{(item.monthlySalary || item.grossSalary || 0).toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 font-mono text-rose-600">-₹{(item.totalDeductions || 0).toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">₹{(item.netSalary || 0).toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              item.paymentStatus === 'PAID'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {item.paymentStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPrintRecord(item);
                            }}
                            className="p-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100"
                            title="Print Slip"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 text-right">
              <button
                type="button"
                onClick={() => setShowHistoryStaffId(null)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Salary Breakdown Modal */}
      {selectedDetailRecord && (
        <SalaryDetailModal
          isOpen={!!selectedDetailRecord}
          onClose={() => setSelectedDetailRecord(null)}
          record={selectedDetailRecord}
          canManage={canManagePayroll}
          onMarkPaidClick={(rec) => {
            setSelectedDetailRecord(null);
            setSelectedPayRecord(rec);
          }}
          onPrintClick={(rec) => {
            setSelectedDetailRecord(null);
            setSelectedPrintRecord(rec);
          }}
        />
      )}

      {/* 8. Official Salary Slip Print Modal */}
      {selectedPrintRecord && (
        <PrintableSalarySlipModal
          isOpen={!!selectedPrintRecord}
          onClose={() => setSelectedPrintRecord(null)}
          record={selectedPrintRecord}
          staff={getStaffForRecord(selectedPrintRecord)}
          settings={settings}
        />
      )}

      {/* 9. Mark Salary as Paid Modal */}
      {selectedPayRecord && (
        <MarkSalaryPaidModal
          isOpen={!!selectedPayRecord}
          onClose={() => setSelectedPayRecord(null)}
          record={selectedPayRecord}
          onSuccess={(updated) => {
            // Update in local records list
            setPayrollRecords((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            setActionMessage({
              type: 'success',
              text: `Payment successfully marked for ${updated.staffName} (${updated.month}).`,
            });
          }}
        />
      )}
    </div>
  );
};
