import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Search,
  PlusCircle,
  CreditCard,
  Printer,
  FileText,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Clock,
  User,
  Phone,
  Home,
  Bus,
  Download,
  Eye,
  DollarSign,
  ChevronRight,
  ShieldCheck,
  RefreshCw,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { Student, FeeLedgerEntry, FeePayment, SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { getApiUrl, getFileContentUrl } from '../../services/apiConfig';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { formatDateDisplay } from '../../utils/feeDateHelper';
import { InvoiceDetailModal } from '../modals/InvoiceDetailModal';
import { AddBillModal } from '../modals/AddBillModal';
import { CollectPaymentModal } from '../modals/CollectPaymentModal';
import { GenerateInvoiceModal } from '../modals/GenerateInvoiceModal';
import { PrintableReceiptModal } from '../modals/PrintableReceiptModal';

interface StudentFeeProfileProps {
  studentId: string;
  onBack: () => void;
  onSelectStudent?: (studentId: string) => void;
  settings: SchoolSettings;
}

export const StudentFeeProfile: React.FC<StudentFeeProfileProps> = ({
  studentId,
  onBack,
  onSelectStudent,
  settings,
}) => {
  const students = api.getStudents();
  const initialStudent = students.find((s) => s.id === studentId);
  const [student, setStudent] = useState<Student | undefined>(initialStudent);

  useEffect(() => {
    const cached = api.getStudents().find((s) => s.id === studentId);
    if (cached) setStudent(cached);
    fetch(getApiUrl(`/api/students/${encodeURIComponent(studentId)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.id) {
          setStudent(data);
        }
      })
      .catch(() => {});
  }, [studentId]);

  const [ledgers, setLedgers] = useState<FeeLedgerEntry[]>(() =>
    api.getFeeLedgersSync(studentId)
  );
  const [payments, setPayments] = useState<FeePayment[]>(() =>
    api.getFeePayments().filter((p) => p.studentId === studentId)
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [notification, setNotification] = useState<string | null>(null);

  // Modals
  const [isCollectModalOpen, setIsCollectModalOpen] = useState<boolean>(false);
  const [selectedLedgerForPayment, setSelectedLedgerForPayment] = useState<FeeLedgerEntry | null>(
    null
  );
  const [isAddBillModalOpen, setIsAddBillModalOpen] = useState<boolean>(false);
  const [isGenerateInvoiceModalOpen, setIsGenerateInvoiceModalOpen] = useState<boolean>(false);
  const [selectedLedgerForInvoiceModal, setSelectedLedgerForInvoiceModal] =
    useState<FeeLedgerEntry | null>(null);
  const [receiptToPrint, setReceiptToPrint] = useState<FeePayment | null>(null);
  const [receiptLedger, setReceiptLedger] = useState<FeeLedgerEntry | null>(null);
  const [photoError, setPhotoError] = useState(false);

  const photoKey = student?.photoFileKey || student?.photo;
  useEffect(() => {
    setPhotoError(false);
  }, [studentId, photoKey]);

  const studentPhotoUrl = !photoError && photoKey
    ? (getFileContentUrl(photoKey) || fileUploadService.getFileUrl(photoKey))
    : '';

  // Filter for Invoices table
  const [invoiceFilter, setInvoiceFilter] = useState<'ALL' | 'PENDING' | 'PAID' | 'OVERDUE'>('ALL');

  // Quick switcher search input
  const [switcherQuery, setSwitcherQuery] = useState<string>('');
  const [isSwitcherOpen, setIsSwitcherOpen] = useState<boolean>(false);

  const studentTransportFee = useMemo(() => {
    if (!student?.transportRequired) return 0;
    if (student.transportMonthlyFee) return Number(student.transportMonthlyFee);
    const slabs = api.getTransportSlabsSync();
    const slab = slabs.find((s) => s.id === student.transportSlabId || s.id === student.transportRouteId);
    return slab ? Number(slab.monthlyFee || slab.monthlyAmount || 0) : 0;
  }, [student]);

  const studentHostelFee = useMemo(() => {
    if (!student?.hostelRequired) return 0;
    const cfg = api.getEffectiveFeeConfig(student.classId, student.section, student.academicSession, student.category);
    const hostelAmt = Number(student.hostelMonthlyFee ?? cfg?.hostelFee ?? 0);
    const messAmt = Number(student.messMonthlyFee ?? cfg?.messFee ?? 0);
    return hostelAmt + messAmt;
  }, [student]);

  const refreshData = async () => {
    try {
      setIsLoading(true);
      await api.getFeeLedgers();
      const updated = api.getFeeLedgersSync(studentId);
      setLedgers(updated);
      setPayments(api.getFeePayments().filter((p) => p.studentId === studentId));
    } catch (e) {
      console.warn('Error refreshing student fee profile:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, [studentId]);

  // Real-time listener for live sync
  useRealtimeListener(['FEE_LEDGER', 'FEE_PAYMENT', 'STUDENT'], () => {
    refreshData();
  });

  // Calculate Financial Summaries dynamically from real MongoDB data
  const financialSummary = useMemo(() => {
    let totalFee = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let overdue = 0;
    let currentMonthDue = 0;

    const todayStr = new Date().toISOString().substring(0, 10);
    const currentMonthLabel = new Date().toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });

    ledgers.forEach((l) => {
      const billTotal = Number(l.total ?? l.amount ?? 0);
      const billPaid = Number(l.paidAmount ?? 0);
      const billPending = Number(
        l.pendingAmount ?? Math.max(0, billTotal - billPaid)
      );

      totalFee += billTotal;
      totalPaid += billPaid;
      totalPending += billPending;

      if (billPending > 0 && l.dueDate && l.dueDate < todayStr) {
        overdue += billPending;
      }

      if (
        billPending > 0 &&
        (l.feeMonth === currentMonthLabel ||
          l.monthYear === currentMonthLabel ||
          (l.feeType && l.feeType.includes(currentMonthLabel)))
      ) {
        currentMonthDue += billPending;
      }
    });

    return {
      totalFee,
      totalPaid,
      totalPending,
      overdue,
      currentMonthDue,
    };
  }, [ledgers]);

  // Filtered Ledgers
  const filteredLedgers = useMemo(() => {
    const todayStr = new Date().toISOString().substring(0, 10);
    const seen = new Set<string>();
    return ledgers.filter((l) => {
      if (!l || !l.id) return false;
      if (seen.has(l.id)) return false;
      seen.add(l.id);
      const pending = Number(
        l.pendingAmount ?? Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0))
      );
      const isOverdue = pending > 0 && l.dueDate && l.dueDate < todayStr;

      if (invoiceFilter === 'PAID') return pending <= 0;
      if (invoiceFilter === 'PENDING') return pending > 0;
      if (invoiceFilter === 'OVERDUE') return isOverdue;
      return true;
    });
  }, [ledgers, invoiceFilter]);

  // Matching students for quick switcher
  const matchingSwitcherStudents = useMemo(() => {
    if (!switcherQuery.trim()) return [];
    const q = switcherQuery.toLowerCase();
    return students
      .filter(
        (s) =>
          s.id !== studentId &&
          (s.name.toLowerCase().includes(q) ||
            s.admissionNumber.toLowerCase().includes(q) ||
            (s.registrationNumber && s.registrationNumber.toLowerCase().includes(q)))
      )
      .slice(0, 5);
  }, [students, switcherQuery, studentId]);

  if (!student) {
    return (
      <div className="p-8 text-center bg-white rounded-2xl border border-slate-200">
        <AlertCircle className="w-12 h-12 text-slate-400 mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-800">Student Record Not Found</h3>
        <p className="text-xs text-slate-500 mt-1">
          The requested student ID could not be loaded from the database.
        </p>
        <button
          onClick={onBack}
          className="mt-4 px-4 py-2 bg-emerald-700 text-white rounded-lg text-xs font-semibold"
        >
          Return to Fee Ledger
        </button>
      </div>
    );
  }

  // Quick Pay Full Due handler
  const handlePayFullDue = async () => {
    if (financialSummary.totalPending <= 0) return;
    const confirmPay = window.confirm(
      `Confirm settlement of full outstanding balance of ₹${financialSummary.totalPending.toLocaleString(
        'en-IN'
      )} for ${student.name}?`
    );
    if (!confirmPay) return;

    try {
      setIsLoading(true);
      const res = await api.payFullStudentDues(student.id, {
        paymentMethod: 'CASH',
        collectedBy: 'Vikram Sethi (Accounts)',
        remarks: 'Full settlement of all outstanding invoices',
      });

      if (res.success) {
        setNotification(
          `Successfully settled ${res.settledCount} outstanding bills for ${student.name}.`
        );
        setTimeout(() => setNotification(null), 5000);
        await refreshData();
        if (res.receipts && res.receipts.length > 0) {
          setReceiptToPrint(res.receipts[0]);
        }
      }
    } catch (e: any) {
      alert(e.message || 'Failed to settle full dues.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toast Notification */}
      {notification && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{notification}</span>
          </div>
          <button
            onClick={() => setNotification(null)}
            className="text-emerald-700 hover:text-emerald-900 text-xs"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Navigation & Quick Student Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            id="btn-back-to-search"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Search</span>
          </button>
          <div className="h-4 w-px bg-slate-200 hidden sm:block"></div>
          <span className="text-xs text-slate-500 hidden sm:inline">Student Fee Account</span>
        </div>

        {/* Quick Switcher */}
        <div className="relative w-full sm:w-72">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={switcherQuery}
              onChange={(e) => {
                setSwitcherQuery(e.target.value);
                setIsSwitcherOpen(true);
              }}
              onFocus={() => setIsSwitcherOpen(true)}
              placeholder="Quick switch student..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
            />
          </div>

          {isSwitcherOpen && matchingSwitcherStudents.length > 0 && (
            <div className="absolute right-0 mt-1 w-full sm:w-80 bg-white border border-slate-200 rounded-xl shadow-xl z-30 divide-y divide-slate-100 overflow-hidden">
              {matchingSwitcherStudents.map((ms) => (
                <button
                  key={ms.id}
                  onClick={() => {
                    if (onSelectStudent) onSelectStudent(ms.id);
                    setSwitcherQuery('');
                    setIsSwitcherOpen(false);
                  }}
                  className="w-full p-2.5 text-left hover:bg-slate-50 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">{ms.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {ms.admissionNumber} • {ms.className}-{ms.section}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Student Fee Profile Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          {/* Student Identity Block */}
          <div className="flex items-start gap-4">
            {studentPhotoUrl ? (
              <img
                src={studentPhotoUrl}
                alt={student.name}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-emerald-100 shadow-xs shrink-0"
                referrerPolicy="no-referrer"
                onError={() => setPhotoError(true)}
              />
            ) : (
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-emerald-700 text-white flex items-center justify-center font-bold text-2xl shrink-0 shadow-xs">
                {student.name.substring(0, 2).toUpperCase()}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  {student.name}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold font-mono bg-emerald-100 text-emerald-800">
                  {student.admissionNumber}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase ${
                    student.status === 'ACTIVE'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {student.status || 'ACTIVE'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate-600">
                <p>
                  <span className="font-semibold text-slate-700">Class / Section:</span>{' '}
                  <span className="font-bold text-slate-900">
                    {student.className} {student.section ? `(${student.section})` : ''}
                  </span>
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Father / Guardian:</span>{' '}
                  <span className="text-slate-800">
                    {student.fatherName || student.parentName || student.guardianName || 'N/A'}
                  </span>
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Mobile:</span>{' '}
                  <span className="font-mono text-slate-800">
                    {student.mobile || student.parentPhone || 'N/A'}
                  </span>
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Session:</span>{' '}
                  <span className="text-slate-800 font-medium">
                    {student.academicSession || settings.currentAcademicSession || '2026-2027'}
                  </span>
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Enrollment Date:</span>{' '}
                  <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    {formatDateDisplay(student.enrollmentDate || student.admissionDate)}
                  </span>
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Fee Start Date:</span>{' '}
                  <span className="font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    {formatDateDisplay(student.feeStartDate || student.enrollmentDate || student.admissionDate)}
                  </span>
                </p>
              </div>

              {/* Transport & Hostel Facility Badges */}
              <div className="pt-2 flex flex-wrap items-center gap-2">
                {student.transportRequired ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                    <Bus className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>
                      Transport: <strong>{student.transportStopName || 'Active Route'}</strong>
                      {student.transportDistanceKm ? ` (${student.transportDistanceKm} km)` : ''} •{' '}
                      ₹{studentTransportFee.toLocaleString('en-IN')}/mo
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs">
                    <Bus className="w-3.5 h-3.5 text-slate-400" />
                    <span>Transport: Day Scholar (No Bus)</span>
                  </div>
                )}

                {student.hostelRequired ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-xs font-medium">
                    <Home className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>
                      Hostel: <strong>{student.hostelName || 'Campus Boarding'}</strong>
                      {student.hostelRoomId ? ` • Rm ${student.hostelRoomId}` : ''}
                      {student.hostelBedNumber ? ` (Bed ${student.hostelBedNumber})` : ''} • ₹
                      {studentHostelFee.toLocaleString('en-IN')}
                      /mo
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs">
                    <Home className="w-3.5 h-3.5 text-slate-400" />
                    <span>Hostel: Day Scholar</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap sm:flex-nowrap lg:flex-col gap-2 shrink-0">
            <button
              id="btn-profile-collect-payment"
              onClick={() => {
                setSelectedLedgerForPayment(null);
                setIsCollectModalOpen(true);
              }}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <CreditCard className="w-4 h-4" />
              <span>Collect Payment</span>
            </button>

            <button
              id="btn-profile-add-bill"
              onClick={() => setIsAddBillModalOpen(true)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Add New Bill</span>
            </button>

            <button
              id="btn-profile-generate-invoice"
              onClick={() => setIsGenerateInvoiceModalOpen(true)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <FileText className="w-4 h-4" />
              <span>Generate Invoice</span>
            </button>
          </div>
        </div>
      </div>

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Total Fee */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Total Billed
          </span>
          <p className="text-lg sm:text-xl font-black text-slate-900 mt-1 font-mono">
            ₹{financialSummary.totalFee.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-slate-500 mt-1 block">
            {ledgers.length} bill{ledgers.length === 1 ? '' : 's'} issued
          </span>
        </div>

        {/* Total Paid */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Total Paid
          </span>
          <p className="text-lg sm:text-xl font-black text-emerald-700 mt-1 font-mono">
            ₹{financialSummary.totalPaid.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-emerald-600 mt-1 block">
            {payments.length} receipt{payments.length === 1 ? '' : 's'} logged
          </span>
        </div>

        {/* Total Pending */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Total Pending
          </span>
          <p
            className={`text-lg sm:text-xl font-black mt-1 font-mono ${
              financialSummary.totalPending > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            ₹{financialSummary.totalPending.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-slate-500 mt-1 block">
            {financialSummary.totalPending > 0 ? 'Net balance due' : 'Fully Cleared'}
          </span>
        </div>

        {/* Overdue */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Overdue
          </span>
          <p
            className={`text-lg sm:text-xl font-black mt-1 font-mono ${
              financialSummary.overdue > 0 ? 'text-rose-700' : 'text-slate-800'
            }`}
          >
            ₹{financialSummary.overdue.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-rose-600 mt-1 block">
            {financialSummary.overdue > 0 ? 'Past due date' : 'No overdue bills'}
          </span>
        </div>

        {/* Current Month Due */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs col-span-2 sm:col-span-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Current Month Due
          </span>
          <p className="text-lg sm:text-xl font-black text-amber-700 mt-1 font-mono">
            ₹{financialSummary.currentMonthDue.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-slate-500 mt-1 block">
            {new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
          </span>
        </div>
      </div>

      {/* Quick Settlement / Due Action Banner (if pending balance exists) */}
      {financialSummary.totalPending > 0 && (
        <div className="bg-gradient-to-r from-rose-50 via-amber-50 to-orange-50 p-4 sm:p-5 rounded-2xl border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-rose-100 text-rose-700 rounded-xl shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Outstanding Balance: ₹{financialSummary.totalPending.toLocaleString('en-IN')}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {financialSummary.overdue > 0
                  ? `Includes ₹${financialSummary.overdue.toLocaleString(
                      'en-IN'
                    )} in overdue charges. Default late fee applies if past due date.`
                  : 'Student has outstanding invoices pending settlement.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePayFullDue}
              disabled={isLoading}
              className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:bg-rose-400 text-white text-xs font-bold shadow-xs transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Pay Full Due (₹{financialSummary.totalPending.toLocaleString('en-IN')})</span>
            </button>
            <button
              onClick={() => {
                setSelectedLedgerForPayment(null);
                setIsCollectModalOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold shadow-2xs transition-colors whitespace-nowrap"
            >
              Collect Partial
            </button>
          </div>
        </div>
      )}

      {/* 3. Monthly Fee Ledger & Invoices Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Student Fee Ledger & Invoices</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Month-wise bills, fee breakdowns, payment records, and official invoices.
            </p>
          </div>

          {/* Filter Chips */}
          <div className="flex items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold">
            {(['ALL', 'PENDING', 'OVERDUE', 'PAID'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setInvoiceFilter(f)}
                className={`px-3 py-1 rounded-md transition-colors ${
                  invoiceFilter === f
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f === 'ALL'
                  ? `All (${ledgers.length})`
                  : f === 'PENDING'
                  ? `Pending (${ledgers.filter((l) => (l.pendingAmount || 0) > 0).length})`
                  : f === 'OVERDUE'
                  ? `Overdue (${
                      ledgers.filter(
                        (l) =>
                          (l.pendingAmount || 0) > 0 &&
                          l.dueDate &&
                          l.dueDate < new Date().toISOString().substring(0, 10)
                      ).length
                    })`
                  : `Paid (${ledgers.filter((l) => (l.pendingAmount || 0) <= 0).length})`}
              </button>
            ))}
          </div>
        </div>

        {/* Invoices Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Billing Period</th>
                <th className="p-3.5">Invoice No</th>
                <th className="p-3.5">Fee Head</th>
                <th className="p-3.5">Due Date</th>
                <th className="p-3.5 text-right">Total (₹)</th>
                <th className="p-3.5 text-right">Paid (₹)</th>
                <th className="p-3.5 text-right">Balance (₹)</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLedgers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    No fee invoices matching the current filter.
                  </td>
                </tr>
              ) : (
                filteredLedgers.map((ledger, idx) => {
                  const total = Number(ledger.total ?? ledger.amount ?? 0);
                  const paid = Number(ledger.paidAmount ?? 0);
                  const balance = Number(
                    ledger.pendingAmount ?? Math.max(0, total - paid)
                  );
                  const isPastDue =
                    balance > 0 &&
                    ledger.dueDate &&
                    ledger.dueDate < new Date().toISOString().substring(0, 10);

                  const statusDisplay =
                    balance <= 0 ? 'PAID' : isPastDue ? 'OVERDUE' : paid > 0 ? 'PARTIAL' : 'UNPAID';

                  return (
                    <tr
                      key={`${ledger.id}-${idx}`}
                      className="hover:bg-slate-50/70 transition-colors group cursor-pointer"
                      onClick={() => setSelectedLedgerForInvoiceModal(ledger)}
                    >
                      <td className="p-3.5 font-bold text-slate-900">
                        {ledger.feeMonth || ledger.monthYear || 'Annual / Term'}
                      </td>
                      <td className="p-3.5 font-mono font-bold text-slate-700">
                        {ledger.invoiceNumber || `INV-${ledger.id.substring(0, 6)}`}
                      </td>
                      <td className="p-3.5 text-slate-700 font-medium">
                        <div>
                          <span>{ledger.feeType}</span>
                          {ledger.breakdown && ledger.breakdown.length > 1 && (
                            <span className="text-[10px] text-slate-400 block">
                              {ledger.breakdown.length} components (Tuition, Transport, etc.)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3.5 text-slate-600">
                        <span className={isPastDue ? 'font-bold text-rose-700' : ''}>
                          {ledger.dueDate || 'N/A'}
                        </span>
                      </td>
                      <td className="p-3.5 text-right font-mono font-bold text-slate-900">
                        ₹{total.toLocaleString('en-IN')}
                      </td>
                      <td className="p-3.5 text-right font-mono font-semibold text-emerald-700">
                        ₹{paid.toLocaleString('en-IN')}
                      </td>
                      <td className="p-3.5 text-right font-mono font-bold">
                        <span className={balance > 0 ? 'text-rose-700' : 'text-slate-400'}>
                          ₹{balance.toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="p-3.5 text-center">
                        {statusDisplay === 'PAID' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" /> PAID
                          </span>
                        )}
                        {statusDisplay === 'OVERDUE' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                            <AlertTriangle className="w-3 h-3" /> OVERDUE
                          </span>
                        )}
                        {statusDisplay === 'PARTIAL' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            <Clock className="w-3 h-3" /> PARTIAL
                          </span>
                        )}
                        {statusDisplay === 'UNPAID' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                            <Clock className="w-3 h-3" /> UNPAID
                          </span>
                        )}
                      </td>
                      <td
                        className="p-3.5 text-right"
                        onClick={(e) => e.stopPropagation() /* Prevent row click */}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          {balance > 0 && (
                            <button
                              onClick={() => {
                                setSelectedLedgerForPayment(ledger);
                                setIsCollectModalOpen(true);
                              }}
                              className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] shadow-2xs transition-colors"
                            >
                              Collect / Pay
                            </button>
                          )}
                          <button
                            onClick={() => setSelectedLedgerForInvoiceModal(ledger)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                            title="View Invoice & Breakdown"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {paid > 0 && ledger.receiptNumber && (
                            <button
                              onClick={() => {
                                const matchingPayment = payments.find(
                                  (p) => p.receiptNumber === ledger.receiptNumber
                                ) || {
                                  id: `fp-${Date.now()}`,
                                  receiptNumber: ledger.receiptNumber!,
                                  studentId: student.id,
                                  studentName: student.name,
                                  admissionNumber: student.admissionNumber,
                                  className: student.className,
                                  section: student.section,
                                  amount: paid,
                                  feeType: ledger.feeType,
                                  academicSession: student.academicSession || '2026-2027',
                                  paymentMethod: ledger.paymentMethod || 'CASH',
                                  paymentDate: ledger.paymentDate || '2026-09-20',
                                  collectedBy: ledger.collectedBy || 'Accounts Officer',
                                };
                                setReceiptToPrint(matchingPayment);
                              }}
                              className="p-1.5 text-blue-700 hover:text-blue-900 hover:bg-blue-50 rounded-md transition-colors"
                              title="Print Receipt"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}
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

      {/* 4. Complete Payment History Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Payment & Receipt History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified receipts issued for this student. Click Print to generate an A4 dual-slip receipt.
            </p>
          </div>
          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
            {payments.length} Transaction{payments.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Receipt No</th>
                <th className="p-3.5">Payment Date</th>
                <th className="p-3.5">Fee Head / Purpose</th>
                <th className="p-3.5">Mode</th>
                <th className="p-3.5">Transaction Ref</th>
                <th className="p-3.5 text-right">Amount (₹)</th>
                <th className="p-3.5">Collected By</th>
                <th className="p-3.5 text-center">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    No payment transactions recorded yet for this student.
                  </td>
                </tr>
              ) : (
                payments.map((p, idx) => (
                  <tr key={`${p.id}-${idx}`} className="hover:bg-slate-50/70 transition-colors">
                    <td className="p-3.5 font-mono font-bold text-emerald-900">
                      {p.receiptNumber}
                    </td>
                    <td className="p-3.5 text-slate-700">{p.paymentDate}</td>
                    <td className="p-3.5 text-slate-800 font-medium">{p.feeType}</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                        {p.paymentMethod}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono text-slate-500">
                      {p.transactionReference || 'Counter Cash'}
                    </td>
                    <td className="p-3.5 text-right font-mono font-black text-emerald-700 text-sm">
                      ₹{Number(p.amount).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3.5 text-slate-600">{p.collectedBy || 'Accounts Department'}</td>
                    <td className="p-3.5 text-center">
                      <button
                        onClick={() => setReceiptToPrint(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-[11px] transition-colors"
                        title="Print A4 Receipt"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      {/* 1. Collect Payment Modal */}
      <CollectPaymentModal
        isOpen={isCollectModalOpen}
        onClose={() => {
          setIsCollectModalOpen(false);
          setSelectedLedgerForPayment(null);
        }}
        student={student}
        ledgers={ledgers}
        initialSelectedLedger={selectedLedgerForPayment}
        onPaymentSuccess={(payment, updatedLedger) => {
          setReceiptToPrint(payment);
          setReceiptLedger(updatedLedger);
          refreshData();
          setNotification(
            `Payment of ₹${Number(payment.amount).toLocaleString(
              'en-IN'
            )} received successfully! Receipt #${payment.receiptNumber} generated.`
          );
        }}
      />

      {/* 2. Add New Bill Modal */}
      <AddBillModal
        isOpen={isAddBillModalOpen}
        onClose={() => setIsAddBillModalOpen(false)}
        student={student}
        onBillAdded={(newLedger) => {
          refreshData();
          setNotification(
            `New bill "${newLedger.feeType}" (₹${newLedger.total.toLocaleString(
              'en-IN'
            )}) posted to ${student.name}'s ledger.`
          );
        }}
      />

      {/* 3. Generate Monthly Invoice Modal */}
      <GenerateInvoiceModal
        isOpen={isGenerateInvoiceModalOpen}
        onClose={() => setIsGenerateInvoiceModalOpen(false)}
        student={student}
        existingLedgers={ledgers}
        onInvoiceGenerated={(newLedger) => {
          refreshData();
          setSelectedLedgerForInvoiceModal(newLedger);
          setNotification(
            `Invoice for ${newLedger.feeMonth || newLedger.feeType} (₹${newLedger.total.toLocaleString(
              'en-IN'
            )}) generated successfully.`
          );
        }}
      />

      {/* 4. Invoice Detail Modal */}
      <InvoiceDetailModal
        isOpen={!!selectedLedgerForInvoiceModal}
        onClose={() => setSelectedLedgerForInvoiceModal(null)}
        ledger={selectedLedgerForInvoiceModal}
        student={student}
        settings={settings}
        payments={payments}
        onCollectPayment={(l) => {
          setSelectedLedgerForPayment(l);
          setIsCollectModalOpen(true);
        }}
      />

      {/* 5. A4 Printable Dual-Slip Receipt Modal */}
      <PrintableReceiptModal
        isOpen={!!receiptToPrint}
        onClose={() => {
          setReceiptToPrint(null);
          setReceiptLedger(null);
        }}
        payment={receiptToPrint}
        student={student}
        ledger={receiptLedger}
        settings={settings}
      />
    </div>
  );
};
