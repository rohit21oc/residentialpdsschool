import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  PlusCircle,
  Search,
  Filter,
  CreditCard,
  Printer,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RefreshCw,
  X,
  ChevronDown,
  Building,
  Bus,
} from 'lucide-react';
import { FeeLedgerEntry, FeePayment, Student, AcademicClass } from '../../types';
import { api } from '../../services/api';

interface MonthlyFeeLedgerPanelProps {
  onOpenReceipt: (payment: FeePayment) => void;
  classes: AcademicClass[];
  onSelectStudent?: (studentId: string) => void;
}

export const MonthlyFeeLedgerPanel: React.FC<MonthlyFeeLedgerPanelProps> = ({
  onOpenReceipt,
  classes,
  onSelectStudent,
}) => {
  const [ledgers, setLedgers] = useState<FeeLedgerEntry[]>(() => api.getFeeLedgersSync());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'PARTIAL' | 'PENDING'>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');

  // Generate Monthly Bills Modal
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState<boolean>(false);
  const [generateMonth, setGenerateMonth] = useState<string>('October 2026');
  const [generateClassId, setGenerateClassId] = useState<string>('ALL');
  const [generateDueDate, setGenerateDueDate] = useState<string>(
    new Date(Date.now() + 15 * 86400000).toISOString().substring(0, 10)
  );

  // Collect Payment Modal
  const [collectModalLedger, setCollectModalLedger] = useState<FeeLedgerEntry | null>(null);
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectMode, setCollectMode] = useState<'CASH' | 'ONLINE_UPI' | 'BANK_TRANSFER' | 'CHEQUE'>('CASH');
  const [collectRef, setCollectRef] = useState<string>('CASH-COUNTER');
  const [collectDiscount, setCollectDiscount] = useState<number>(0);
  const [collectFine, setCollectFine] = useState<number>(0);
  const [collectRemarks, setCollectRemarks] = useState<string>('');

  useEffect(() => {
    loadLedgers();
  }, []);

  const loadLedgers = async () => {
    setIsLoading(true);
    try {
      const data = await api.getFeeLedgers();
      setLedgers(data);
    } catch (e) {
      console.warn('Error loading ledgers:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateMonthlyBills = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const activeSession = api.getActiveAcademicSession()?.name || '2026-2027';
      const result = await api.generateMonthlyFees({
        academicSession: activeSession,
        monthYear: generateMonth,
        dueDate: generateDueDate,
        classId: generateClassId === 'ALL' ? undefined : generateClassId,
      });

      await loadLedgers();
      setIsGenerateModalOpen(false);
      setFeedbackMsg(result.message || `Generated bills successfully.`);
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenCollectModal = (ledger: FeeLedgerEntry) => {
    setCollectModalLedger(ledger);
    setCollectAmount(ledger.pendingAmount);
    setCollectDiscount(0);
    setCollectFine(0);
    setCollectMode('CASH');
    setCollectRef(`RCPT-${Date.now().toString().slice(-6)}`);
    setCollectRemarks(`Payment received for ${ledger.monthYear || ledger.billingPeriod}`);
  };

  const handleCollectPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectModalLedger) return;

    setIsLoading(true);
    try {
      const res = await api.collectFeeLedgerPayment(collectModalLedger.id, {
        amountPaid: Number(collectAmount) || 0,
        paymentMethod: collectMode,
        transactionReference: collectRef,
        discount: Number(collectDiscount) || 0,
        fine: Number(collectFine) || 0,
        remarks: collectRemarks,
      });

      setLedgers((prev) => prev.map((l) => (l.id === res.ledger.id ? res.ledger : l)));
      setCollectModalLedger(null);
      setFeedbackMsg(`Payment of ₹${res.payment.amount} recorded for ${res.ledger.studentName} (${res.payment.receiptNumber}).`);
      setTimeout(() => setFeedbackMsg(null), 5000);

      // Open printable receipt immediately
      if (res.payment) {
        onOpenReceipt(res.payment);
      }
    } catch (e) {
      console.error('Failed to collect fee:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePrintLedgerReceipt = (ledger: FeeLedgerEntry) => {
    // Find matching payment in api.getFeePayments() or construct from ledger
    const existingPayment = api.getFeePayments().find(
      (p) =>
        (ledger.receiptNumber && p.receiptNumber === ledger.receiptNumber) ||
        (p.studentId === ledger.studentId &&
          (p.feeType === ledger.feeType ||
            (ledger.feeMonth && p.feeType?.includes(ledger.feeMonth))))
    );

    const paymentToPrint: FeePayment = existingPayment || {
      id: `fp-${Date.now()}`,
      receiptNumber: ledger.receiptNumber || `REC-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      studentId: ledger.studentId,
      studentName: ledger.studentName,
      admissionNumber: ledger.admissionNumber,
      className: ledger.className,
      section: ledger.section,
      amount: ledger.paidAmount || ledger.total || ledger.amount,
      feeType: ledger.feeType || `Monthly School Fee (${ledger.monthYear || ledger.feeMonth})`,
      academicSession: ledger.academicSession,
      paymentMethod: (ledger.paymentMethod as any) || 'CASH',
      transactionReference: ledger.transactionReference || 'COUNTER-CASH',
      feeMonth: ledger.feeMonth || ledger.monthYear,
      billingPeriod: ledger.billingPeriod || ledger.feeMonth,
      paymentDate: ledger.paymentDate || new Date().toISOString().substring(0, 10),
      collectedBy: ledger.collectedBy || 'Accounts Department',
      discount: ledger.discount || 0,
      remarks: ledger.remarks || `Settlement for ${ledger.feeMonth || ledger.monthYear}`,
    };

    onOpenReceipt(paymentToPrint);
  };

  // Distinct months available
  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    ledgers.forEach((l) => {
      const m = l.monthYear || l.feeMonth;
      if (m) months.add(m);
    });
    return Array.from(months);
  }, [ledgers]);

  // Filtered ledgers
  const filteredLedgers = useMemo(() => {
    const seen = new Set<string>();
    return ledgers.filter((l) => {
      if (!l || !l.id) return false;
      if (seen.has(l.id)) return false;
      seen.add(l.id);

      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (classFilter !== 'ALL' && l.className !== classFilter) return false;
      if (monthFilter !== 'ALL' && (l.monthYear || l.feeMonth) !== monthFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = (l.studentName || '').toLowerCase().includes(q);
        const matchesAdm = (l.admissionNumber || '').toLowerCase().includes(q);
        const matchesInv = (l.invoiceNumber || l.receiptNumber || l.id || '').toLowerCase().includes(q);
        if (!matchesName && !matchesAdm && !matchesInv) return false;
      }
      return true;
    });
  }, [ledgers, statusFilter, classFilter, monthFilter, searchQuery]);

  // Metric sums
  const totalInvoiced = filteredLedgers.reduce((s, l) => s + (l.totalAmount ?? l.total ?? l.amount ?? 0), 0);
  const totalPaid = filteredLedgers.reduce((s, l) => s + (l.paidAmount || 0), 0);
  const totalPending = filteredLedgers.reduce(
    (s, l) => s + (l.pendingAmount ?? Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount || 0))),
    0
  );

  return (
    <div className="space-y-5">
      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
            Total Invoiced
          </span>
          <div className="text-xl font-black text-slate-900 mt-1">
            ₹{totalInvoiced.toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-slate-400 font-medium block mt-0.5">
            Across {filteredLedgers.length} bills
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-emerald-200 bg-emerald-50/20 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
            Collected Amount
          </span>
          <div className="text-xl font-black text-emerald-700 mt-1">
            ₹{totalPaid.toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-emerald-600 font-medium block mt-0.5">
            Deposited to school account
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/20 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 block">
            Outstanding Pending
          </span>
          <div className="text-xl font-black text-amber-700 mt-1">
            ₹{totalPending.toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-amber-600 font-medium block mt-0.5">
            Awaiting student payment
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-blue-200 bg-blue-50/20 shadow-2xs flex flex-col justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 block">
              Monthly Automation
            </span>
            <span className="text-xs text-slate-600 block mt-1">
              Generate dynamic bills for any academic month in 1 click.
            </span>
          </div>
          <button
            id="btn-open-generate-monthly-fees"
            onClick={() => setIsGenerateModalOpen(true)}
            className="mt-3 w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-1.5"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Generate Monthly Bills</span>
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by student name, admission no., or invoice..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
            />
          </div>

          {/* Month Filter */}
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="text-xs py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-semibold focus:outline-none"
          >
            <option value="ALL">All Billing Periods</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {/* Class Filter */}
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="text-xs py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-semibold focus:outline-none"
          >
            <option value="ALL">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="text-xs py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-semibold focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending (Unpaid)</option>
            <option value="PARTIAL">Partially Paid</option>
            <option value="PAID">Fully Paid</option>
          </select>
        </div>

        <button
          onClick={loadLedgers}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Invoices Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="p-3">Invoice No</th>
                <th className="p-3">Student Name</th>
                <th className="p-3">Class</th>
                <th className="p-3">Month / Type</th>
                <th className="p-3">Fee Breakdown</th>
                <th className="p-3 text-right">Total (₹)</th>
                <th className="p-3 text-right">Paid (₹)</th>
                <th className="p-3 text-right">Pending (₹)</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLedgers.length > 0 ? (
                filteredLedgers.map((item, idx) => (
                  <tr key={`${item.id}-${idx}`} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 font-mono font-bold text-blue-900">{item.invoiceNumber || item.receiptNumber || item.id}</td>
                    <td className="p-3">
                      {onSelectStudent ? (
                        <button
                          type="button"
                          onClick={() => onSelectStudent(item.studentId)}
                          className="font-bold text-slate-900 hover:text-emerald-700 hover:underline text-left block"
                        >
                          {item.studentName}
                        </button>
                      ) : (
                        <strong className="font-bold text-slate-900 block">{item.studentName}</strong>
                      )}
                      <span className="text-[10px] text-slate-500 font-mono">Adm: {item.admissionNumber}</span>
                    </td>
                    <td className="p-3 text-slate-700">
                      {item.className} - {item.section}
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-800">
                        {item.billingPeriod === 'ADMISSION' ? 'Admission Charges' : item.monthYear || item.feeMonth || item.feeType || 'Fee'}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        {item.schoolFee !== undefined ? (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            Tuition: ₹{item.schoolFee}
                          </span>
                        ) : item.breakdown && item.breakdown.length > 0 ? (
                          item.breakdown.slice(0, 2).map((b, idx) => (
                            <span key={idx} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                              {b.head}: ₹{b.amount}
                            </span>
                          ))
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            Fee: ₹{item.total ?? item.amount ?? 0}
                          </span>
                        )}
                        {Number(item.transportFee) > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                            Bus: ₹{item.transportFee}
                          </span>
                        )}
                        {(Number(item.hostelFee) > 0 || Number(item.messFee) > 0) && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                            Hostel: ₹{(Number(item.hostelFee) || 0) + (Number(item.messFee) || 0)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-right font-bold text-slate-900">
                      ₹{(item.totalAmount ?? item.total ?? item.amount ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 text-right font-bold text-emerald-700">
                      ₹{(item.paidAmount ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 text-right font-bold text-amber-700">
                      ₹{(item.pendingAmount ?? Math.max(0, (item.total ?? item.amount ?? 0) - (item.paidAmount ?? 0))).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          item.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : item.status === 'PARTIAL'
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : 'bg-red-100 text-red-800 border border-red-300'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {item.status !== 'PAID' && (
                          <button
                            id={`btn-collect-ledger-${item.id}`}
                            onClick={() => handleOpenCollectModal(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold shadow-xs transition-colors"
                          >
                            <CreditCard className="w-3 h-3" />
                            <span>Collect</span>
                          </button>
                        )}
                        {((item.paidAmount ?? 0) > 0 || item.status === 'PAID') && (
                          <button
                            id={`btn-print-ledger-${item.id}`}
                            onClick={() => handlePrintLedgerReceipt(item)}
                            title="Print Two-Copy A4 Receipt"
                            className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 rounded text-[11px] font-semibold transition-colors shadow-2xs"
                          >
                            <Printer className="w-3 h-3 text-slate-600" />
                            <span>Receipt</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    No fee invoices match the active filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* GENERATE MONTHLY BILLS MODAL */}
      {isGenerateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200 overflow-hidden animate-fadeIn">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-400" />
                <h3 className="font-bold text-sm">Generate Monthly Fee Invoices</h3>
              </div>
              <button
                onClick={() => setIsGenerateModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleGenerateMonthlyBills} className="p-5 space-y-4 text-xs">
              <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-blue-900">
                Monthly bills automatically pull each student's class tuition fee, their transport distance slab, and hostel/mess charges dynamically. Students already billed for this month will be skipped.
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Billing Month & Year</label>
                <select
                  value={generateMonth}
                  onChange={(e) => setGenerateMonth(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold bg-white"
                >
                  <option value="October 2026">October 2026</option>
                  <option value="November 2026">November 2026</option>
                  <option value="December 2026">December 2026</option>
                  <option value="January 2027">January 2027</option>
                  <option value="February 2027">February 2027</option>
                  <option value="March 2027">March 2027</option>
                  <option value="April 2026">April 2026</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Target Class</label>
                <select
                  value={generateClassId}
                  onChange={(e) => setGenerateClassId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold bg-white"
                >
                  <option value="ALL">All Classes (Full Campus)</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Payment Due Date</label>
                <input
                  type="date"
                  value={generateDueDate}
                  onChange={(e) => setGenerateDueDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsGenerateModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shadow-xs flex items-center gap-1.5"
                >
                  <span>Generate Invoices</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COLLECT PAYMENT MODAL */}
      {collectModalLedger && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200 overflow-hidden animate-fadeIn">
            <div className="p-4 bg-emerald-800 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">Collect Student Fee</h3>
                <span className="text-[11px] text-emerald-200 font-mono block">
                  {collectModalLedger.invoiceNumber}
                </span>
              </div>
              <button
                onClick={() => setCollectModalLedger(null)}
                className="text-emerald-200 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCollectPaymentSubmit} className="p-5 space-y-4 text-xs">
              {/* Student Summary Info */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 text-sm">
                    {collectModalLedger.studentName}
                  </span>
                  <span className="font-mono text-blue-900 font-bold">
                    {collectModalLedger.admissionNumber}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Class: {collectModalLedger.className} - {collectModalLedger.section}</span>
                  <span>Period: {collectModalLedger.monthYear || collectModalLedger.feeMonth || collectModalLedger.feeType || 'Fee'}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-slate-700">Pending Due:</span>
                  <strong className="text-amber-700 text-base font-black">
                    ₹{(collectModalLedger.pendingAmount ?? Math.max(0, (collectModalLedger.total ?? collectModalLedger.amount ?? 0) - (collectModalLedger.paidAmount ?? 0))).toLocaleString('en-IN')}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Collection Amount (₹) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  max={(collectModalLedger.pendingAmount ?? Math.max(0, (collectModalLedger.total ?? collectModalLedger.amount ?? 0) - (collectModalLedger.paidAmount ?? 0))) + collectFine - collectDiscount}
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={collectMode}
                    onChange={(e) => setCollectMode(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold bg-white"
                  >
                    <option value="CASH">Cash Counter</option>
                    <option value="ONLINE_UPI">Online UPI / QR</option>
                    <option value="BANK_TRANSFER">Bank NEFT/RTGS</option>
                    <option value="CHEQUE">Bank Cheque</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Receipt / Ref No.</label>
                  <input
                    type="text"
                    value={collectRef}
                    onChange={(e) => setCollectRef(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                    placeholder="e.g. UPI-123847"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Concession / Discount (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={collectDiscount}
                    onChange={(e) => setCollectDiscount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Late Fine / Penalty (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={collectFine}
                    onChange={(e) => setCollectFine(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Remarks / Note</label>
                <input
                  type="text"
                  value={collectRemarks}
                  onChange={(e) => setCollectRemarks(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  placeholder="Optional remarks"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCollectModalLedger(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading || collectAmount <= 0}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold shadow-xs flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Receive ₹{collectAmount} & Print</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
