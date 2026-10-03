import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  ChevronLeft,
  ShieldCheck,
  RefreshCw,
  Sparkles,
  AlertCircle,
  Receipt,
  FileSpreadsheet,
} from 'lucide-react';
import { Student, FeeLedgerEntry, FeePayment, SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { formatDateDisplay } from '../../utils/feeDateHelper';
import { exportReceiptToPdf } from '../../utils/receiptPdfExporter';
import { InvoiceDetailModal } from '../modals/InvoiceDetailModal';
import { AddBillModal } from '../modals/AddBillModal';
import { CollectPaymentModal } from '../modals/CollectPaymentModal';
import { GenerateInvoiceModal } from '../modals/GenerateInvoiceModal';
import { PrintableReceiptModal } from '../modals/PrintableReceiptModal';

interface StudentFeeProfileProps {
  studentId: string;
  onBack?: () => void;
  onSelectStudent?: (studentId: string) => void;
  settings: SchoolSettings;
  userRole?: string;
  isParentPortal?: boolean;
}

export const StudentFeeProfile: React.FC<StudentFeeProfileProps> = ({
  studentId,
  onBack,
  onSelectStudent,
  settings,
  userRole,
  isParentPortal = false,
}) => {
  const currentUser = api.getCurrentUser();
  const isParent = isParentPortal || userRole === 'PARENT' || currentUser?.role === 'PARENT';
  // 1. Dynamic Student Profile from Backend / MongoDB
  const [student, setStudent] = useState<Student | null>(() => {
    return api.getStudents().find((s) => s.id === studentId) || null;
  });
  const [isLoadingStudent, setIsLoadingStudent] = useState<boolean>(!student);

  // Dynamic photo resolution from student/storage API
  const studentPhotoCandidate =
    student?.photo ||
    student?.photoFileKey ||
    (student as any)?.avatar ||
    (student as any)?.profilePhoto;
  const studentPhotoUrl = studentPhotoCandidate
    ? fileUploadService.getFileUrl(studentPhotoCandidate)
    : '';
  const [photoError, setPhotoError] = useState<boolean>(false);

  useEffect(() => {
    setPhotoError(false);
  }, [studentId, studentPhotoUrl]);

  // Load student data dynamically from existing student backend API
  useEffect(() => {
    let isMounted = true;
    const loadDynamicStudent = async () => {
      try {
        const fullStudent = await api.fetchStudentDirect(studentId);
        if (isMounted && fullStudent) {
          setStudent(fullStudent);
        }
      } catch (err) {
        console.warn('Could not load dynamic student:', err);
      } finally {
        if (isMounted) setIsLoadingStudent(false);
      }
    };
    loadDynamicStudent();
    return () => {
      isMounted = false;
    };
  }, [studentId]);

  // Overall ledgers & payments for financial summary calculations & modals
  const [allLedgers, setAllLedgers] = useState<FeeLedgerEntry[]>(() =>
    api.getFeeLedgersSync(studentId)
  );
  const [allPayments, setAllPayments] = useState<FeePayment[]>(() =>
    api.getFeePayments().filter((p) => p.studentId === studentId)
  );
  const [isLoadingSummary, setIsLoadingSummary] = useState<boolean>(false);
  const [notification, setNotification] = useState<string | null>(null);

  // Active Tab: Under Outstanding Balance, separated into 2 independent pages/tabs
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'PAYMENTS'>('LEDGER');

  // Tab 1: Student Fee Ledger & Invoices (Server-Side Paginated)
  const [ledgerRows, setLedgerRows] = useState<FeeLedgerEntry[]>([]);
  const [ledgerPagination, setLedgerPagination] = useState<{
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }>({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [invoiceFilter, setInvoiceFilter] = useState<'ALL' | 'PENDING' | 'OVERDUE' | 'PAID'>('ALL');
  const [ledgerSearch, setLedgerSearch] = useState<string>('');
  const [isLedgerLoading, setIsLedgerLoading] = useState<boolean>(false);

  // Tab 2: Payment & Receipt History (Server-Side Paginated)
  const [paymentRows, setPaymentRows] = useState<FeePayment[]>([]);
  const [paymentPagination, setPaymentPagination] = useState<{
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }>({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [paymentSearch, setPaymentSearch] = useState<string>('');
  const [isPaymentLoading, setIsPaymentLoading] = useState<boolean>(false);
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<string | null>(null);

  // Modals state
  const [isCollectModalOpen, setIsCollectModalOpen] = useState<boolean>(false);
  const [selectedLedgerForPayment, setSelectedLedgerForPayment] = useState<FeeLedgerEntry | null>(null);
  const [isAddBillModalOpen, setIsAddBillModalOpen] = useState<boolean>(false);
  const [isGenerateInvoiceModalOpen, setIsGenerateInvoiceModalOpen] = useState<boolean>(false);
  const [selectedLedgerForInvoiceModal, setSelectedLedgerForInvoiceModal] =
    useState<FeeLedgerEntry | null>(null);
  const [receiptToPrint, setReceiptToPrint] = useState<FeePayment | null>(null);

  // Quick switcher search input
  const [switcherQuery, setSwitcherQuery] = useState<string>('');
  const [isSwitcherOpen, setIsSwitcherOpen] = useState<boolean>(false);
  const students = api.getStudents();

  // Load Tab 1: Student Fee Ledger & Invoices
  const fetchLedgersPaginated = useCallback(
    async (page = ledgerPagination.page, filter = invoiceFilter, search = ledgerSearch) => {
      setIsLedgerLoading(true);
      try {
        const res = await api.getStudentFeeLedgersPaginated(studentId, {
          page,
          limit: ledgerPagination.limit,
          status: filter,
          search: search.trim() || undefined,
        });
        if (res && res.data) {
          setLedgerRows(res.data);
          setLedgerPagination(res.pagination);
        }
      } catch (err) {
        console.warn('Failed to fetch paginated fee ledgers:', err);
      } finally {
        setIsLedgerLoading(false);
      }
    },
    [studentId, ledgerPagination.limit, ledgerPagination.page, invoiceFilter, ledgerSearch]
  );

  // Load Tab 2: Payment & Receipt History
  const fetchPaymentsPaginated = useCallback(
    async (page = paymentPagination.page, search = paymentSearch) => {
      setIsPaymentLoading(true);
      try {
        const res = await api.fetchFeePaymentsPaginated({
          studentId,
          page,
          limit: paymentPagination.limit,
          search: search.trim() || undefined,
        });
        if (res && res.data) {
          setPaymentRows(res.data);
          setPaymentPagination(res.pagination);
        }
      } catch (err) {
        console.warn('Failed to fetch paginated fee payments:', err);
      } finally {
        setIsPaymentLoading(false);
      }
    },
    [studentId, paymentPagination.limit, paymentPagination.page, paymentSearch]
  );

  // Comprehensive data refresh
  const refreshData = useCallback(async () => {
    try {
      setIsLoadingSummary(true);
      await api.getFeeLedgers();
      const updatedAllLedgers = api.getFeeLedgersSync(studentId);
      setAllLedgers(updatedAllLedgers);

      const updatedPayments = await api.fetchFeePayments({ studentId });
      setAllPayments(updatedPayments || []);

      // Refresh both tabs with fresh server data
      await Promise.all([
        fetchLedgersPaginated(ledgerPagination.page, invoiceFilter, ledgerSearch),
        fetchPaymentsPaginated(paymentPagination.page, paymentSearch),
      ]);
    } catch (e) {
      console.warn('Error refreshing student fee profile:', e);
    } finally {
      setIsLoadingSummary(false);
    }
  }, [studentId, fetchLedgersPaginated, fetchPaymentsPaginated, ledgerPagination.page, invoiceFilter, ledgerSearch, paymentPagination.page, paymentSearch]);

  // Initial load
  useEffect(() => {
    refreshData();
  }, [studentId]);

  // Re-fetch ledger tab when filter or search changes
  useEffect(() => {
    fetchLedgersPaginated(1, invoiceFilter, ledgerSearch);
  }, [invoiceFilter, ledgerSearch]);

  // Re-fetch payments tab when search changes
  useEffect(() => {
    fetchPaymentsPaginated(1, paymentSearch);
  }, [paymentSearch]);

  // Real-time listener for live fee and payment sync
  useRealtimeListener(['FEE_LEDGER', 'FEE_PAYMENT', 'STUDENT'], () => {
    refreshData();
  });

  // Calculate Financial Summaries dynamically from real MongoDB allLedgers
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

    allLedgers.forEach((l) => {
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
  }, [allLedgers]);

  // Transport & Hostel fee helpers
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

  // Matching students for quick switcher
  const matchingSwitcherStudents = useMemo(() => {
    if (!switcherQuery.trim()) return [];
    const q = switcherQuery.toLowerCase().trim();
    return students
      .filter(
        (s) =>
          Boolean(
            s &&
            s.id !== studentId &&
            (((s.name || '').toLowerCase().includes(q)) ||
              ((s.admissionNumber || '').toLowerCase().includes(q)) ||
              (s.registrationNumber && s.registrationNumber.toLowerCase().includes(q)))
          )
      )
      .slice(0, 5);
  }, [students, switcherQuery, studentId]);

  // Loading state when initial student is being fetched
  if (isLoadingStudent && !student) {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 shadow-xs">
        <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mx-auto mb-3" />
        <h3 className="text-sm font-bold text-slate-800">Loading Student Fee Profile...</h3>
        <p className="text-xs text-slate-500 mt-1">Fetching student records and fee ledger from database.</p>
      </div>
    );
  }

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
          className="mt-4 px-4 py-2 bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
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
      setIsLoadingSummary(true);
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
      setIsLoadingSummary(false);
    }
  };

  // Direct PDF Download Handler
  const handleDownloadPdfDirect = async (payment: FeePayment) => {
    setDownloadingReceiptId(payment.id);
    try {
      const matchingLedger = allLedgers.find(
        (l) => l.id === payment.ledgerId || l.invoiceNumber === payment.invoiceNumber || l.receiptNumber === payment.receiptNumber
      ) || null;

      await exportReceiptToPdf({
        payment,
        student,
        ledger: matchingLedger,
        settings,
      });
      setNotification(`Downloaded PDF receipt #${payment.receiptNumber}`);
      setTimeout(() => setNotification(null), 4000);
    } catch (err: any) {
      alert('Failed to generate PDF: ' + (err.message || 'Unknown error'));
    } finally {
      setDownloadingReceiptId(null);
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
            className="text-emerald-700 hover:text-emerald-900 text-xs cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Navigation & Quick Student Switcher */}
      {(!isParent || onBack) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                id="btn-back-to-search"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Search</span>
              </button>
            )}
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
                  className="w-full p-2.5 text-left hover:bg-slate-50 flex items-center justify-between text-xs cursor-pointer"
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
      )}

      {/* 2. Student Fee Profile Header Card (Actual stored student photo loaded dynamically) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          {/* Student Identity Block with Dynamic Photo */}
          <div className="flex items-start gap-4">
            {studentPhotoUrl && !photoError ? (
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
          {!isParent ? (
            <div className="flex flex-wrap sm:flex-nowrap lg:flex-col gap-2 shrink-0">
              <button
                id="btn-profile-collect-payment"
                onClick={() => {
                  setSelectedLedgerForPayment(null);
                  setIsCollectModalOpen(true);
                }}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <CreditCard className="w-4 h-4" />
                <span>Collect Fee</span>
              </button>

              <button
                id="btn-profile-add-bill"
                onClick={() => setIsAddBillModalOpen(true)}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Add New Bill</span>
              </button>

              <button
                id="btn-profile-generate-invoice"
                onClick={() => setIsGenerateInvoiceModalOpen(true)}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Generate Invoice</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 shrink-0">
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold">
                <Receipt className="w-4 h-4 text-blue-700" />
                <span>Parent Account Access</span>
              </div>
            </div>
          )}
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
            {allLedgers.length} bill{allLedgers.length === 1 ? '' : 's'} issued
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
            {allPayments.length} receipt{allPayments.length === 1 ? '' : 's'} logged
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

      {/* Quick Settlement / Due Action Banner (Outstanding Balance) */}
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
                    )} in overdue charges. Default ₹50 late fee applies if past due date.`
                  : 'Student has outstanding invoices pending settlement.'}
              </p>
            </div>
          </div>

          {!isParent ? (
            <div className="flex items-center gap-2">
              <button
                onClick={handlePayFullDue}
                disabled={isLoadingSummary}
                className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:bg-rose-400 text-white text-xs font-bold shadow-xs transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Pay Full Due (₹{financialSummary.totalPending.toLocaleString('en-IN')})</span>
              </button>
              <button
                onClick={() => {
                  setSelectedLedgerForPayment(null);
                  setIsCollectModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold shadow-2xs transition-colors whitespace-nowrap cursor-pointer"
              >
                Collect Partial
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="px-3.5 py-1.5 rounded-xl bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold">
                Fee Dues Outstanding
              </span>
            </div>
          )}
        </div>
      )}

      {/* 3. Under Outstanding Balance: Two Independent Pages/Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Navigation Tabs Header */}
        <div className="border-b border-slate-200 px-4 pt-3 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              id="tab-btn-ledger"
              onClick={() => setActiveTab('LEDGER')}
              className={`px-4 py-2.5 font-bold text-xs sm:text-sm border-b-2 flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'LEDGER'
                  ? 'border-emerald-600 text-emerald-800 bg-white rounded-t-lg shadow-2xs'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Student Fee Ledger & Invoices</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  activeTab === 'LEDGER' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {ledgerPagination.total}
              </span>
            </button>

            <button
              id="tab-btn-payments"
              onClick={() => setActiveTab('PAYMENTS')}
              className={`px-4 py-2.5 font-bold text-xs sm:text-sm border-b-2 flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'PAYMENTS'
                  ? 'border-emerald-600 text-emerald-800 bg-white rounded-t-lg shadow-2xs'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Receipt className="w-4 h-4 text-blue-600" />
              <span>Payment & Receipt History</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  activeTab === 'PAYMENTS' ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {paymentPagination.total}
              </span>
            </button>
          </div>

          <div className="pb-2 text-right hidden sm:block">
            <span className="text-[11px] text-slate-400">
              {activeTab === 'LEDGER' ? 'Month-wise ledger records' : 'Verified payment receipts'}
            </span>
          </div>
        </div>

        {/* TAB 1 CONTENT: Student Fee Ledger & Invoices */}
        {activeTab === 'LEDGER' && (
          <div>
            {/* Toolbar: Filters & Search */}
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
              {/* Filter Chips */}
              <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg text-xs font-semibold">
                {(['ALL', 'PENDING', 'OVERDUE', 'PAID'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setInvoiceFilter(f)}
                    className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                      invoiceFilter === f
                        ? 'bg-emerald-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f === 'ALL'
                      ? 'All'
                      : f === 'PENDING'
                      ? 'Pending'
                      : f === 'OVERDUE'
                      ? 'Overdue'
                      : 'Paid'}
                  </button>
                ))}
              </div>

              {/* Search Box */}
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Search invoice no, month..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                />
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto relative">
              {isLedgerLoading && (
                <div className="absolute inset-0 bg-white/70 backdrop-blur-2xs z-10 flex items-center justify-center">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-xs">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading Invoices...</span>
                  </div>
                </div>
              )}

              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5">Billing Period</th>
                    <th className="p-3.5">Invoice No</th>
                    <th className="p-3.5">Due Date</th>
                    <th className="p-3.5 text-right">Total Bill (₹)</th>
                    <th className="p-3.5 text-right">Fine (₹)</th>
                    <th className="p-3.5 text-right">Discount (₹)</th>
                    <th className="p-3.5 text-right">Paid (₹)</th>
                    <th className="p-3.5 text-right">Balance Due (₹)</th>
                    <th className="p-3.5 text-center">Status</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-10 text-center text-slate-400">
                        <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-sm font-semibold text-slate-600">No invoice records found</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {ledgerSearch ? 'Try clearing your search query' : 'No fee bills match the selected status filter'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    ledgerRows.map((ledger) => {
                      const total = Number(ledger.total ?? ledger.amount ?? 0);
                      const paid = Number(ledger.paidAmount ?? 0);
                      const balance = Number(
                        ledger.pendingAmount ?? Math.max(0, total - paid)
                      );
                      const fineAmt = Number(ledger.fine || 0);
                      const discountAmt = Number(ledger.discount || 0);
                      const isPastDue = ledger.dueDate
                        ? new Date(ledger.dueDate) < new Date(new Date().toDateString())
                        : false;

                      return (
                        <tr
                          key={ledger.id}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="p-3.5 font-bold text-slate-900">
                            {ledger.feeMonth || ledger.monthYear || ledger.billingPeriod || 'School Fee'}
                          </td>
                          <td className="p-3.5 font-mono text-slate-600">
                            {ledger.invoiceNumber || ledger.id}
                          </td>
                          <td className="p-3.5">
                            <span
                              className={`text-[11px] ${
                                isPastDue && balance > 0
                                  ? 'text-rose-700 font-bold'
                                  : 'text-slate-600'
                              }`}
                            >
                              {ledger.dueDate || 'N/A'}
                            </span>
                          </td>
                          <td className="p-3.5 text-right font-mono font-bold text-slate-900">
                            ₹{total.toLocaleString('en-IN')}
                          </td>
                          <td className="p-3.5 text-right font-mono text-rose-600">
                            {fineAmt > 0 ? `+₹${fineAmt.toLocaleString('en-IN')}` : '—'}
                          </td>
                          <td className="p-3.5 text-right font-mono text-emerald-600">
                            {discountAmt > 0 ? `-₹${discountAmt.toLocaleString('en-IN')}` : '—'}
                          </td>
                          <td className="p-3.5 text-right font-mono text-emerald-700 font-bold">
                            ₹{paid.toLocaleString('en-IN')}
                          </td>
                          <td className="p-3.5 text-right font-mono font-black">
                            <span
                              className={
                                balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                              }
                            >
                              ₹{balance.toLocaleString('en-IN')}
                            </span>
                          </td>
                          <td className="p-3.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                balance <= 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isPastDue
                                  ? 'bg-rose-100 text-rose-800'
                                  : paid > 0
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {balance <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : isPastDue ? 'OVERDUE' : 'PENDING'}
                            </span>
                          </td>
                          <td className="p-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {!isParent && balance > 0 && (
                                <button
                                  onClick={() => {
                                    setSelectedLedgerForPayment(ledger);
                                    setIsCollectModalOpen(true);
                                  }}
                                  className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] shadow-2xs transition-colors cursor-pointer"
                                >
                                  Collect / Pay
                                </button>
                              )}
                              <button
                                onClick={() => setSelectedLedgerForInvoiceModal(ledger)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                                title="View Invoice & Breakdown"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {paid > 0 && ledger.receiptNumber && (
                                <button
                                  onClick={() => {
                                    const matchingPayment = allPayments.find(
                                      (p) => p.receiptNumber === ledger.receiptNumber || p.ledgerId === ledger.id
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
                                      paymentMethod: (ledger.paymentMethod as any) || 'CASH',
                                      transactionReference: ledger.transactionReference || 'TXN-COUNTER',
                                      feeMonth: ledger.feeMonth || ledger.monthYear,
                                      billingPeriod: ledger.billingPeriod || ledger.feeMonth,
                                      paymentDate: ledger.paymentDate || '2026-10-01',
                                      collectedBy: ledger.collectedBy || 'Accounts Officer',
                                      discount: ledger.discount || 0,
                                      fine: ledger.fine || 0,
                                      balanceDue: balance,
                                      totalBill: total,
                                      invoiceNumber: ledger.invoiceNumber || ledger.id,
                                    };
                                    setReceiptToPrint(matchingPayment);
                                  }}
                                  className="p-1.5 text-blue-700 hover:text-blue-900 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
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

            {/* Server-Side Pagination Footer */}
            <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <span>
                  Showing{' '}
                  <strong>
                    {ledgerPagination.total === 0
                      ? 0
                      : (ledgerPagination.page - 1) * ledgerPagination.limit + 1}
                  </strong>{' '}
                  to{' '}
                  <strong>
                    {Math.min(
                      ledgerPagination.page * ledgerPagination.limit,
                      ledgerPagination.total
                    )}
                  </strong>{' '}
                  of <strong>{ledgerPagination.total}</strong> invoices
                </span>
                <span className="text-slate-300">|</span>
                <span>Page {ledgerPagination.page} of {ledgerPagination.totalPages}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => fetchLedgersPaginated(ledgerPagination.page - 1)}
                  disabled={ledgerPagination.page <= 1 || isLedgerLoading}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                <div className="px-2 font-bold font-mono text-emerald-800">
                  {ledgerPagination.page}
                </div>

                <button
                  onClick={() => fetchLedgersPaginated(ledgerPagination.page + 1)}
                  disabled={
                    ledgerPagination.page >= ledgerPagination.totalPages || isLedgerLoading
                  }
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2 CONTENT: Payment & Receipt History */}
        {activeTab === 'PAYMENTS' && (
          <div>
            {/* Toolbar: Search */}
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
              <div>
                <h3 className="text-xs font-bold text-slate-800">
                  Receipts & Payment Transactions
                </h3>
                <p className="text-[11px] text-slate-500">
                  Verified payments recorded for {student.name}. Instant Preview, Download & Print available.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Search receipt no, txn ref..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                />
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto relative">
              {isPaymentLoading && (
                <div className="absolute inset-0 bg-white/70 backdrop-blur-2xs z-10 flex items-center justify-center">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-800 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-xs">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading Payments...</span>
                  </div>
                </div>
              )}

              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5">Receipt No</th>
                    <th className="p-3.5">Payment Date</th>
                    <th className="p-3.5">Purpose / Head</th>
                    <th className="p-3.5">Mode</th>
                    <th className="p-3.5">Transaction Ref</th>
                    <th className="p-3.5 text-right">Amount (₹)</th>
                    <th className="p-3.5 text-right">Remaining Balance (₹)</th>
                    <th className="p-3.5">Collected By</th>
                    <th className="p-3.5 text-center">Receipt Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paymentRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-10 text-center text-slate-400">
                        <Receipt className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-sm font-semibold text-slate-600">No payment receipts logged</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {paymentSearch ? 'No receipts match your search query' : 'Collected fees will appear here with instant A4 receipts'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    paymentRows.map((p, idx) => {
                      const balanceDue = (p as any).balanceDue !== undefined ? Number((p as any).balanceDue) : 0;
                      return (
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
                          <td className="p-3.5 font-mono text-slate-500 text-[11px]">
                            {p.transactionReference || 'Counter Cash'}
                          </td>
                          <td className="p-3.5 text-right font-mono font-black text-emerald-700 text-sm">
                            ₹{Number(p.amount).toLocaleString('en-IN')}
                          </td>
                          <td className="p-3.5 text-right font-mono font-bold text-slate-700">
                            {balanceDue > 0 ? (
                              <span className="text-amber-800">₹{balanceDue.toLocaleString('en-IN')}</span>
                            ) : (
                              <span className="text-emerald-700 text-[11px]">₹0 (Cleared)</span>
                            )}
                          </td>
                          <td className="p-3.5 text-slate-600">{p.collectedBy || 'Accounts Officer'}</td>
                          <td className="p-3.5 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => setReceiptToPrint(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] transition-colors shadow-2xs cursor-pointer"
                                title="Preview & Print A4 Receipt"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Preview / Print</span>
                              </button>

                              <button
                                onClick={() => handleDownloadPdfDirect(p)}
                                disabled={downloadingReceiptId === p.id}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-[11px] transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                                title="Download Vector A4 PDF"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{downloadingReceiptId === p.id ? 'Saving...' : 'PDF'}</span>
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

            {/* Server-Side Pagination Footer */}
            <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <span>
                  Showing{' '}
                  <strong>
                    {paymentPagination.total === 0
                      ? 0
                      : (paymentPagination.page - 1) * paymentPagination.limit + 1}
                  </strong>{' '}
                  to{' '}
                  <strong>
                    {Math.min(
                      paymentPagination.page * paymentPagination.limit,
                      paymentPagination.total
                    )}
                  </strong>{' '}
                  of <strong>{paymentPagination.total}</strong> payments
                </span>
                <span className="text-slate-300">|</span>
                <span>Page {paymentPagination.page} of {paymentPagination.totalPages}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => fetchPaymentsPaginated(paymentPagination.page - 1)}
                  disabled={paymentPagination.page <= 1 || isPaymentLoading}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                <div className="px-2 font-bold font-mono text-blue-800">
                  {paymentPagination.page}
                </div>

                <button
                  onClick={() => fetchPaymentsPaginated(paymentPagination.page + 1)}
                  disabled={
                    paymentPagination.page >= paymentPagination.totalPages || isPaymentLoading
                  }
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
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
        ledgers={allLedgers}
        initialSelectedLedger={selectedLedgerForPayment}
        onPaymentSuccess={(payment, updatedLedger) => {
          setReceiptToPrint(payment);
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
        existingLedgers={allLedgers}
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
        payments={allPayments}
        onCollectPayment={(l) => {
          setSelectedLedgerForPayment(l);
          setIsCollectModalOpen(true);
        }}
      />

      {/* 5. A4 Printable Dual-Slip Receipt Modal */}
      <PrintableReceiptModal
        isOpen={!!receiptToPrint}
        onClose={() => setReceiptToPrint(null)}
        payment={receiptToPrint}
        student={student}
        settings={settings}
      />
    </div>
  );
};
