import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  GraduationCap,
  Layers,
  Percent,
  PieChart,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../../services/api';
import { AcademicClass, AcademicSession, Exam, Subject, User } from '../../types';
import { NOT_CONFIGURED, letterheadLine, schoolIdentity } from '../../utils/schoolIdentity';
import { affiliationText } from '../../utils/schoolIdentity';

interface ReportsViewProps {
  userRole?: string;
  currentUser?: User;
  onNavigateModule?: (module: string) => void;
}

type ReportTab =
  | 'OVERVIEW'
  | 'STRENGTH'
  | 'FEES'
  | 'ATTENDANCE'
  | 'STAFF'
  | 'EXAMINATION';

export const ReportsView: React.FC<ReportsViewProps> = ({
  userRole,
  currentUser,
  onNavigateModule,
}) => {
  const activeUser = currentUser || api.getCurrentUser();
  const effectiveRole = userRole || activeUser?.role || 'SUPER_ADMIN';

  const isPrivileged = [
    'SUPER_ADMIN',
    'SCHOOL_ADMIN',
    'PRINCIPAL',
  ].includes(effectiveRole);

  // Filter state
  const sessions = useMemo(() => api.getAcademicSessions(), []);
  const activeSessionDefault =
    api.getActiveAcademicSession()?.name ||
    api.getSettings().currentAcademicSession ||
    '2026-2027';

  const [selectedSession, setSelectedSession] = useState<string>(activeSessionDefault);
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('ALL');
  const [selectedSection, setSelectedSection] = useState<string>('ALL');
  const [selectedExamId, setSelectedExamId] = useState<string>('ALL');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('ALL');

  const [activeTab, setActiveTab] = useState<ReportTab>('OVERVIEW');
  const [loading, setLoading] = useState<boolean>(true);
  const [reportData, setReportData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>(new Date().toLocaleTimeString());

  // Search & filter states for detailed tables
  const [feeSearch, setFeeSearch] = useState<string>('');
  const [defaulterSearch, setDefaulterSearch] = useState<string>('');
  const [defaulterStatusFilter, setDefaulterStatusFilter] = useState<string>('ALL');
  const [staffSearch, setStaffSearch] = useState<string>('');

  // Dropdown data
  const classesList = useMemo(() => {
    return api.getActiveClasses(selectedSession);
  }, [selectedSession]);

  const examsList = useMemo(() => {
    return api.getExams();
  }, []);

  const subjectsList = useMemo(() => {
    return api.getActiveSubjects(
      selectedClassId !== 'ALL' ? selectedClassId : undefined,
      selectedSession
    );
  }, [selectedClassId, selectedSession]);

  // Load report data from backend MongoDB analytics endpoint
  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.fetchInstitutionalAnalytics({
        academicSession: selectedSession,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        classId: selectedClassId !== 'ALL' ? selectedClassId : undefined,
        section: selectedSection !== 'ALL' ? selectedSection : undefined,
        examId: selectedExamId !== 'ALL' ? selectedExamId : undefined,
        subjectId: selectedSubjectId !== 'ALL' ? selectedSubjectId : undefined,
      });
      setReportData(data);
      setLastRefreshedAt(new Date().toLocaleTimeString());
    } catch (err: any) {
      console.warn('[ReportsView] Remote analytics note, using local computation:', err);
      try {
        const localData = api.computeLocalInstitutionalAnalytics({
          academicSession: selectedSession,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          classId: selectedClassId !== 'ALL' ? selectedClassId : undefined,
          section: selectedSection !== 'ALL' ? selectedSection : undefined,
          examId: selectedExamId !== 'ALL' ? selectedExamId : undefined,
          subjectId: selectedSubjectId !== 'ALL' ? selectedSubjectId : undefined,
        });
        setReportData(localData);
        setError(null);
      } catch (localErr: any) {
        setError(localErr.message || 'Failed to fetch dynamic reports from server');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedSession, dateFrom, dateTo, selectedClassId, selectedSection, selectedExamId, selectedSubjectId]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  // Reset filters handler
  const handleResetFilters = () => {
    setSelectedSession(activeSessionDefault);
    setDateFrom('');
    setDateTo('');
    setSelectedClassId('ALL');
    setSelectedSection('ALL');
    setSelectedExamId('ALL');
    setSelectedSubjectId('ALL');
    setFeeSearch('');
    setDefaulterSearch('');
    setDefaulterStatusFilter('ALL');
    setStaffSearch('');
  };

  // Official Print handler
  const handlePrint = () => {
    window.print();
  };

  // Download PDF handler
  const handleDownloadPDF = () => {
    window.print();
  };

  // Safe number formatter
  const formatINR = (val: number | string | undefined | null): string => {
    if (val === undefined || val === null || val === '') return '₹0';
    const num = Number(val);
    if (isNaN(num)) return String(val);
    return `₹${num.toLocaleString('en-IN')}`;
  };

  // CSV Export utility
  const handleExportCSV = () => {
    if (!reportData) return;

    let csvContent = '\uFEFF'; // UTF-8 BOM
    let fileName = `Official_Report_${selectedSession}.csv`;

    const schoolHeader = [
      `"${schoolIdentity(api.getSettings()).name || NOT_CONFIGURED}"`,
      `"${schoolIdentity(api.getSettings()).address || NOT_CONFIGURED}"`,
      `"Official Report: ${activeTab} | Session: ${selectedSession}"`,
      `"Generated On: ${new Date().toLocaleString()} | Generated By: ${activeUser?.name || 'Administrator'} (${effectiveRole})"`,
      `"Filters: Class: ${selectedClassId} | Section: ${selectedSection} | Range: ${dateFrom || 'Start'} to ${dateTo || 'End'}"`,
      ``,
    ].join('\n');

    csvContent += schoolHeader + '\n';

    if (activeTab === 'STRENGTH') {
      fileName = `Student_Strength_${selectedSession.replace(/\//g, '-')}.csv`;
      const headers = [
        'Class',
        'Section',
        'Total Students',
        'Boys',
        'Girls',
        'Hostel',
        'Day Scholars',
        'New Admissions',
        'Withdrawn',
        'Active Strength',
      ];
      csvContent += headers.map((h) => `"${h}"`).join(',') + '\n';

      const rows = reportData.studentStrength?.classWise || [];
      rows.forEach((r: any) => {
        csvContent +=
          [
            `"${r.className}"`,
            `"${r.section}"`,
            r.totalStudents,
            r.boys,
            r.girls,
            r.hostel,
            r.dayScholars,
            r.newAdmissions,
            r.withdrawn,
            r.activeStrength,
          ].join(',') + '\n';
      });

      const gt = reportData.studentStrength?.grandTotals;
      if (gt) {
        csvContent +=
          [
            `"GRAND TOTAL"`,
            `"ALL"`,
            gt.totalStudents,
            gt.boys,
            gt.girls,
            gt.hostel,
            gt.dayScholars,
            gt.newAdmissions,
            gt.withdrawn,
            gt.totalStudents,
          ].join(',') + '\n';
      }
    } else if (activeTab === 'FEES') {
      fileName = `Fee_Audit_${selectedSession.replace(/\//g, '-')}.csv`;
      const headers = [
        'Receipt No',
        'Payment Date',
        'Student Name',
        'Admission No',
        'Class',
        'Fee Type',
        'Invoice No',
        'Amount Due',
        'Amount Paid',
        'Balance Due',
        'Payment Mode',
        'Transaction Ref',
        'Collected By',
        'Status',
      ];
      csvContent += headers.map((h) => `"${h}"`).join(',') + '\n';

      const rows = reportData.feeCollectionAndAudit?.detailedPayments || [];
      rows.forEach((p: any) => {
        csvContent +=
          [
            `"${p.receiptNumber || ''}"`,
            `"${p.paymentDate || ''}"`,
            `"${p.studentName || ''}"`,
            `"${p.admissionNumber || ''}"`,
            `"${p.className || ''}"`,
            `"${p.feeType || ''}"`,
            `"${p.invoiceNumber || ''}"`,
            p.amountDue || 0,
            p.amountPaid || 0,
            p.balance || 0,
            `"${p.paymentMode || ''}"`,
            `"${p.razorpayPaymentId || p.transactionReference || ''}"`,
            `"${p.collectedBy || ''}"`,
            `"${p.status || ''}"`,
          ].join(',') + '\n';
      });
    } else if (activeTab === 'ATTENDANCE') {
      fileName = `Attendance_Defaulters_${selectedSession.replace(/\//g, '-')}.csv`;
      const headers = [
        'Student Name',
        'Admission No',
        'Class',
        'Section',
        'Working Days',
        'Present',
        'Absent',
        'Leave',
        'Attendance %',
        'Compliance Status',
      ];
      csvContent += headers.map((h) => `"${h}"`).join(',') + '\n';

      const rows = reportData.attendanceAndDefaulters?.defaulters || [];
      rows.forEach((d: any) => {
        csvContent +=
          [
            `"${d.studentName}"`,
            `"${d.admissionNumber}"`,
            `"${d.className}"`,
            `"${d.section}"`,
            d.workingDays,
            d.present,
            d.absent,
            d.leave,
            `${d.attendancePercentage}%`,
            `"${d.status}"`,
          ].join(',') + '\n';
      });
    } else if (activeTab === 'STAFF') {
      fileName = `Faculty_Payroll_${selectedSession.replace(/\//g, '-')}.csv`;
      const headers = [
        'Employee ID',
        'Employee Name',
        'Designation',
        'Department',
        'Status',
        'Basic Salary',
        'Allowances',
        'Deductions',
        'Gross Salary',
        'Net Salary',
        'Payment Status',
      ];
      csvContent += headers.map((h) => `"${h}"`).join(',') + '\n';

      const rows = reportData.facultyAndPayroll?.staffWise || [];
      rows.forEach((s: any) => {
        csvContent +=
          [
            `"${s.employeeId}"`,
            `"${s.employeeName}"`,
            `"${s.designation}"`,
            `"${s.department}"`,
            `"${s.employmentStatus}"`,
            `"${s.basicSalary}"`,
            `"${s.allowances}"`,
            `"${s.deductions}"`,
            `"${s.grossSalary}"`,
            `"${s.netSalary}"`,
            `"${s.paymentStatus}"`,
          ].join(',') + '\n';
      });
    } else if (activeTab === 'EXAMINATION') {
      fileName = `Examination_Analysis_${selectedSession.replace(/\//g, '-')}.csv`;
      const headers = [
        'Class',
        'Students Appeared',
        'Marks Recorded',
        'Passed',
        'Failed',
        'Pass %',
        'Average %',
        'Highest %',
      ];
      csvContent += headers.map((h) => `"${h}"`).join(',') + '\n';

      const rows = reportData.examinationAnalysis?.classWise || [];
      rows.forEach((c: any) => {
        csvContent +=
          [
            `"${c.className}"`,
            c.studentsAppeared,
            c.marksRecorded,
            c.passed,
            c.failed,
            `${c.passPercentage}%`,
            `${c.averagePercentage}%`,
            `${c.highestPercentage}%`,
          ].join(',') + '\n';
      });
    } else {
      fileName = `Institutional_Summary_${selectedSession.replace(/\//g, '-')}.csv`;
      const s = reportData.executiveSummary;
      csvContent += `"Metric Category","Metric Label","Value"\n`;
      if (s) {
        csvContent += `"Students","Total Active Students",${s.students?.totalActive || 0}\n`;
        csvContent += `"Students","Boys",${s.students?.boys || 0}\n`;
        csvContent += `"Students","Girls",${s.students?.girls || 0}\n`;
        csvContent += `"Students","New Admissions",${s.students?.newAdmissions || 0}\n`;
        csvContent += `"Students","Hostel Students",${s.students?.hostelStudents || 0}\n`;
        csvContent += `"Students","Day Scholars",${s.students?.dayScholars || 0}\n`;
        csvContent += `"Staff","Total Active Staff",${s.staff?.totalActiveStaff || 0}\n`;
        csvContent += `"Staff","Teaching Staff",${s.staff?.teachingStaff || 0}\n`;
        csvContent += `"Staff","Non-Teaching Staff",${s.staff?.nonTeachingStaff || 0}\n`;
        csvContent += `"Fees","Total Fee Billed",${s.fees?.totalFeeBilled || 0}\n`;
        csvContent += `"Fees","Total Fee Collected",${s.fees?.totalFeeCollected || 0}\n`;
        csvContent += `"Fees","Outstanding Fees",${s.fees?.outstandingFees || 0}\n`;
        csvContent += `"Fees","Collection Percentage","${s.fees?.collectionPercentage || 0}%"\n`;
        csvContent += `"Attendance","Overall Attendance Percentage","${s.attendance?.overallAttendancePercentage || 0}%"\n`;
        csvContent += `"Attendance","Students Below 75%",${s.attendance?.studentsBelow75 || 0}\n`;
        csvContent += `"Examination","Pass Percentage","${s.examination?.passPercentage || 0}%"\n`;
      }
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exec = reportData?.executiveSummary;
  const strength = reportData?.studentStrength;
  const fees = reportData?.feeCollectionAndAudit;
  const attendance = reportData?.attendanceAndDefaulters;
  const staffData = reportData?.facultyAndPayroll;
  const exams = reportData?.examinationAnalysis;
  const trends = reportData?.trends;

  // Filtered defaulters list
  const filteredDefaulters = useMemo(() => {
    if (!attendance?.defaulters) return [];
    return attendance.defaulters.filter((d: any) => {
      const matchSearch =
        !defaulterSearch ||
        (d.studentName && d.studentName.toLowerCase().includes(defaulterSearch.toLowerCase())) ||
        (d.admissionNumber && d.admissionNumber.includes(defaulterSearch)) ||
        (d.className && d.className.toLowerCase().includes(defaulterSearch.toLowerCase()));
      const matchStatus =
        defaulterStatusFilter === 'ALL' || d.status === defaulterStatusFilter;
      return matchSearch && matchStatus;
    });
  }, [attendance, defaulterSearch, defaulterStatusFilter]);

  // Filtered detailed payments list
  const filteredPayments = useMemo(() => {
    if (!fees?.detailedPayments) return [];
    if (!feeSearch) return fees.detailedPayments;
    const q = feeSearch.toLowerCase();
    return fees.detailedPayments.filter(
      (p: any) =>
        (p.receiptNumber && p.receiptNumber.toLowerCase().includes(q)) ||
        (p.studentName && p.studentName.toLowerCase().includes(q)) ||
        (p.admissionNumber && p.admissionNumber.includes(q)) ||
        (p.className && p.className.toLowerCase().includes(q)) ||
        (p.paymentMode && p.paymentMode.toLowerCase().includes(q))
    );
  }, [fees, feeSearch]);

  // Filtered staff list
  const filteredStaffList = useMemo(() => {
    if (!staffData?.staffWise) return [];
    if (!staffSearch) return staffData.staffWise;
    const q = staffSearch.toLowerCase();
    return staffData.staffWise.filter(
      (s: any) =>
        (s.employeeName && s.employeeName.toLowerCase().includes(q)) ||
        (s.employeeId && s.employeeId.toLowerCase().includes(q)) ||
        (s.designation && s.designation.toLowerCase().includes(q)) ||
        (s.department && s.department.toLowerCase().includes(q))
    );
  }, [staffData, staffSearch]);

  return (
    <div className="space-y-6 print:space-y-4 print:p-0">
      {/* =========================================================================
          PRINT ONLY HEADER (Visible strictly when printing / downloading PDF)
          ========================================================================= */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 uppercase tracking-tight">
              {schoolIdentity(api.getSettings()).name || NOT_CONFIGURED}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              {[schoolIdentity(api.getSettings()).address, letterheadLine(schoolIdentity(api.getSettings()))].filter(Boolean).join(' · ') || NOT_CONFIGURED}
            </p>
            <div className="flex items-center gap-3 text-xs text-slate-700 mt-2 font-semibold">
              <span>Report: {activeTab}</span>
              <span>·</span>
              <span>Academic Session: {selectedSession}</span>
              <span>·</span>
              <span>
                Date Range: {dateFrom || 'Inception'} to {dateTo || 'Current'}
              </span>
            </div>
          </div>
          <div className="text-right text-xs text-slate-500 space-y-0.5">
            <p>Generated: {new Date().toLocaleString()}</p>
            <p>Prepared By: {activeUser?.name || 'Administrator'} ({effectiveRole})</p>
            <p className="font-semibold text-slate-800">Status: Official Record</p>
          </div>
        </div>
      </div>

      {/* =========================================================================
          DASHBOARD HEADER (Screen view)
          ========================================================================= */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-blue-900 shrink-0" />
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Institutional Analytics & Official Reports
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
              <span className="font-bold text-slate-800">{schoolIdentity(api.getSettings()).name || NOT_CONFIGURED}</span>
              <span aria-hidden="true">·</span>
              <span>{schoolIdentity(api.getSettings()).address || 'Address not configured'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-blue-900">{affiliationText(schoolIdentity(api.getSettings()), 'Affiliation') || 'Affiliation not configured'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={loadReports}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50"
              title="Refresh database records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh Data</span>
            </button>

            <button
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              title="Reset all filters to defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>

            <button
              onClick={handleExportCSV}
              disabled={!reportData}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition-colors disabled:opacity-50"
              title="Export current table to CSV / Excel format"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV/Excel</span>
            </button>

            <button
              onClick={handleDownloadPDF}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              title="Download print-ready PDF"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>

            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold shadow-xs transition-colors"
              title="Print official report"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          </div>
        </div>

        {/* Global Filter Bar */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Academic Session */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
              Session
            </label>
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="w-full text-xs font-semibold rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-900"
            >
              {sessions.map((s) => (
                <option key={s.id || s.name} value={s.name}>
                  {s.name} {s.isCurrent ? '(Active)' : ''}
                </option>
              ))}
              {!sessions.some((s) => s.name === '2026-2027') && (
                <option value="2026-2027">2026-2027 (Active)</option>
              )}
            </select>
          </div>

          {/* Date From */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
              Date From
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-900"
            />
          </div>

          {/* Date To */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
              Date To
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-900"
            />
          </div>

          {/* Class Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
              Class
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setSelectedSection('ALL');
              }}
              className="w-full text-xs font-semibold rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-900"
            >
              <option value="ALL">All Active Classes</option>
              {classesList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Section Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
              Section
            </label>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full text-xs font-semibold rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-900"
            >
              <option value="ALL">All Sections</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
              <option value="C">Section C</option>
            </select>
          </div>

          {/* Contextual Filter (Exam or Subject) */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
              {activeTab === 'EXAMINATION' ? 'Exam' : 'Status Filter'}
            </label>
            {activeTab === 'EXAMINATION' ? (
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="w-full text-xs font-semibold rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-900"
              >
                <option value="ALL">All Examinations</option>
                {examsList.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title || ex.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-xs text-slate-500 py-1.5 px-2 bg-slate-50 rounded-lg border border-slate-200">
                Active Records Only
              </div>
            )}
          </div>
        </div>

        {/* Applied Filter Chips & Status Indicator */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">Applied Filter Scope:</span>
            <span>Session: {selectedSession}</span>
            <span aria-hidden="true">·</span>
            <span>Class: {selectedClassId === 'ALL' ? 'All Classes' : classesList.find((c) => c.id === selectedClassId)?.name || selectedClassId}</span>
            <span aria-hidden="true">·</span>
            <span>Section: {selectedSection}</span>
            {(dateFrom || dateTo) && (
              <>
                <span aria-hidden="true">·</span>
                <span>Date: {dateFrom || 'Start'} to {dateTo || 'Current'}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Clock className="w-3 h-3" />
            <span>Updated: {lastRefreshedAt}</span>
          </div>
        </div>
      </div>

      {/* =========================================================================
          REPORT NAVIGATION TABS
          ========================================================================= */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto print:hidden">
        {[
          { id: 'OVERVIEW', label: 'Executive Summary', icon: Layers },
          { id: 'STRENGTH', label: 'Student Strength & Demographics', icon: Users },
          { id: 'FEES', label: 'Fee Collection & Audit', icon: CreditCard },
          { id: 'ATTENDANCE', label: 'Attendance & <75% Defaulters', icon: UserCheck },
          { id: 'STAFF', label: 'Faculty & Payroll Expense', icon: Building2 },
          { id: 'EXAMINATION', label: 'Academic Examination Analysis', icon: Award },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as ReportTab)}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Loading & Error States */}
      {loading && !reportData && (
        <div className="p-12 text-center bg-white border border-slate-200 rounded-xl space-y-3">
          <RefreshCw className="w-8 h-8 text-blue-900 animate-spin mx-auto" />
          <h3 className="text-sm font-bold text-slate-900">Calculating Institutional MIS Analytics</h3>
          <p className="text-xs text-slate-500">Aggregating live MongoDB records for session {selectedSession}...</p>
        </div>
      )}

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            onClick={loadReports}
            className="px-2.5 py-1 bg-rose-600 text-white rounded-md text-xs font-semibold hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* =========================================================================
          TAB 1: EXECUTIVE SUMMARY (OVERVIEW)
          ========================================================================= */}
      {activeTab === 'OVERVIEW' && exec && (
        <div className="space-y-6">
          {/* Section 1: Executive KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {/* Students KPI */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold text-slate-700 uppercase tracking-wider">Students</span>
                <Users className="w-4 h-4 text-blue-900" />
              </div>
              <div className="text-2xl font-black text-slate-900">{exec.students?.totalActive || 0}</div>
              <div className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
                <div className="flex justify-between">
                  <span>Boys / Girls:</span>
                  <span className="font-semibold text-slate-800">{exec.students?.boys || 0} / {exec.students?.girls || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>New Admissions:</span>
                  <span className="font-semibold text-emerald-700">{exec.students?.newAdmissions || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Hostel / Day Scholars:</span>
                  <span className="font-semibold text-slate-800">{exec.students?.hostelStudents || 0} / {exec.students?.dayScholars || 0}</span>
                </div>
              </div>
            </div>

            {/* Staff KPI */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold text-slate-700 uppercase tracking-wider">Faculty & Staff</span>
                <Building2 className="w-4 h-4 text-purple-900" />
              </div>
              <div className="text-2xl font-black text-slate-900">{exec.staff?.totalActiveStaff || 0}</div>
              <div className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
                <div className="flex justify-between">
                  <span>Teaching Staff:</span>
                  <span className="font-semibold text-slate-800">{exec.staff?.teachingStaff || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Non-Teaching:</span>
                  <span className="font-semibold text-slate-800">{exec.staff?.nonTeachingStaff || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Teacher-Student:</span>
                  <span className="font-semibold text-blue-900">
                    1:{exec.staff?.teachingStaff ? Math.round(exec.students?.totalActive / exec.staff?.teachingStaff) : 'N/A'}
                  </span>
                </div>
              </div>
            </div>

            {/* Fees KPI */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold text-slate-700 uppercase tracking-wider">Fee Collection</span>
                <CreditCard className="w-4 h-4 text-emerald-700" />
              </div>
              <div className="text-2xl font-black text-emerald-700">{formatINR(exec.fees?.totalFeeCollected)}</div>
              <div className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
                <div className="flex justify-between">
                  <span>Total Billed:</span>
                  <span className="font-semibold text-slate-800">{formatINR(exec.fees?.totalFeeBilled)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Outstanding:</span>
                  <span className="font-semibold text-amber-700">{formatINR(exec.fees?.outstandingFees)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Collection %:</span>
                  <span className="font-bold text-emerald-700">{exec.fees?.collectionPercentage || 0}%</span>
                </div>
              </div>
            </div>

            {/* Attendance KPI */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold text-slate-700 uppercase tracking-wider">Attendance %</span>
                <UserCheck className="w-4 h-4 text-blue-900" />
              </div>
              <div className="text-2xl font-black text-slate-900">{exec.attendance?.overallAttendancePercentage || 0}%</div>
              <div className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
                <div className="flex justify-between">
                  <span>&lt;75% Warnings:</span>
                  <span className={`font-bold ${exec.attendance?.studentsBelow75 > 0 ? 'text-amber-700' : 'text-slate-800'}`}>
                    {exec.attendance?.studentsBelow75 || 0}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>&lt;60% Critical:</span>
                  <span className={`font-bold ${exec.attendance?.studentsBelow60 > 0 ? 'text-rose-700' : 'text-slate-800'}`}>
                    {exec.attendance?.studentsBelow60 || 0}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>100% Regularity:</span>
                  <span className="font-semibold text-emerald-700">{exec.attendance?.studentsPerfectAttendance || 0}</span>
                </div>
              </div>
            </div>

            {/* Examination KPI */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold text-slate-700 uppercase tracking-wider">Exam Results</span>
                <Award className="w-4 h-4 text-amber-700" />
              </div>
              <div className="text-2xl font-black text-slate-900">{exec.examination?.passPercentage || 0}%</div>
              <div className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
                <div className="flex justify-between">
                  <span>Passed / Total:</span>
                  <span className="font-semibold text-slate-800">{exec.examination?.passed || 0} / {exec.examination?.marksRecorded || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Class Average:</span>
                  <span className="font-semibold text-slate-800">{exec.examination?.averagePercentage || 0}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Highest Scorer:</span>
                  <span className="font-semibold text-blue-900 truncate max-w-[110px]" title={exec.examination?.highestScorer}>
                    {exec.examination?.highestPercentage || 0}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Institutional Performance Progress Bars */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Institutional Compliance & Health Metrics
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
              {/* Fee Progress */}
              <div className="space-y-1.5">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-700">Fee Realization</span>
                  <span className="text-emerald-700 font-bold">{exec.fees?.collectionPercentage || 0}%</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-emerald-600 h-2.5 rounded-full transition-all"
                    style={{ width: `${Math.min(100, exec.fees?.collectionPercentage || 0)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  {formatINR(exec.fees?.totalFeeCollected)} collected of {formatINR(exec.fees?.totalFeeBilled)} demanded
                </p>
              </div>

              {/* Attendance Progress */}
              <div className="space-y-1.5">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-700">Attendance Compliance (&gt;=75%)</span>
                  <span className="text-blue-900 font-bold">{exec.attendance?.overallAttendancePercentage || 0}%</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-blue-800 h-2.5 rounded-full transition-all"
                    style={{ width: `${Math.min(100, exec.attendance?.overallAttendancePercentage || 0)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  {exec.attendance?.studentsBelow75 || 0} students flagged below CBSE admit card threshold
                </p>
              </div>

              {/* Examination Pass % */}
              <div className="space-y-1.5">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-700">Summative Exam Pass Rate</span>
                  <span className="text-amber-700 font-bold">{exec.examination?.passPercentage || 0}%</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-amber-600 h-2.5 rounded-full transition-all"
                    style={{ width: `${Math.min(100, exec.examination?.passPercentage || 0)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  {exec.examination?.passed || 0} evaluated passes across registered assessments
                </p>
              </div>
            </div>
          </div>

          {/* Section 3: Monthly Real Trends */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Fee Collection Trend */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Monthly Fee Collections
                </h4>
                <TrendingUp className="w-4 h-4 text-emerald-700" />
              </div>
              {trends?.monthlyFee && trends.monthlyFee.length > 0 ? (
                <div className="space-y-2 pt-2">
                  {trends.monthlyFee.map((m: any) => {
                    const maxAmt = Math.max(...trends.monthlyFee.map((t: any) => t.collected), 1);
                    const pct = Math.round((m.collected / maxAmt) * 100);
                    return (
                      <div key={m.month} className="space-y-1 text-xs">
                        <div className="flex justify-between text-slate-600">
                          <span className="font-semibold text-slate-800">{m.month}</span>
                          <span className="font-mono font-bold text-emerald-800">{formatINR(m.collected)}</span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div className="bg-emerald-600 h-2 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-400">
                  No monthly fee transactions recorded for the selected filter period.
                </div>
              )}
            </div>

            {/* Attendance Monthly Trend */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Monthly Student Attendance
                </h4>
                <BarChart3 className="w-4 h-4 text-blue-900" />
              </div>
              {trends?.monthlyAttendance && trends.monthlyAttendance.length > 0 ? (
                <div className="space-y-2 pt-2">
                  {trends.monthlyAttendance.map((m: any) => (
                    <div key={m.month} className="space-y-1 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span className="font-semibold text-slate-800">{m.month}</span>
                        <span className="font-bold text-blue-900">{m.percentage}% Regular</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div className="bg-blue-800 h-2 rounded-full" style={{ width: `${m.percentage}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-400">
                  No attendance entries logged for selected filters.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 2: STUDENT STRENGTH & DEMOGRAPHICS
          ========================================================================= */}
      {activeTab === 'STRENGTH' && strength && (
        <div className="space-y-6">
          {/* Demographic Visualizations */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Gender Distribution Donut / Progress */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Gender Breakdown
              </h4>
              <div className="space-y-2 pt-2 text-xs">
                {/* Boys */}
                <div>
                  <div className="flex justify-between text-slate-700 font-semibold mb-1">
                    <span>Boys</span>
                    <span className="text-blue-900 font-bold">
                      {strength.demographics?.gender?.boys || 0} (
                      {strength.grandTotals?.totalStudents
                        ? Math.round(((strength.demographics?.gender?.boys || 0) / strength.grandTotals.totalStudents) * 100)
                        : 0}
                      %)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-blue-900 h-2.5 rounded-full"
                      style={{
                        width: `${strength.grandTotals?.totalStudents ? ((strength.demographics?.gender?.boys || 0) / strength.grandTotals.totalStudents) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Girls */}
                <div>
                  <div className="flex justify-between text-slate-700 font-semibold mb-1">
                    <span>Girls</span>
                    <span className="text-pink-700 font-bold">
                      {strength.demographics?.gender?.girls || 0} (
                      {strength.grandTotals?.totalStudents
                        ? Math.round(((strength.demographics?.gender?.girls || 0) / strength.grandTotals.totalStudents) * 100)
                        : 0}
                      %)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-pink-600 h-2.5 rounded-full"
                      style={{
                        width: `${strength.grandTotals?.totalStudents ? ((strength.demographics?.gender?.girls || 0) / strength.grandTotals.totalStudents) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Other/Unspecified */}
                {(strength.demographics?.gender?.other || 0) > 0 && (
                  <div>
                    <div className="flex justify-between text-slate-700 font-semibold mb-1">
                      <span>Other / Unspecified</span>
                      <span className="text-slate-800 font-bold">
                        {strength.demographics?.gender?.other || 0}
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-slate-400 h-2.5 rounded-full"
                        style={{
                          width: `${strength.grandTotals?.totalStudents ? ((strength.demographics?.gender?.other || 0) / strength.grandTotals.totalStudents) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Hostel vs Day Scholar */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Residential vs Day Scholar
              </h4>
              <div className="space-y-3 pt-2 text-xs">
                <div>
                  <div className="flex justify-between font-semibold text-slate-700 mb-1">
                    <span>Boarding (Hostel)</span>
                    <span className="font-bold text-amber-800">
                      {strength.demographics?.hostelVsDayScholar?.hostel || 0}
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-amber-600 h-2.5 rounded-full"
                      style={{
                        width: `${strength.grandTotals?.totalStudents ? ((strength.demographics?.hostelVsDayScholar?.hostel || 0) / strength.grandTotals.totalStudents) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between font-semibold text-slate-700 mb-1">
                    <span>Day Scholars</span>
                    <span className="font-bold text-slate-900">
                      {strength.demographics?.hostelVsDayScholar?.dayScholar || 0}
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-slate-700 h-2.5 rounded-full"
                      style={{
                        width: `${strength.grandTotals?.totalStudents ? ((strength.demographics?.hostelVsDayScholar?.dayScholar || 0) / strength.grandTotals.totalStudents) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Age Distribution */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Age Distribution (From DOB)
              </h4>
              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-[11px] text-slate-400 block">Under 5 yrs</span>
                  <span className="font-bold text-slate-800">{strength.demographics?.ageGroups?.under5 || 0}</span>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-[11px] text-slate-400 block">5 to 8 yrs</span>
                  <span className="font-bold text-slate-800">{strength.demographics?.ageGroups?.age5to8 || 0}</span>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-[11px] text-slate-400 block">9 to 12 yrs</span>
                  <span className="font-bold text-slate-800">{strength.demographics?.ageGroups?.age9to12 || 0}</span>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-[11px] text-slate-400 block">13 to 16 yrs</span>
                  <span className="font-bold text-slate-800">{strength.demographics?.ageGroups?.age13to16 || 0}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Class-wise Student Strength Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Class-Wise Student Strength Breakdown
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dynamic counts calculated directly from active enrollment records in session {selectedSession}.
                </p>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 bg-blue-100 text-blue-900 rounded-md">
                Active Enrolled: {strength.grandTotals?.totalStudents || 0}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/70 border-b border-slate-200 text-slate-700 font-bold">
                  <tr>
                    <th className="p-3">Class</th>
                    <th className="p-3">Section</th>
                    <th className="p-3 text-right">Boys</th>
                    <th className="p-3 text-right">Girls</th>
                    <th className="p-3 text-right">Hostel</th>
                    <th className="p-3 text-right">Day Scholars</th>
                    <th className="p-3 text-right">New Adm.</th>
                    <th className="p-3 text-right">Withdrawn</th>
                    <th className="p-3 text-right font-extrabold text-blue-950">Active Strength</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {strength.classWise?.map((row: any, idx: number) => (
                    <tr
                      key={`${row.classId}-${row.section}-${idx}`}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="p-3 font-bold text-slate-900">{row.className}</td>
                      <td className="p-3 font-mono font-semibold text-slate-600">{row.section}</td>
                      <td className="p-3 text-right font-semibold text-blue-900">{row.boys}</td>
                      <td className="p-3 text-right font-semibold text-pink-700">{row.girls}</td>
                      <td className="p-3 text-right text-amber-800">{row.hostel}</td>
                      <td className="p-3 text-right text-slate-600">{row.dayScholars}</td>
                      <td className="p-3 text-right text-emerald-700 font-semibold">{row.newAdmissions}</td>
                      <td className="p-3 text-right text-slate-400">{row.withdrawn}</td>
                      <td className="p-3 text-right font-bold text-slate-900">{row.activeStrength}</td>
                    </tr>
                  ))}
                  {(!strength.classWise || strength.classWise.length === 0) && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400">
                        No active classes match the selected filter parameters.
                      </td>
                    </tr>
                  )}
                </tbody>
                {strength.grandTotals && (
                  <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-extrabold text-slate-900">
                    <tr>
                      <td className="p-3 uppercase">Grand Total</td>
                      <td className="p-3 font-mono">ALL</td>
                      <td className="p-3 text-right text-blue-900">{strength.grandTotals.boys}</td>
                      <td className="p-3 text-right text-pink-700">{strength.grandTotals.girls}</td>
                      <td className="p-3 text-right text-amber-800">{strength.grandTotals.hostel}</td>
                      <td className="p-3 text-right text-slate-700">{strength.grandTotals.dayScholars}</td>
                      <td className="p-3 text-right text-emerald-800">{strength.grandTotals.newAdmissions}</td>
                      <td className="p-3 text-right text-slate-500">{strength.grandTotals.withdrawn}</td>
                      <td className="p-3 text-right text-base text-blue-950">
                        {strength.grandTotals.totalStudents}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 3: FEE COLLECTION & AUDIT
          ========================================================================= */}
      {activeTab === 'FEES' && fees && (
        <div className="space-y-6">
          {/* Fee Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Total Demand</span>
              <span className="text-lg font-black text-slate-900">{formatINR(fees.summary?.totalFeeBilled)}</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Total Collected</span>
              <span className="text-lg font-black text-emerald-700">{formatINR(fees.summary?.totalFeeCollected)}</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Outstanding Dues</span>
              <span className="text-lg font-black text-amber-700">{formatINR(fees.summary?.outstandingFees)}</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Collection %</span>
              <span className="text-lg font-black text-blue-900">{fees.summary?.collectionPercentage || 0}%</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Total Receipts</span>
              <span className="text-lg font-black text-slate-900">{fees.summary?.totalReceipts || 0}</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Avg Receipt</span>
              <span className="text-lg font-black text-slate-700">{formatINR(fees.summary?.averageReceiptAmount)}</span>
            </div>
          </div>

          {/* Payment Modes Analysis */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Payment Mode Distribution
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              {['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'ONLINE', 'OTHER'].map((mode) => {
                const item = fees.summary?.paymentModes?.[mode] || { count: 0, total: 0 };
                return (
                  <div key={mode} className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-[11px] text-slate-500 block font-semibold">{mode.replace('_', ' ')}</span>
                    <span className="text-sm font-bold text-slate-900 block mt-0.5">{formatINR(item.total)}</span>
                    <span className="text-[10px] text-slate-400">{item.count} receipts</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Class-wise Fee Collection Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-bold text-xs text-slate-900 uppercase tracking-wider bg-slate-50/50">
              Class-Wise Fee Billing & Realization
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                  <tr>
                    <th className="p-3">Class</th>
                    <th className="p-3 text-right">Students</th>
                    <th className="p-3 text-right">Billed Amount</th>
                    <th className="p-3 text-right">Collected Amount</th>
                    <th className="p-3 text-right">Outstanding Dues</th>
                    <th className="p-3 text-right">Collection %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fees.classWise?.map((c: any) => (
                    <tr key={c.classId} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">{c.className}</td>
                      <td className="p-3 text-right text-slate-600">{c.studentsCount}</td>
                      <td className="p-3 text-right font-medium text-slate-800">{formatINR(c.amountBilled)}</td>
                      <td className="p-3 text-right font-bold text-emerald-700">{formatINR(c.amountCollected)}</td>
                      <td className="p-3 text-right font-bold text-amber-700">{formatINR(c.outstanding)}</td>
                      <td className="p-3 text-right font-bold text-blue-900">{c.collectionPercentage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Fee Audit Validation Badge */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Automated Ledger & Receipt Audit
              </h4>
            </div>
            {fees.audit?.clean ? (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Audit Status Clean:</strong> 0 duplicate receipt numbers, 0 unallocated payments, and 0 ledger calculation discrepancies detected across database records.
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-amber-800 font-semibold">
                  Detected {fees.audit?.discrepanciesCount || 0} potential ledger items requiring audit review:
                </p>
                {fees.audit?.issues?.map((iss: any, i: number) => (
                  <div key={i} className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>{iss.description}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Detailed Receipts Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
              <div>
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Detailed Fee Collection Ledger ({filteredPayments.length} records)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">Real payments recorded with validated receipt vouchers.</p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search receipt, student..."
                  value={feeSearch}
                  onChange={(e) => setFeeSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-900 w-full sm:w-56"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                  <tr>
                    <th className="p-3">Receipt No</th>
                    <th className="p-3">Payment Date</th>
                    <th className="p-3">Student Name</th>
                    <th className="p-3">Admission No</th>
                    <th className="p-3">Class</th>
                    <th className="p-3">Fee Type</th>
                    <th className="p-3">Payment Mode</th>
                    <th className="p-3">Transaction Ref</th>
                    <th className="p-3 text-right">Amount Paid</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayments.map((p: any) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-blue-900">{p.receiptNumber}</td>
                      <td className="p-3 text-slate-600">{p.paymentDate}</td>
                      <td className="p-3 font-semibold text-slate-800">{p.studentName}</td>
                      <td className="p-3 font-mono text-slate-600">{p.admissionNumber}</td>
                      <td className="p-3">{p.className}</td>
                      <td className="p-3 text-slate-600">{p.feeType}</td>
                      <td className="p-3 font-semibold">{p.paymentMode}</td>
                      <td className="p-3 font-mono text-[10px] text-slate-500">{p.razorpayPaymentId || p.transactionReference || '—'}</td>
                      <td className="p-3 text-right font-bold text-emerald-800">{formatINR(p.amountPaid)}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredPayments.length === 0 && (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-400">
                        No receipts match the search criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Outstanding Dues Sub-Report */}
          {fees.outstandingDues && fees.outstandingDues.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Outstanding Dues & Overdue Accounts ({fees.outstandingDues.length} students)
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">Students with unpaid balances sorted by amount.</p>
                </div>
              </div>

              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                    <tr>
                      <th className="p-3">Student Name</th>
                      <th className="p-3">Admission No</th>
                      <th className="p-3">Class</th>
                      <th className="p-3">Parent / Contact</th>
                      <th className="p-3 text-right">Total Demand</th>
                      <th className="p-3 text-right">Paid</th>
                      <th className="p-3 text-right font-extrabold text-amber-800">Outstanding Due</th>
                      <th className="p-3 text-right">Days Pending</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fees.outstandingDues.map((od: any) => (
                      <tr key={od.studentId} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900">{od.studentName}</td>
                        <td className="p-3 font-mono text-slate-600">{od.admissionNumber}</td>
                        <td className="p-3">{od.className} ({od.section})</td>
                        <td className="p-3 text-slate-600">
                          {od.parentName} · <span className="font-mono">{od.parentPhone}</span>
                        </td>
                        <td className="p-3 text-right text-slate-700">{formatINR(od.totalDue)}</td>
                        <td className="p-3 text-right text-emerald-700">{formatINR(od.amountPaid)}</td>
                        <td className="p-3 text-right font-bold text-amber-800">{formatINR(od.pendingAmount)}</td>
                        <td className="p-3 text-right font-mono text-slate-500">{od.daysOutstanding} days</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 4: ATTENDANCE & <75% DEFAULTERS
          ========================================================================= */}
      {activeTab === 'ATTENDANCE' && attendance && (
        <div className="space-y-6">
          {/* Summary KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Overall Attendance</span>
              <span className="text-2xl font-black text-slate-900">{attendance.summary?.overallAttendancePercentage || 0}%</span>
              <p className="text-[11px] text-slate-500 mt-1">{attendance.summary?.totalMarked || 0} total sessions marked</p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">&gt;= 75% Compliant</span>
              <span className="text-2xl font-black text-emerald-700">{attendance.summary?.studentsGte75 || 0}</span>
              <p className="text-[11px] text-emerald-600 mt-1">Eligible for Board Exams</p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-amber-700 block uppercase">&lt; 75% Warning</span>
              <span className="text-2xl font-black text-amber-700">{attendance.summary?.studentsLt75 || 0}</span>
              <p className="text-[11px] text-amber-600 mt-1">Requires Guardian Alert</p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-rose-700 block uppercase">&lt; 60% Critical</span>
              <span className="text-2xl font-black text-rose-700">{attendance.summary?.studentsLt60 || 0}</span>
              <p className="text-[11px] text-rose-600 mt-1">Admit Card Disallowed</p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-blue-900 block uppercase">100% Regular</span>
              <span className="text-2xl font-black text-blue-900">{attendance.summary?.studentsPerfectAttendance || 0}</span>
              <p className="text-[11px] text-blue-700 mt-1">Zero Absences</p>
            </div>
          </div>

          {/* Class-wise Attendance Summary */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-bold text-xs text-slate-900 uppercase tracking-wider bg-slate-50/50">
              Class & Section Attendance Performance
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                  <tr>
                    <th className="p-3">Class</th>
                    <th className="p-3">Section</th>
                    <th className="p-3 text-right">Students</th>
                    <th className="p-3 text-right">Working Days</th>
                    <th className="p-3 text-right">Present</th>
                    <th className="p-3 text-right">Absent</th>
                    <th className="p-3 text-right">Leave</th>
                    <th className="p-3 text-right font-extrabold text-blue-900">Average %</th>
                    <th className="p-3 text-right text-amber-700">&lt; 75%</th>
                    <th className="p-3 text-right text-rose-700">&lt; 60%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attendance.classWise?.map((row: any, i: number) => (
                    <tr key={`${row.classId}-${row.section}-${i}`} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">{row.className}</td>
                      <td className="p-3 font-mono text-slate-600">{row.section}</td>
                      <td className="p-3 text-right text-slate-600">{row.totalStudents}</td>
                      <td className="p-3 text-right font-mono text-slate-600">{row.workingDays}</td>
                      <td className="p-3 text-right text-emerald-700 font-medium">{row.present}</td>
                      <td className="p-3 text-right text-rose-700 font-medium">{row.absent}</td>
                      <td className="p-3 text-right text-slate-500">{row.leave}</td>
                      <td className="p-3 text-right font-bold text-blue-900">{row.averageAttendancePct}%</td>
                      <td className="p-3 text-right font-bold text-amber-700">{row.below75Count}</td>
                      <td className="p-3 text-right font-bold text-rose-700">{row.below60Count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Dedicated Attendance Defaulters Table (<75% Focus) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span>Attendance Compliance & Defaulters Registry</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sorted lowest attendance first for immediate institutional intervention.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={defaulterStatusFilter}
                  onChange={(e) => setDefaulterStatusFilter(e.target.value)}
                  className="text-xs font-semibold rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800"
                >
                  <option value="ALL">All Attendance Tiers</option>
                  <option value="Warning">Warning (&lt;75%)</option>
                  <option value="Critical">Critical (&lt;60%)</option>
                  <option value="Severe">Severe (&lt;50%)</option>
                  <option value="Good">Good (&gt;=75%)</option>
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search student..."
                    value={defaulterSearch}
                    onChange={(e) => setDefaulterSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-900 w-44"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold sticky top-0 z-10">
                  <tr>
                    <th className="p-3">Student Name</th>
                    <th className="p-3">Admission No</th>
                    <th className="p-3">Class</th>
                    <th className="p-3">Section</th>
                    <th className="p-3 text-right">Working Days</th>
                    <th className="p-3 text-right">Present</th>
                    <th className="p-3 text-right">Absent</th>
                    <th className="p-3 text-right">Leave</th>
                    <th className="p-3 text-right font-extrabold">Attendance %</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDefaulters.map((d: any) => {
                    const statusColor =
                      d.status === 'Severe'
                        ? 'bg-rose-100 text-rose-800'
                        : d.status === 'Critical'
                        ? 'bg-orange-100 text-orange-800'
                        : d.status === 'Warning'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800';

                    return (
                      <tr key={d.studentId} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900">{d.studentName}</td>
                        <td className="p-3 font-mono text-slate-600">{d.admissionNumber}</td>
                        <td className="p-3">{d.className}</td>
                        <td className="p-3 font-mono text-slate-600">{d.section}</td>
                        <td className="p-3 text-right font-mono text-slate-600">{d.workingDays}</td>
                        <td className="p-3 text-right font-semibold text-emerald-700">{d.present}</td>
                        <td className="p-3 text-right font-semibold text-rose-700">{d.absent}</td>
                        <td className="p-3 text-right text-slate-500">{d.leave}</td>
                        <td className="p-3 text-right font-bold text-slate-900 text-sm">
                          {d.attendancePercentage}%
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusColor}`}>
                            {d.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredDefaulters.length === 0 && (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-400">
                        No students match the criteria for the selected attendance filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 5: FACULTY & PAYROLL EXPENSE
          ========================================================================= */}
      {activeTab === 'STAFF' && staffData && (
        <div className="space-y-6">
          {/* RBAC Notice if viewing non-confidential */}
          {!staffData.summary?.canViewPayroll && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Confidential Information Guard:</strong> Detailed salary figures are restricted under Role-Based Access Control to SUPER_ADMIN, SCHOOL_ADMIN, and PRINCIPAL.
              </span>
            </div>
          )}

          {/* Payroll Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Active Faculty</span>
              <span className="text-2xl font-black text-slate-900">{staffData.summary?.totalActiveFaculty || 0}</span>
              <p className="text-[11px] text-slate-500 mt-1">
                {staffData.summary?.teachingStaff || 0} Teaching · {staffData.summary?.nonTeachingStaff || 0} Staff
              </p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Monthly Gross Payroll</span>
              <span className="text-2xl font-black text-slate-900">
                {staffData.summary?.canViewPayroll ? formatINR(staffData.summary?.grossPayroll) : 'Confidential'}
              </span>
              <p className="text-[11px] text-slate-500 mt-1">Basic + All Configured Allowances</p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Net Disbursed</span>
              <span className="text-2xl font-black text-emerald-700">
                {staffData.summary?.canViewPayroll ? formatINR(staffData.summary?.netPayroll) : 'Confidential'}
              </span>
              <p className="text-[11px] text-slate-500 mt-1">Credited via direct bank transfer</p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Total Deductions</span>
              <span className="text-2xl font-black text-slate-700">
                {staffData.summary?.canViewPayroll ? formatINR(staffData.summary?.totalDeductions) : 'Confidential'}
              </span>
              <p className="text-[11px] text-slate-500 mt-1">PF, TDS, and statutory withholdings</p>
            </div>
          </div>

          {/* Staff-wise Payroll Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
              <div>
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Faculty & Staff Compensation Registry
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">Live salary structure and monthly payroll records.</p>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search staff, designation..."
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-900 w-56"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                  <tr>
                    <th className="p-3">Employee ID</th>
                    <th className="p-3">Staff Member</th>
                    <th className="p-3">Designation</th>
                    <th className="p-3">Department</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Basic</th>
                    <th className="p-3 text-right">Allowances</th>
                    <th className="p-3 text-right">Deductions</th>
                    <th className="p-3 text-right font-extrabold text-slate-900">Net Salary</th>
                    <th className="p-3">Payment Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStaffList.map((s: any) => (
                    <tr key={s.employeeId} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-blue-900">{s.employeeId}</td>
                      <td className="p-3 font-bold text-slate-900">{s.employeeName}</td>
                      <td className="p-3 text-slate-700">{s.designation}</td>
                      <td className="p-3 text-slate-500">{s.department}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                          {s.employmentStatus}
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono">
                        {typeof s.basicSalary === 'number' ? formatINR(s.basicSalary) : s.basicSalary}
                      </td>
                      <td className="p-3 text-right font-mono">
                        {typeof s.allowances === 'number' ? formatINR(s.allowances) : s.allowances}
                      </td>
                      <td className="p-3 text-right font-mono">
                        {typeof s.deductions === 'number' ? formatINR(s.deductions) : s.deductions}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-800">
                        {typeof s.netSalary === 'number' ? formatINR(s.netSalary) : s.netSalary}
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {s.paymentStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 6: ACADEMIC EXAMINATION ANALYSIS
          ========================================================================= */}
      {activeTab === 'EXAMINATION' && exams && (
        <div className="space-y-6">
          {/* Summary KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Candidates</span>
              <span className="text-xl font-black text-slate-900">{exams.summary?.appeared || 0}</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Passed</span>
              <span className="text-xl font-black text-emerald-700">{exams.summary?.passed || 0}</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Failed</span>
              <span className="text-xl font-black text-rose-700">{exams.summary?.failed || 0}</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Pass %</span>
              <span className="text-xl font-black text-blue-900">{exams.summary?.passPercentage || 0}%</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Class Average</span>
              <span className="text-xl font-black text-slate-900">{exams.summary?.averagePercentage || 0}%</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 block uppercase">Highest %</span>
              <span className="text-xl font-black text-amber-700">{exams.summary?.highestPercentage || 0}%</span>
            </div>
          </div>

          {/* Grade Distribution & Top Performers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Grade Distribution */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                CBSE Grade Distribution
              </h4>
              <div className="grid grid-cols-4 gap-2 pt-2 text-xs">
                {Object.entries(exams.gradeDistribution || {}).map(([grade, count]: [string, any]) => (
                  <div key={grade} className="p-3 bg-slate-50 rounded-lg text-center border border-slate-100">
                    <span className="font-extrabold text-blue-900 block text-sm">{grade}</span>
                    <span className="text-xs text-slate-600 font-semibold">{count} entries</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Performers */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-600" />
                <span>Top Academic Performers</span>
              </h4>
              <div className="space-y-2 pt-1 text-xs">
                {exams.topPerformers?.map((tp: any, rank: number) => (
                  <div
                    key={`${tp.admissionNo}-${rank}`}
                    className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-blue-900 text-white font-bold text-[10px] flex items-center justify-center">
                        {rank + 1}
                      </span>
                      <div>
                        <span className="font-bold text-slate-900 block">{tp.name}</span>
                        <span className="text-[11px] text-slate-500 font-mono">Adm: {tp.admissionNo}</span>
                      </div>
                    </div>
                    <span className="font-extrabold text-blue-900 text-sm">
                      {tp.percentage}%
                    </span>
                  </div>
                ))}
                {(!exams.topPerformers || exams.topPerformers.length === 0) && (
                  <div className="py-6 text-center text-slate-400">
                    No examination results recorded for selected parameters.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Class-wise Examination Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-bold text-xs text-slate-900 uppercase tracking-wider bg-slate-50/50">
              Class-Wise Examination Results
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                  <tr>
                    <th className="p-3">Class</th>
                    <th className="p-3 text-right">Appeared</th>
                    <th className="p-3 text-right">Marks Logged</th>
                    <th className="p-3 text-right">Passed</th>
                    <th className="p-3 text-right">Failed</th>
                    <th className="p-3 text-right font-extrabold text-blue-900">Pass %</th>
                    <th className="p-3 text-right">Class Average</th>
                    <th className="p-3 text-right">Highest %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {exams.classWise?.map((c: any) => (
                    <tr key={c.classId} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">{c.className}</td>
                      <td className="p-3 text-right text-slate-600">{c.studentsAppeared}</td>
                      <td className="p-3 text-right text-slate-600 font-mono">{c.marksRecorded}</td>
                      <td className="p-3 text-right font-semibold text-emerald-700">{c.passed}</td>
                      <td className="p-3 text-right font-semibold text-rose-700">{c.failed}</td>
                      <td className="p-3 text-right font-bold text-blue-900">{c.passPercentage}%</td>
                      <td className="p-3 text-right font-medium">{c.averagePercentage}%</td>
                      <td className="p-3 text-right font-bold text-amber-700">{c.highestPercentage}%</td>
                    </tr>
                  ))}
                  {(!exams.classWise || exams.classWise.length === 0) && (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">
                        No marks logged for current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Subject-wise Examination Table */}
          {exams.subjectWise && exams.subjectWise.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 font-bold text-xs text-slate-900 uppercase tracking-wider bg-slate-50/50">
                Subject-Wise Performance Analysis
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                    <tr>
                      <th className="p-3">Subject Name</th>
                      <th className="p-3 text-right">Students</th>
                      <th className="p-3 text-right">Passed</th>
                      <th className="p-3 text-right">Failed</th>
                      <th className="p-3 text-right">Pass %</th>
                      <th className="p-3 text-right">Average Marks</th>
                      <th className="p-3 text-right">Highest Marks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {exams.subjectWise.map((s: any, idx: number) => (
                      <tr key={`${s.subjectId || s.subjectName}-${idx}`} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900">{s.subjectName}</td>
                        <td className="p-3 text-right text-slate-600">{s.studentsAppeared}</td>
                        <td className="p-3 text-right font-semibold text-emerald-700">{s.passed}</td>
                        <td className="p-3 text-right font-semibold text-rose-700">{s.failed}</td>
                        <td className="p-3 text-right font-bold text-blue-900">{s.passPercentage}%</td>
                        <td className="p-3 text-right">{s.averageMarks}</td>
                        <td className="p-3 text-right font-bold text-slate-900">{s.highestMarks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          PRINT ONLY SIGNATURE FOOTER (Formal School Verification Blocks)
          ========================================================================= */}
      <div className="hidden print:block pt-12 mt-12 border-t border-slate-300">
        <div className="grid grid-cols-3 gap-8 text-center text-xs">
          <div className="border-t border-slate-900 pt-2 font-bold text-slate-800">
            Prepared By (MIS Office)
          </div>
          <div className="border-t border-slate-900 pt-2 font-bold text-slate-800">
            Accounts & Examination In-Charge
          </div>
          <div className="border-t border-slate-900 pt-2 font-bold text-slate-800">
            Principal / Head of Institution
            <p className="text-[10px] font-normal text-slate-500 mt-1">Official School Seal & Signature</p>
          </div>
        </div>
        <div className="text-center text-[10px] text-slate-500 mt-6">
          This document is an authentic certified institutional MIS report generated from the school management system of RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR.
        </div>
      </div>
    </div>
  );
};
