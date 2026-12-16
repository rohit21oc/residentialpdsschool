import React, { useState, useMemo, useDeferredValue, useEffect } from 'react';
import { lazyNamed, preloadWhenIdle, useEverOpened, SectionSpinner } from '../../utils/lazyComponent';
import {
  Download,
  Eye,
  FileCheck,
  Filter,
  PlusCircle,
  Printer,
  QrCode,
  Search,
  SlidersHorizontal,
  UserPlus,
  Edit3,
  Trash2,
  RotateCcw,
  Users,
  UserCheck,
  UserX,
  Sparkles,
  Award,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  X,
  Check,
  CheckCircle2,
  Loader2,
  FileText,
  Calendar,
  ArrowLeft,
  ShieldAlert,
  GraduationCap,
} from 'lucide-react';
import { AcademicClass, CertificateType, SchoolSettings, Student, StudentStatus, UserRole } from '../../types';
import { api } from '../../services/api';
import { authService } from '../../services/authService';
import { hasPermission } from '../../utils/rbac';
import { fileUploadService } from '../../services/fileUploadService';
import { downloadBlankForm } from '../../utils/blankFormsPdf';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { navigate } from '../../services/routerService';
import { classSectionOptions } from '../../utils/classSections';
import { countStudents, sameSession } from '../../utils/academicSession';
import { StudentStatusBadge, statusBadgeClass } from '../students/StudentStatusBadge';
import type { StatusChangeResult } from '../students/StudentStatusChangeModal';
import { ALLOWED_TRANSITIONS, STATUS_LABELS, countByStatus, normalizeStatus, statusOf } from '../../utils/studentStatus';
import { statusAccessFor } from '../../utils/studentStatusAccess';

// Heavy, on-demand screens and dialogs: downloaded the first time they are opened.
const StudentAdmissionView = lazyNamed(() => import('./StudentAdmissionView'), 'StudentAdmissionView', <SectionSpinner />);
const StudentAdmissionModal = lazyNamed(() => import('../modals/StudentAdmissionModal'), 'StudentAdmissionModal');
const StudentEditModal = lazyNamed(() => import('../modals/StudentEditModal'), 'StudentEditModal');
const StudentProfileView = lazyNamed(() => import('./StudentProfileView'), 'StudentProfileView', <SectionSpinner />);
const PrintableReportCardModal = lazyNamed(() => import('../modals/PrintableReportCardModal'), 'PrintableReportCardModal');
const PrintableIdCardModal = lazyNamed(() => import('../modals/PrintableIdCardModal'), 'PrintableIdCardModal');
const PrintableCertificateModal = lazyNamed(() => import('../modals/PrintableCertificateModal'), 'PrintableCertificateModal');
const PrintableAdmissionLetterModal = lazyNamed(() => import('../modals/PrintableAdmissionLetterModal'), 'PrintableAdmissionLetterModal');
const ParentStudentsView = lazyNamed(() => import('../parent/ParentStudentsView'), 'ParentStudentsView', <SectionSpinner />);
const PromoteClassModal = lazyNamed(() => import('../modals/PromoteClassModal'), 'PromoteClassModal');
const ReorganizeRollNumbersModal = lazyNamed(() => import('../modals/ReorganizeRollNumbersModal'), 'ReorganizeRollNumbersModal');
const StudentStatusChangeModal = lazyNamed(() => import('../students/StudentStatusChangeModal'), 'StudentStatusChangeModal');
const StatusRequestsModal = lazyNamed(() => import('../students/StatusRequestsModal'), 'StatusRequestsModal');
// The two screens opened most often from the list are fetched in the background once the list is up.
preloadWhenIdle(StudentProfileView, StudentEditModal);

interface StudentsViewProps {
  userRole: UserRole;
  currentUser?: any;
  settings: SchoolSettings;
  subTab?: string;
  onTabChange?: (subTab?: string) => void;
  onNavigate?: (module: string) => void;
}

const PAGE_SIZES = [20, 40, 50, 100];
/** Other-session notice closed in this page load (a refresh shows it again). */
let sessionNoticeClosed = false;

export const StudentsView: React.FC<StudentsViewProps> = ({
  userRole,
  currentUser: propUser,
  settings,
  subTab,
  onTabChange,
  onNavigate,
}) => {
  const currentUser = propUser || authService.getCurrentUser() || authService.getStoredUser();

  if (userRole === 'PARENT') {
    return (
      <ParentStudentsView
        currentUser={currentUser}
        settings={settings}
        onNavigate={onNavigate}
      />
    );
  }

  const isTeacher = userRole === 'TEACHER';
  const isParent = userRole === 'PARENT';
  const canAdmitStudents = !isTeacher && !isParent && ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ADMIN'].includes(userRole);
  const canEditStudents = !isTeacher && !isParent && (hasPermission(currentUser, 'students.edit') || ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN'].includes(userRole));
  const statusAccess = statusAccessFor(currentUser);
  const canDeleteStudents = !isTeacher && !isParent && (hasPermission(currentUser, 'students.delete') || ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN'].includes(userRole));
  const canViewReportCard = hasPermission(currentUser, 'reports.view') || hasPermission(currentUser, 'documents.view');

  const [students, setStudents] = useState<Student[]>(() => api.getStudents());
  // api.getClasses() returns a new array each call; without useMemo every click re-ran all the
  // class / count / filter calculations below (the page felt slow with ~700 students).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const classes = useMemo(() => api.getClasses(), [students]);

  // Teacher assigned classes & subjects state
  const [assignedClassesData, setAssignedClassesData] = useState<{
    allAccess: boolean;
    classes: { classId: string; className: string; sections: string[] }[];
  }>({
    allAccess: !isTeacher,
    classes: [],
  });
  const [assignedSubjects, setAssignedSubjects] = useState<{ id: string; name: string }[]>([]);
  const [detailedAssignments, setDetailedAssignments] = useState<{
    classId: string;
    className: string;
    section: string;
    isClassTeacher: boolean;
    subjects: { id: string; name: string }[];
  }[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClass, setSelectedClass] = useState('ALL');
  const [selectedSection, setSelectedSection] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedYear, setSelectedYear] = useState('ALL');
  // "Show them" on the other-session notice: list only active students saved in another session.
  const [sessionIssueOnly, setSessionIssueOnly] = useState(false);
  const [movingSession, setMovingSession] = useState(false);
  // The other-session notice can be closed; it comes back after a page refresh.
  const [sessionNoticeHidden, setSessionNoticeHidden] = useState(sessionNoticeClosed);
  // Pagination: render one page of rows (rendering all ~700 rows with photos made the page slow to open).
  const [pageSize, setPageSize] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('students_page_size'));
      return PAGE_SIZES.includes(v) ? v : 20;
    } catch {
      return 20;
    }
  });
  const [page, setPage] = useState(1);

  // Load the list from the server when the page opens (for every role). Until it arrives the table
  // shows a loading state, not "no students found".
  const [listLoadState, setListLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const loadStudentList = React.useCallback(() => {
    setListLoadState('loading');
    api.loadStudentsFromServer().then(({ ok, students: list }) => {
      setStudents([...list]);
      setListLoadState(ok ? 'ready' : 'error');
    });
  }, []);
  React.useEffect(() => {
    loadStudentList();
  }, [loadStudentList]);

  React.useEffect(() => {
    if (isTeacher) {
      api.getTeacherAuthorizedAssignments().then((res) => {
        setAssignedClassesData({
          allAccess: res.allAccess,
          classes: res.classes,
        });
        setAssignedSubjects(res.subjects);
        setDetailedAssignments(res.detailedAssignments);
      });
    }
  }, [isTeacher]);

  // Real-time synchronization listener for Students & Academic Sessions
  useRealtimeListener(['STUDENT', 'SESSION'], () => {
    const updated = api.getStudents();
    setStudents([...updated]);
  });

  // Scoped students list strictly authorized for current teacher
  const teacherScopedStudents = useMemo(() => {
    if (!isTeacher || assignedClassesData.allAccess) {
      return students;
    }
    const assignedIds = new Set(assignedClassesData.classes.map((c) => c.classId.toLowerCase()));
    const assignedNames = new Set(assignedClassesData.classes.map((c) => c.className.toLowerCase()));
    return students.filter((s) => {
      const sCId = (s.classId || '').toLowerCase();
      const sCName = (s.className || '').toLowerCase();
      const matchClass = (sCId && assignedIds.has(sCId)) || (sCName && assignedNames.has(sCName)) || (sCId && assignedNames.has(sCId));
      if (!matchClass) return false;
      const matchedCls = assignedClassesData.classes.find(
        (ac) => ac.classId.toLowerCase() === sCId || ac.className.toLowerCase() === sCName || ac.className.toLowerCase() === sCId
      );
      if (matchedCls) {
        return matchedCls.sections.some((sec) => sec.toUpperCase() === (s.section || 'A').toUpperCase());
      }
      return true;
    });
  }, [students, isTeacher, assignedClassesData]);

  // Available classes for dropdown
  const availableClasses = useMemo(() => {
    const active = classes.filter((c) => (c.status || 'ACTIVE') === 'ACTIVE');
    if (!isTeacher || assignedClassesData.allAccess) {
      return active;
    }
    const assignedIds = new Set(assignedClassesData.classes.map((c) => c.classId.toLowerCase()));
    const assignedNames = new Set(assignedClassesData.classes.map((c) => c.className.toLowerCase()));
    return active.filter(
      (c) => assignedIds.has(c.id.toLowerCase()) || assignedNames.has(c.name.toLowerCase())
    );
  }, [classes, isTeacher, assignedClassesData]);

  // Available subjects for dropdown
  const availableSubjects = useMemo(() => {
    if (isTeacher && !assignedClassesData.allAccess) {
      if (selectedClass !== 'ALL') {
        const targetCls = selectedClass.toLowerCase();
        const subsForCls = new Map<string, string>();
        detailedAssignments.forEach((a) => {
          if (a.className.toLowerCase() === targetCls || a.classId.toLowerCase() === targetCls) {
            a.subjects.forEach((s) => subsForCls.set(s.id, s.name));
          }
        });
        if (subsForCls.size > 0) {
          return Array.from(subsForCls.entries()).map(([id, name]) => ({ id, name }));
        }
      }
      return assignedSubjects;
    }
    return api.getSubjects().filter((s) => (s.status || 'ACTIVE') === 'ACTIVE').map((s) => ({ id: s.id, name: s.name }));
  }, [isTeacher, assignedClassesData, assignedSubjects, selectedClass, detailedAssignments]);

  // Available sections for chosen class
  const availableSections = useMemo(() => {
    if (isTeacher && !assignedClassesData.allAccess) {
      if (selectedClass !== 'ALL') {
        const matched = assignedClassesData.classes.find(
          (c) => c.className.toLowerCase() === selectedClass.toLowerCase() || c.classId.toLowerCase() === selectedClass.toLowerCase()
        );
        if (matched) return matched.sections;
      }
      const allSecs = new Set<string>();
      assignedClassesData.classes.forEach((c) => c.sections.forEach((s) => allSecs.add(s)));
      return Array.from(allSecs);
    }
    if (selectedClass !== 'ALL') {
      const cls = classes.find((c) => c.name.toLowerCase() === selectedClass.toLowerCase() || c.id.toLowerCase() === selectedClass.toLowerCase());
      const opts = classSectionOptions(cls);
      if (opts.length) return opts;
    }
    // All classes: every section that any class has (not a fixed A / B / C list).
    const all = new Set<string>();
    classes.forEach((c) => classSectionOptions(c).forEach((s) => all.add(s)));
    return all.size ? Array.from(all).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) : ['A'];
  }, [classes, isTeacher, assignedClassesData, selectedClass]);

  // Auto-reset section if it is no longer valid for the selected class
  React.useEffect(() => {
    if (selectedSection !== 'ALL' && !availableSections.includes(selectedSection)) {
      setSelectedSection('ALL');
    }
  }, [selectedClass, availableSections, selectedSection]);

  // Auto-reset subject if it is no longer valid for the selected class
  React.useEffect(() => {
    if (selectedSubject !== 'ALL' && !availableSubjects.some((s) => s.id === selectedSubject || s.name === selectedSubject)) {
      setSelectedSubject('ALL');
    }
  }, [selectedClass, availableSubjects, selectedSubject]);

  // Bulk Selection for ID Cards and other operations
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isBulkIdModalOpen, setIsBulkIdModalOpen] = useState(false);

  // Admission Full-Page View state
  const [isAdmissionOpen, setIsAdmissionOpen] = useState(() => !isTeacher && subTab === 'admission');
  // Open the admission form on its own address (/students/admission), so a reload or reopening the site
  // comes back to the form, with the auto-saved draft.
  const openAdmission = () => {
    setIsAdmissionOpen(true);
    if (onTabChange) onTabChange('admission');
    else navigate('/students/admission');
  };
  // Unfinished admission saved on this device (auto-saved by the admission form)
  const admissionDraft = React.useMemo(() => {
    try {
      const raw = localStorage.getItem('pds_student_admission_draft');
      if (!raw) return null;
      const d = JSON.parse(raw);
      const f = d?.formData || {};
      const name = f.name || [f.firstName, f.middleName, f.lastName].filter(Boolean).join(' ');
      return { name: name || 'New student', step: Number(d?.currentStep) || 1, savedAt: d?.savedAt as string | undefined };
    } catch {
      return null;
    }
    // re-read whenever the admission screen is closed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmissionOpen]);

  React.useEffect(() => {
    if (isTeacher) {
      setIsAdmissionOpen(false);
      return;
    }
    if (subTab === 'admission') {
      setIsAdmissionOpen(true);
    } else if (subTab === undefined && isAdmissionOpen) {
      // If user navigated away from admission subTab
      setIsAdmissionOpen(false);
    }
  }, [subTab, isTeacher]);
  const [studentToEdit, setStudentToEdit] = useState<Student | null>(null);
  const [selectedStudentForProfile, setSelectedStudentForProfile] = useState<Student | null>(null);
  const [selectedStudentForReport, setSelectedStudentForReport] = useState<Student | null>(null);
  const [selectedStudentForId, setSelectedStudentForId] = useState<Student | null>(null);
  const [certificateData, setCertificateData] = useState<{
    student: Student;
    type: CertificateType;
  } | null>(null);
  const [selectedStudentForLetter, setSelectedStudentForLetter] = useState<Student | null>(null);
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPromoteOpen, setIsPromoteOpen] = useState(false);
  const [isRollReorgOpen, setIsRollReorgOpen] = useState(false);
  // These dialogs' code downloads the first time they are opened, then they stay mounted as before.
  const promoteEverOpened = useEverOpened(isPromoteOpen);
  const rollReorgEverOpened = useEverOpened(isRollReorgOpen);
  const admissionEverOpened = useEverOpened(isAdmissionOpen);
  const canReorganizeRolls = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN'].includes(String(userRole));

  // Quick status dropdown menu per row
  const [activeStatusMenuId, setActiveStatusMenuId] = useState<string | null>(null);
  const [statusModal, setStatusModal] = useState<{ student: Student; mode: 'CHANGE' | 'READMIT'; initialStatus?: StudentStatus } | null>(null);
  const [isRequestsOpen, setIsRequestsOpen] = useState(false);
  const [pendingRequests, setPendingRequests] = useState(0);
  // Quick certificate dropdown menu per row
  const [activeCertMenuId, setActiveCertMenuId] = useState<string | null>(null);

  // Available academic sessions / admission years from data
  // Session filter options = the academic sessions set up in School Settings (newest first), not years
  // guessed from admission dates or whatever text a record holds. Sessions found on students but not set
  // up are listed after them so those students can still be found.
  const sessionKey = (name?: string | null) => {
    const m = String(name ?? '').match(/(\d{4})/);
    return m ? m[1] : String(name ?? '').trim().toLowerCase();
  };
  const sessionOptions = useMemo(() => {
    const setUp = api
      .getAcademicSessions()
      .map((x) => ({ name: x.name, startDate: x.startDate, endDate: x.endDate, current: x.status === 'ACTIVE' }))
      // Newest first by the session's own year (start dates can be entered wrongly).
      .sort((a, b) => sessionKey(b.name).localeCompare(sessionKey(a.name), 'en', { numeric: true }));
    const known = new Set(setUp.map((x) => sessionKey(x.name)));
    const extra = new Map<string, string>();
    teacherScopedStudents.forEach((st) => {
      const k = sessionKey(st.academicSession);
      if (st.academicSession && !known.has(k) && !extra.has(k)) extra.set(k, st.academicSession);
    });
    return { setUp, extra: Array.from(extra.values()).sort().reverse() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherScopedStudents, settings.currentAcademicSession]);

  // Count per status for the current session (same session rule as the cards below).
  const statusCounts = useMemo(() => {
    const currentSession = api.getActiveAcademicSession()?.name || settings.currentAcademicSession || '2026-2027';
    const inSession = teacherScopedStudents.filter((st) => !st.academicSession || sameSession(st.academicSession, currentSession));
    return countByStatus(inSession as any, new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherScopedStudents, settings.currentAcademicSession]);

  // Statistics calculation for the dashboard metrics
  const stats = useMemo(() => {
    // Same rule as the Dashboard: students of the current academic session. ACTIVE students saved
    // under another session are listed separately (before, they were counted here but not on the
    // Dashboard, so the two pages showed different numbers).
    const currentSession = api.getActiveAcademicSession()?.name || settings.currentAcademicSession || '2026-2027';
    const counts = countStudents(teacherScopedStudents, currentSession, api.getActiveAcademicSession()?.startDate);
    const { total, active, inactive, newlyAdmitted } = counts;

    // Class-wise count
    const classCountMap: Record<string, number> = {};
    // One pass: each student counted once for the class matching its id (or else its name).
    const byId = new Map(availableClasses.map((c) => [c.id, c.name] as const));
    const byName = new Map(availableClasses.map((c) => [c.name, c.name] as const));
    availableClasses.forEach((c) => (classCountMap[c.name] = 0));
    teacherScopedStudents.forEach((s) => {
      const name = ((s.classId && byId.get(s.classId)) || (s.className && byName.get(s.className))) as string | undefined;
      if (name) classCountMap[name]++;
    });

    // Section-wise count
    const sectionCountMap: Record<string, number> = { A: 0, B: 0, C: 0 };
    teacherScopedStudents.forEach((s) => {
      const sec = s.section || 'A';
      sectionCountMap[sec] = (sectionCountMap[sec] || 0) + 1;
    });

    return {
      total,
      active,
      inactive,
      newlyAdmitted,
      classCountMap,
      sectionCountMap,
      currentSession,
      otherSession: counts.otherSession,
      otherSessionIds: counts.otherSessionIds,
    };
  }, [teacherScopedStudents, availableClasses, settings.currentAcademicSession]);

  // Filter students
  // Typing stays smooth: the list is filtered with the deferred search text.
  const deferredSearch = useDeferredValue(searchTerm);
  const filteredStudents = useMemo(() => {
    const term = deferredSearch.toLowerCase().trim();
    const otherIds = sessionIssueOnly ? new Set(stats.otherSessionIds) : null;
    return teacherScopedStudents.filter((s) => {
      const matchesSearch =
        !term ||
        s.name.toLowerCase().includes(term) ||
        (s.admissionNumber && s.admissionNumber.includes(term)) ||
        (s.registrationNumber && s.registrationNumber.toLowerCase().includes(term)) ||
        (s.rollNumber && s.rollNumber.includes(term)) ||
        (s.parentPhone && s.parentPhone.includes(term)) ||
        (s.parentName && s.parentName.toLowerCase().includes(term)) ||
        (s.fatherMobile && s.fatherMobile.includes(term)) ||
        (s.mobile && s.mobile.includes(term));

      const matchesClass =
        selectedClass === 'ALL' ||
        s.className?.toLowerCase() === selectedClass.toLowerCase() ||
        s.classId?.toLowerCase() === selectedClass.toLowerCase();
      const matchesSection = selectedSection === 'ALL' || (s.section || 'A').toUpperCase() === selectedSection.toUpperCase();
      const matchesStatus = selectedStatus === 'ALL' || s.status === selectedStatus;
      const matchesYear =
        selectedYear === 'ALL' ||
        // Enrolled in that session ("2026-27" = "2026-2027"); a record without a session counts by its
        // admission date falling inside the session's dates.
        (s.academicSession
          ? sessionKey(s.academicSession) === sessionKey(selectedYear)
          : (() => {
              const ses = sessionOptions.setUp.find((x) => sessionKey(x.name) === sessionKey(selectedYear));
              const d = String(s.admissionDate || '').slice(0, 10);
              return !!ses?.startDate && !!ses?.endDate && d >= ses.startDate && d <= ses.endDate;
            })());

      let matchesSubject = true;
      if (selectedSubject !== 'ALL') {
        const targetSub = selectedSubject.trim().toLowerCase();
        if (isTeacher && detailedAssignments.length > 0) {
          const sCId = (s.classId || '').toLowerCase();
          const sCName = (s.className || '').toLowerCase();
          const sSec = (s.section || 'A').trim().toUpperCase();
          matchesSubject = detailedAssignments.some((a) => {
            const classMatch = a.classId.toLowerCase() === sCId || a.className.toLowerCase() === sCName || a.className.toLowerCase() === sCId;
            const secMatch = a.section.toUpperCase() === sSec;
            if (!classMatch || !secMatch) return false;
            if (a.isClassTeacher) return true;
            return a.subjects.some((sub) => sub.id.toLowerCase() === targetSub || sub.name.toLowerCase() === targetSub);
          });
        }
      }

      const matchesSessionIssue = !otherIds || otherIds.has(s.id);
      return matchesSearch && matchesClass && matchesSection && matchesStatus && matchesYear && matchesSubject && matchesSessionIssue;
    });
  }, [teacherScopedStudents, deferredSearch, selectedClass, selectedSection, selectedStatus, selectedYear, selectedSubject, isTeacher, detailedAssignments, sessionIssueOnly, stats, sessionOptions]);

  const pageCount = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pagedStudents = useMemo(() => filteredStudents.slice((safePage - 1) * pageSize, safePage * pageSize), [filteredStudents, safePage, pageSize]);
  // New search / filter → back to page 1.
  useEffect(() => {
    setPage(1);
  }, [deferredSearch, selectedClass, selectedSection, selectedStatus, selectedYear, selectedSubject, sessionIssueOnly]);
  const changePageSize = (n: number) => {
    setPageSize(n);
    setPage(1);
    try {
      localStorage.setItem('students_page_size', String(n));
    } catch {
      /* not saved */
    }
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedClass('ALL');
    setSelectedSection('ALL');
    setSelectedSubject('ALL');
    setSelectedStatus('ALL');
    setSelectedYear('ALL');
    setSessionIssueOnly(false);
  };

  const handleToggleSelectAll = () => {
    if (selectedStudentIds.length === filteredStudents.length && filteredStudents.length > 0) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(filteredStudents.map((s) => s.id));
    }
  };

  const handleToggleSelectStudent = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedStudentsList = useMemo(() => {
    return teacherScopedStudents.filter((s) => selectedStudentIds.includes(s.id));
  }, [teacherScopedStudents, selectedStudentIds]);

  const handleStudentAdmitted = (newStudent: Student) => {
    if (isTeacher || !canAdmitStudents) return;
    setStudents(api.getStudents());
    setSelectedStudentForProfile(newStudent);
  };

  const handleStudentUpdated = (updated: Student) => {
    if (isTeacher || !canEditStudents) return;
    setStudents(api.getStudents());
    if (selectedStudentForProfile?.id === updated.id) {
      setSelectedStudentForProfile(updated);
    }
    setToastMessage({
      type: 'success',
      text: `Student record for "${updated.name}" updated successfully.`,
    });
    setTimeout(() => setToastMessage(null), 4000);
  };

  /** Opens the confirmation form (reason, effective date, remarks, approval) for the chosen status. */
  const handleQuickStatusChange = (studentId: string, newStatus: StudentStatus | 'READMIT') => {
    if (isTeacher || !statusAccess.canChange) return;
    setActiveStatusMenuId(null);
    const target = students.find((x) => x.id === studentId);
    if (!target) return;
    setStatusModal(
      newStatus === 'READMIT'
        ? { student: target, mode: 'READMIT' }
        : { student: target, mode: 'CHANGE', initialStatus: newStatus }
    );
  };

  const handleStatusDone = (result: StatusChangeResult) => {
    setStatusModal(null);
    if (result.applied) setStudents(api.getStudents());
    const dues = result.fees && result.fees.unpaidBills > 0 ? ` ${result.fees.unpaidBills} unpaid bill(s) of ₹${result.fees.unpaidAmount.toLocaleString('en-IN')} remain on the account.` : '';
    setToastMessage({ type: 'success', text: `${result.message}${dues}` });
    setTimeout(() => setToastMessage(null), 6000);
    void refreshPending();
  };

  const refreshPending = async () => {
    if (isTeacher || isParent || !statusAccess.canView) return;
    const sum = await api.getStudentStatusSummary();
    if (sum) setPendingRequests(sum.pendingRequests);
  };
  useEffect(() => {
    void refreshPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDeleteConfirm = async () => {
    if (!studentToDelete || isTeacher || !canDeleteStudents) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const studentName = studentToDelete.name;
      await api.deleteStudentAsync(studentToDelete.id);
      setStudents(api.getStudents());
      setToastMessage({
        type: 'success',
        text: `Student record for "${studentName}" deleted successfully.`,
      });
      setTimeout(() => setToastMessage(null), 4000);
      setStudentToDelete(null);
    } catch (err: any) {
      console.error('[StudentsView] Delete student failed:', err);
      setDeleteError(err.message || 'Failed to delete student record from server.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCSV = () => {
    const headers = [
      'Admission No',
      'Roll No',
      'Registration No',
      'Student Name',
      'Class',
      'Section',
      'Gender',
      'DOB',
      'Blood Group',
      'Parent Name',
      'Parent Phone',
      'Academic Session',
      'Status',
    ];
    const rows = filteredStudents.map((s) => [
      s.admissionNumber,
      s.rollNumber,
      s.registrationNumber,
      `"${s.name}"`,
      s.className,
      s.section,
      s.gender,
      s.dob,
      s.bloodGroup,
      `"${s.parentName}"`,
      s.parentPhone,
      s.academicSession,
      s.status,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Students_Directory_${new Date().toISOString().substring(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getStatusBadge = (status?: StudentStatus) => statusBadgeClass(status);

  const isFiltered = searchTerm !== '' || selectedClass !== 'ALL' || selectedSection !== 'ALL' || selectedSubject !== 'ALL' || selectedStatus !== 'ALL' || selectedYear !== 'ALL';

  // Dedicated Full-Page Student Admission & Enrollment Screen
  if (isAdmissionOpen && canAdmitStudents && !isTeacher) {
    return (
      <StudentAdmissionView
        settings={settings}
        classes={classes}
        onBack={() => {
          setIsAdmissionOpen(false);
          if (onTabChange) {
            onTabChange(undefined);
          } else {
            navigate('/students');
          }
        }}
        onStudentAdmitted={(newSt) => {
          handleStudentAdmitted(newSt);
        }}
        onOpenProfile={(newSt) => {
          setIsAdmissionOpen(false);
          if (onTabChange) onTabChange(undefined);
          else navigate('/students');
          setSelectedStudentForProfile(newSt);
        }}
      />
    );
  }

  // Full-page Student Profile View when a student is selected
  if (selectedStudentForProfile) {
    const isAuthorizedForProfile = (() => {
      if (!isTeacher || assignedClassesData.allAccess) return true;
      const assignedIds = new Set(assignedClassesData.classes.map((c) => c.classId.toLowerCase()));
      const assignedNames = new Set(assignedClassesData.classes.map((c) => c.className.toLowerCase()));
      const sCId = (selectedStudentForProfile.classId || '').toLowerCase();
      const sCName = (selectedStudentForProfile.className || '').toLowerCase();
      const matchClass = (sCId && assignedIds.has(sCId)) || (sCName && assignedNames.has(sCName)) || (sCId && assignedNames.has(sCId));
      if (!matchClass) return false;
      const matchedCls = assignedClassesData.classes.find(
        (ac) => ac.classId.toLowerCase() === sCId || ac.className.toLowerCase() === sCName || ac.className.toLowerCase() === sCId
      );
      if (matchedCls) {
        return matchedCls.sections.some((sec) => sec.toUpperCase() === (selectedStudentForProfile.section || 'A').toUpperCase());
      }
      return true;
    })();

    if (!isAuthorizedForProfile) {
      return (
        <div className="bg-white rounded-2xl p-8 border border-slate-200 shadow-xs text-center max-w-lg mx-auto my-12 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7 text-rose-600" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Access Restricted</h3>
          <p className="text-xs text-slate-500">
            You are only authorized to view records of students enrolled in your assigned classes and sections.
          </p>
          <button
            onClick={() => setSelectedStudentForProfile(null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to My Students Roster</span>
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <StudentProfileView
          student={selectedStudentForProfile}
          settings={settings}
          onBack={() => setSelectedStudentForProfile(null)}
          onUpdate={handleStudentUpdated}
          onEdit={(st) => !isTeacher && canEditStudents && setStudentToEdit(st)}
          onOpenReportCard={(st) => canViewReportCard && setSelectedStudentForReport(st)}
          onOpenIdCard={(st) => setSelectedStudentForId(st)}
          onOpenCertificate={(st, type) => !isTeacher && setCertificateData({ student: st, type })}
          onSelectStudent={(st) => {
            if (isTeacher && !assignedClassesData.allAccess) {
              const assignedIds = new Set(assignedClassesData.classes.map((c) => c.classId.toLowerCase()));
              const assignedNames = new Set(assignedClassesData.classes.map((c) => c.className.toLowerCase()));
              const sCId = (st.classId || '').toLowerCase();
              const sCName = (st.className || '').toLowerCase();
              const matchClass = (sCId && assignedIds.has(sCId)) || (sCName && assignedNames.has(sCName)) || (sCId && assignedNames.has(sCId));
              let isAuth = matchClass;
              if (matchClass) {
                const matchedCls = assignedClassesData.classes.find(
                  (ac) => ac.classId.toLowerCase() === sCId || ac.className.toLowerCase() === sCName || ac.className.toLowerCase() === sCId
                );
                if (matchedCls) {
                  isAuth = matchedCls.sections.some((sec) => sec.toUpperCase() === (st.section || 'A').toUpperCase());
                }
              }
              if (!isAuth) {
                setToastMessage({
                  type: 'error',
                  text: `Access Denied: You are not assigned to teach ${st.name}'s class/section.`,
                });
                setTimeout(() => setToastMessage(null), 4000);
                return;
              }
            }
            setSelectedStudentForProfile(st);
          }}
          userRole={userRole}
          currentUser={currentUser}
        />

        {/* Modals triggerable from profile view */}
        {studentToEdit && !isTeacher && (
          <StudentEditModal
            isOpen={true}
            student={studentToEdit}
            classes={classes}
            onClose={() => setStudentToEdit(null)}
            onStudentUpdated={handleStudentUpdated}
          />
        )}

        {selectedStudentForReport && canViewReportCard && (
          <PrintableReportCardModal
            student={selectedStudentForReport}
            isOpen={true}
            onClose={() => setSelectedStudentForReport(null)}
            settings={settings}
          />
        )}

        {selectedStudentForId && (
          <PrintableIdCardModal
            student={selectedStudentForId}
            isOpen={true}
            onClose={() => setSelectedStudentForId(null)}
            settings={settings}
            onBackToProfile={() => setSelectedStudentForId(null)}
          />
        )}

        {certificateData && !isTeacher && (
          <PrintableCertificateModal
            student={certificateData.student}
            certType={certificateData.type}
            isOpen={true}
            onClose={() => setCertificateData(null)}
            settings={settings}
          />
        )}
      </div>
    );
  }

  // Row actions, shared by the desktop table and the phone cards.
  const renderStudentActions = (s: Student, touch: boolean) => {
    const iconBtn = touch ? 'inline-flex items-center justify-center w-10 h-10' : 'p-1.5';
    return (
                      <div className={`flex items-center gap-1 ${touch ? "flex-wrap justify-start" : "justify-end"}`}>
                        {/* View Profile */}
                        <button
                          onClick={() => setSelectedStudentForProfile(s)}
                          className={`${iconBtn} text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors`}
                          title="View Complete Student Profile"
                          aria-label="View Complete Student Profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {/* Edit Student (Admin only) */}
                        {canEditStudents && !isTeacher && (
                          <button
                            onClick={() => setStudentToEdit(s)}
                            className={`${iconBtn} text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-md transition-colors`}
                            title="Edit Student Information"
                          aria-label="Edit Student Information"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}

                        {/* ID Card (Authorized students) */}
                        <button
                          onClick={() => setSelectedStudentForId(s)}
                          className={`${iconBtn} text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors`}
                          title="Generate Student ID Card"
                          aria-label="Generate Student ID Card"
                        >
                          <QrCode className="w-4 h-4" />
                        </button>

                        {/* Admission Letter (Admin only) */}
                        {!isTeacher && (
                          <button
                            onClick={() => setSelectedStudentForLetter(s)}
                            className={`${iconBtn} text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors`}
                            title="Print Official Admission Letter & Fee Schedule"
                          aria-label="Print Official Admission Letter & Fee Schedule"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}

                        {/* Certificate Dropdown (Admin only) */}
                        {!isTeacher && (
                          <div className="relative inline-block">
                            <button
                              onClick={() => setActiveCertMenuId(activeCertMenuId === s.id ? null : s.id)}
                              className={`${iconBtn} text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors`}
                              title="Issue Official Certificate"
                          aria-label="Issue Official Certificate"
                            >
                              <Award className="w-4 h-4" />
                            </button>
                            {activeCertMenuId === s.id && (
                              <div className="absolute right-0 z-20 mt-1 w-48 bg-white rounded-lg shadow-xl border border-slate-200 p-1 text-left text-xs">
                                <span className="text-[10px] font-bold text-slate-400 px-2 py-1 block uppercase">
                                  Issue Certificate
                                </span>
                                <button
                                  onClick={() => {
                                    setCertificateData({ student: s, type: 'BONAFIDE' });
                                    setActiveCertMenuId(null);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-slate-100 font-medium text-slate-700"
                                >
                                  Bonafide Study Cert
                                </button>
                                <button
                                  onClick={() => {
                                    setCertificateData({ student: s, type: 'CHARACTER' });
                                    setActiveCertMenuId(null);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-slate-100 font-medium text-slate-700"
                                >
                                  Character Certificate
                                </button>
                                <button
                                  onClick={() => {
                                    setCertificateData({ student: s, type: 'TC' });
                                    setActiveCertMenuId(null);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-slate-100 font-medium text-slate-700 text-rose-700"
                                >
                                  Transfer Certificate (TC)
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Report Card (Only if permitted) */}
                        {canViewReportCard && (
                          <button
                            onClick={() => setSelectedStudentForReport(s)}
                            className={`${iconBtn} text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-md transition-colors`}
                            title="Generate Exam Report Card"
                          aria-label="Generate Exam Report Card"
                          >
                            <FileCheck className="w-4 h-4" />
                          </button>
                        )}

                        {/* Delete Student (Admin only) */}
                        {canDeleteStudents && !isTeacher && (
                          <button
                            onClick={() => setStudentToDelete(s)}
                            className={`${iconBtn} text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors`}
                            title="Delete Student Record"
                          aria-label="Delete Student Record"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Banner & Main Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-900 text-white flex items-center justify-center font-bold shadow-xs">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  {isTeacher ? 'My Students' : 'Student Management'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200">
                  {isTeacher ? `${filteredStudents.length} Assigned` : `${stats.total} enrolled in ${stats.currentSession}`}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                {isTeacher
                  ? 'Assigned Classes & Sections Roster • View-Only Academic Profile & Performance'
                  : 'Comprehensive student directory, academic enrollment, official documents & records'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
            title="Download CSV spreadsheet of current view"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>
          {!isTeacher && (
            <button
              type="button"
              onClick={() => { void downloadBlankForm('student', settings); }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              title="Download a blank A4 admission form (PDF) to print and fill by hand"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Admission Form (PDF)</span>
            </button>
          )}
          {canEditStudents && !isTeacher && (
            <button
              type="button"
              id="btn-promote-class"
              onClick={() => setIsPromoteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold transition-colors"
              title="Promote a whole class to the next class after the annual exam"
            >
              <GraduationCap className="w-4 h-4" />
              <span>Promote Class</span>
            </button>
          )}
          {canReorganizeRolls && (
            <button
              type="button"
              id="btn-reorganize-rolls"
              onClick={() => setIsRollReorgOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              title="Admin only: close gaps in roll numbers (preview first)"
            >
              <span>Reorganize Roll Numbers</span>
            </button>
          )}
          {canAdmitStudents && !isTeacher && (
            <button
              id="btn-admit-student"
              onClick={openAdmission}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>Admit Student</span>
            </button>
          )}
        </div>
      </div>

      {/* Unfinished admission (auto-saved draft) */}
      {canAdmitStudents && !isTeacher && admissionDraft && (
        <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="text-amber-900">
            <strong>Unfinished admission:</strong> {admissionDraft.name} • Step {admissionDraft.step} of 6
            {admissionDraft.savedAt
              ? ` • saved ${new Date(admissionDraft.savedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`
              : ''}
          </div>
          <button
            type="button"
            onClick={openAdmission}
            className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
          >
            Continue admission
          </button>
        </div>
      )}

      {/* Toast Notification Banner */}
      {statusModal && (
        <StudentStatusChangeModal
          student={statusModal.student}
          mode={statusModal.mode}
          initialStatus={statusModal.initialStatus}
          canApprove={statusAccess.canApprove}
          onClose={() => setStatusModal(null)}
          onDone={handleStatusDone}
        />
      )}
      {isRequestsOpen && (
        <StatusRequestsModal
          canApprove={statusAccess.canApprove}
          onClose={() => {
            setIsRequestsOpen(false);
            void refreshPending();
          }}
          onApplied={() => setStudents(api.getStudents())}
        />
      )}

      {toastMessage && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between text-xs font-semibold shadow-xs animate-in fade-in duration-200 ${
            toastMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className={`w-4 h-4 ${toastMessage.type === 'success' ? 'text-emerald-600' : 'text-rose-600'}`} />
            <span>{toastMessage.text}</span>
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Dashboard Metrics Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Total Students */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
              {isTeacher ? 'Assigned Students' : 'Total Students'}
            </span>
            <span className="text-2xl font-bold text-slate-900 mt-0.5 block">{stats.total}</span>
            <span className="text-[10px] text-slate-500">
              Session {stats.currentSession} · {availableClasses.length} {isTeacher ? 'assigned classes' : 'classes'}
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        {/* Active Students */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">Active Students</span>
            <span className="text-2xl font-bold text-emerald-800 mt-0.5 block">{stats.active}</span>
            <span className="text-[10px] text-emerald-600">
              {stats.total > 0 ? Math.round((stats.active / stats.total) * 100) : 0}% of this session's students
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        {/* Inactive Students */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">Inactive / On Leave</span>
            <span className="text-2xl font-bold text-slate-800 mt-0.5 block">{stats.inactive}</span>
            <span className="text-[10px] text-slate-500">Suspended / TC / Withdrawn</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center">
            <UserX className="w-5 h-5" />
          </div>
        </div>

        {/* Newly Admitted Students */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider block">Newly Admitted</span>
            <span className="text-2xl font-bold text-indigo-900 mt-0.5 block">{stats.newlyAdmitted}</span>
            <span className="text-[10px] text-indigo-600">Admitted in session {stats.currentSession}</span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Separate count per status (current session). Click a count to filter the list. */}
      {!isTeacher && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3 flex flex-wrap items-center gap-2" aria-label="Students by status">
          {(['ACTIVE', 'SUSPENDED', 'WITHDRAWN', 'INACTIVE', 'GRADUATED', 'TRANSFERRED'] as StudentStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setSelectedStatus(selectedStatus === st ? 'ALL' : st)}
              aria-pressed={selectedStatus === st}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-shadow ${statusBadgeClass(st)} ${selectedStatus === st ? 'ring-2 ring-blue-500' : 'hover:shadow-xs'}`}
            >
              <span className="uppercase tracking-wide">{STATUS_LABELS[st]}</span>
              <span className="text-sm tabular-nums">{statusCounts[st]}</span>
            </button>
          ))}
          {statusCounts.suspensionReviewDue > 0 && (
            <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              {statusCounts.suspensionReviewDue} suspension{statusCounts.suspensionReviewDue === 1 ? '' : 's'} past the review date
            </span>
          )}
          {statusAccess.canView && (
            <button
              type="button"
              onClick={() => setIsRequestsOpen(true)}
              className="ml-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              {statusAccess.canApprove ? 'Pending approvals' : 'My requests'}
              {pendingRequests > 0 && <span className="bg-amber-400 text-slate-900 rounded-full px-1.5 text-[10px]">{pendingRequests}</span>}
            </button>
          )}
        </div>
      )}

      {/* Active students saved under another academic session: not in the counts above or on the Dashboard */}
      {stats.otherSessionIds.length > 0 && !isTeacher && !sessionNoticeHidden && (
        <div className="relative rounded-xl border border-amber-300 bg-amber-50 p-4 pr-11 flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            onClick={() => {
              sessionNoticeClosed = true;
              setSessionNoticeHidden(true);
            }}
            className="absolute top-2 right-2 p-1.5 rounded-lg text-amber-800 hover:bg-amber-100"
            aria-label="Close this notice (it shows again after a refresh)"
            title="Close (shows again after a refresh)"
          >
            <X className="w-4 h-4" />
          </button>
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <div className="flex-1 text-sm text-amber-950">
            <b>{stats.otherSessionIds.length} active student{stats.otherSessionIds.length === 1 ? ' is' : 's are'} saved in another session</b> (
            {stats.otherSession.map((o) => `${o.session}: ${o.count}`).join(', ')}), so {stats.otherSessionIds.length === 1 ? 'it is' : 'they are'} not counted
            in session {stats.currentSession} here or on the Dashboard.
            <button
              type="button"
              onClick={() => {
                setSelectedStatus('ACTIVE');
                setSessionIssueOnly(true);
              }}
              className="ml-1 font-semibold underline"
            >
              Show {stats.otherSessionIds.length === 1 ? 'it' : 'them'}
            </button>
          </div>
          {['SUPER_ADMIN', 'SCHOOL_ADMIN'].includes(userRole) && (
            <button
              type="button"
              disabled={movingSession}
              onClick={async () => {
                if (!window.confirm(`Move ${stats.otherSessionIds.length} student(s) to session ${stats.currentSession}? Only their session is changed; class, fees and marks stay as they are.`)) return;
                setMovingSession(true);
                const r = await api.moveStudentsToCurrentSession(stats.otherSessionIds);
                setMovingSession(false);
                setSessionIssueOnly(false);
                setToastMessage({ type: r.success ? 'success' : 'error', text: r.success ? `${r.moved} student(s) moved to session ${r.session}.` : r.error || 'Could not move the students.' });
                setTimeout(() => setToastMessage(null), 5000);
                setStudents(api.getStudents());
              }}
              className="shrink-0 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-60"
            >
              {movingSession ? 'Moving…' : `Move to ${stats.currentSession}`}
            </button>
          )}
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-600" />
            <span className="text-xs font-bold text-slate-800">Search & Multi-Criteria Filters</span>
            {sessionIssueOnly && (
              <button
                type="button"
                onClick={() => setSessionIssueOnly(false)}
                className="ml-1 inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold px-2 py-0.5 hover:bg-amber-200"
              >
                Only students saved in another session <X className="w-3 h-3" />
              </button>
            )}
          </div>
          {isFiltered && (
            <button
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          {/* Search box */}
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search name, roll, adm no, phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
            />
          </div>

          {/* Class Filter */}
          <div>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-hidden font-medium"
            >
              <option value="ALL">All Authorized Classes</option>
              {availableClasses.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Section Filter */}
          <div>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-hidden font-medium"
            >
              <option value="ALL">All Authorized Sections</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>

          {/* Subject Filter */}
          <div>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-hidden font-medium"
            >
              <option value="ALL">All Authorized Subjects</option>
              {availableSubjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-hidden font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="WITHDRAWN">Withdrawn</option>
              <option value="INACTIVE">Inactive</option>
              <option value="GRADUATED">Graduated</option>
              <option value="TRANSFERRED">Transferred (TC)</option>
              <option value="ADMITTED">Admitted (next session)</option>
            </select>
          </div>

          {/* Admission Year / Session Filter */}
          <div>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Academic session"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-hidden font-medium"
            >
              <option value="ALL">All sessions</option>
              {sessionOptions.setUp.map((ses) => (
                <option key={ses.name} value={ses.name}>
                  Session {ses.name}
                  {ses.current ? ' (current)' : ''}
                </option>
              ))}
              {sessionOptions.extra.length > 0 && (
                <optgroup label="Not set up in School Settings">
                  {sessionOptions.extra.map((name) => (
                    <option key={name} value={name}>
                      Session {name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Bulk Action Bar if students are selected */}
      {selectedStudentIds.length > 0 && (
        <div className="bg-slate-900 text-white p-3.5 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-3 shadow-md">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-xs text-white">
              {selectedStudentIds.length}
            </div>
            <div>
              <span className="font-bold text-xs text-white">
                {selectedStudentIds.length} Student{selectedStudentIds.length > 1 ? 's' : ''} Selected
              </span>
              <p className="text-[11px] text-slate-400">
                Generate high-HD printable ID cards with dynamic QR codes
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsBulkIdModalOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <span>Generate Bulk ID Cards ({selectedStudentIds.length})</span>
            </button>
            <button
              onClick={() => setSelectedStudentIds([])}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
            >
              Clear Selection
            </button>
          </div>
        </div>
      )}

      {/* 2. Students Data Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Phone layout: one card per student (the table below is used on tablets and desktops) */}
        <ul className="md:hidden divide-y divide-slate-100" aria-label="Students">
          {filteredStudents.length > 0 ? (
            pagedStudents.map((s) => (
              <li key={`card-${s.id}`} className="p-4 space-y-2.5">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center overflow-hidden shrink-0 font-bold text-blue-900 text-sm">
                    {s.photo && fileUploadService.getFileUrl(s.photo) ? (
                      <img src={fileUploadService.getFileUrl(s.photo)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span>{s.name.charAt(0)}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setSelectedStudentForProfile(s)} className="text-left text-sm font-bold text-slate-900 hover:text-blue-700 break-words">
                      {s.name}
                    </button>
                    <div className="text-xs text-slate-600">
                      {s.className}{s.section ? ` – ${s.section}` : ''}{s.rollNumber ? ` • Roll ${s.rollNumber}` : ''}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-blue-900">{s.admissionNumber}</span>
                      <StudentStatusBadge status={s.status} title={s.status === 'SUSPENDED' && s.suspension?.endDate ? `Suspended until ${s.suspension.endDate}` : undefined} />
                    </div>
                    {(s.parentName || s.parentPhone) && (
                      <div className="mt-1 text-xs text-slate-600 break-words">
                        {s.parentName}{s.parentPhone ? (
                          <a href={`tel:${s.parentPhone}`} className="ml-1 font-mono text-slate-700">{s.parentPhone}</a>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
                {renderStudentActions(s, true)}
              </li>
            ))
          ) : (
            <li className="py-10 px-4 text-center text-sm text-slate-500" role={listLoadState === 'loading' ? 'status' : undefined}>
              {listLoadState === 'loading'
                ? 'Loading students…'
                : listLoadState === 'error' && students.length === 0
                ? 'Unable to load students. Please try again.'
                : students.length === 0
                ? 'No students have been admitted yet.'
                : 'No students found matching your criteria.'}
            </li>
          )}
        </ul>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="Select all students"
                    checked={
                      filteredStudents.length > 0 &&
                      selectedStudentIds.length === filteredStudents.length
                    }
                    onChange={handleToggleSelectAll}
                    className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                  />
                </th>
                <th className="py-3.5 px-4">Student Photo & Name</th>
                <th className="py-3.5 px-3">Roll No</th>
                <th className="py-3.5 px-3">Admission No</th>
                <th className="py-3.5 px-3">Class & Sec</th>
                <th className="py-3.5 px-3">Gender</th>
                <th className="py-3.5 px-3">Parent / Contact</th>
                <th className="py-3.5 px-3">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length > 0 ? (
                pagedStudents.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/90 transition-colors">
                    {/* Checkbox */}
                    <td className="py-3.5 px-3 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Select ${s.name}`}
                        checked={selectedStudentIds.includes(s.id)}
                        onChange={() => handleToggleSelectStudent(s.id)}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                      />
                    </td>

                    {/* Student Photo & Name */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center overflow-hidden shrink-0 shadow-2xs font-bold text-blue-900 text-sm">
                          {s.photo && fileUploadService.getFileUrl(s.photo) ? (
                            <img
                              loading="lazy"
                              decoding="async"
                              src={fileUploadService.getFileUrl(s.photo)}
                              alt={s.name}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.currentTarget as HTMLElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <span>{s.name.charAt(0)}</span>
                          )}
                        </div>
                        <div>
                          <span
                            onClick={() => setSelectedStudentForProfile(s)}
                            className="font-bold text-slate-900 hover:text-blue-700 cursor-pointer block text-xs"
                          >
                            {s.name}
                          </span>
                          <span className="text-[11px] text-slate-500 block">
                            DOB: {s.dob} • {s.bloodGroup}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            Reg: {s.registrationNumber}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Roll No */}
                    <td className="py-3.5 px-3 font-mono font-bold text-slate-900">
                      {s.rollNumber}
                    </td>

                    {/* Admission No (8 Digits) */}
                    <td className="py-3.5 px-3 font-mono font-bold text-blue-900">
                      <span className="bg-blue-50 border border-blue-200 px-2 py-0.5 rounded text-[11px]">
                        {s.admissionNumber}
                      </span>
                    </td>

                    {/* Class & Section */}
                    <td className="py-3.5 px-3 font-semibold text-slate-800">
                      <div>{s.className}</div>
                      <div className="text-[11px] text-slate-500 font-normal">Section {s.section}</div>
                    </td>

                    {/* Gender */}
                    <td className="py-3.5 px-3 font-medium text-slate-700">
                      {s.gender}
                    </td>

                    {/* Parent / Guardian & Contact */}
                    <td className="py-3.5 px-3 text-slate-800">
                      <div className="font-semibold truncate max-w-[130px]">{s.parentName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{s.parentPhone}</div>
                    </td>

                    {/* Status with inline quick status switcher */}
                    <td className="py-3.5 px-3 relative">
                      {isTeacher || !statusAccess.canChange ? (
                        <StudentStatusBadge status={s.status} title={s.status === 'SUSPENDED' && s.suspension?.endDate ? `Suspended until ${s.suspension.endDate}` : undefined} />
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setActiveStatusMenuId(activeStatusMenuId === s.id ? null : s.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase border transition-colors cursor-pointer ${getStatusBadge(s.status)}`}
                            title="Change status"
                          >
                            <span title={s.status === 'ADMITTED' ? `Admitted for ${s.academicSession}. Becomes ACTIVE when that session is activated.` : s.status === 'SUSPENDED' && s.suspension?.endDate ? `Suspended until ${s.suspension.endDate}` : undefined}>
                              {s.status === 'ADMITTED' ? `ADMITTED · ${s.academicSession}` : STATUS_LABELS[statusOf(s)]}
                            </span>
                            <ChevronDown className="w-3 h-3 opacity-60" />
                          </button>

                          {/* Opens the confirmation form: reason, effective date, remarks and approval */}
                          {activeStatusMenuId === s.id && (
                            <div className="absolute z-20 mt-1 w-48 bg-white rounded-lg shadow-xl border border-slate-200 p-1 text-left text-xs">
                              <span className="text-[10px] font-bold text-slate-400 px-2 py-1 block uppercase">Change Student Status</span>
                              {(ALLOWED_TRANSITIONS[statusOf(s)] || []).map((st) => (
                                <button
                                  key={st}
                                  onClick={() => handleQuickStatusChange(s.id, st as StudentStatus)}
                                  className="w-full text-left px-2.5 py-1.5 rounded flex items-center justify-between text-xs font-medium hover:bg-slate-100 text-slate-700"
                                >
                                  <span>{STATUS_LABELS[st]}</span>
                                </button>
                              ))}
                              {['WITHDRAWN', 'GRADUATED', 'TRANSFERRED', 'INACTIVE'].includes(statusOf(s)) && (
                                <button
                                  onClick={() => handleQuickStatusChange(s.id, 'READMIT')}
                                  className="w-full text-left px-2.5 py-1.5 rounded text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                                >
                                  Re-admit…
                                </button>
                              )}
                              {(ALLOWED_TRANSITIONS[statusOf(s)] || []).length === 0 && !['WITHDRAWN', 'GRADUATED', 'TRANSFERRED', 'INACTIVE'].includes(statusOf(s)) && (
                                <span className="block px-2.5 py-1.5 text-slate-400">No changes available</span>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-right">
                      {renderStudentActions(s, false)}
                    </td>
                  </tr>
                ))
              ) : listLoadState === 'loading' ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500 text-sm" role="status">
                    Loading students…
                  </td>
                </tr>
              ) : listLoadState === 'error' && students.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center" role="alert">
                    <p className="font-semibold text-slate-700 text-sm">Unable to load students. Please try again.</p>
                    <button
                      type="button"
                      onClick={loadStudentList}
                      className="mt-3 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100"
                    >
                      Try again
                    </button>
                  </td>
                </tr>
              ) : (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center">
                      <Users className="w-10 h-10 text-slate-300 mb-2" />
                      <p className="font-semibold text-slate-700 text-sm">{students.length === 0 ? 'No students have been admitted yet.' : 'No students found matching your criteria'}</p>
                      <p className="text-xs text-slate-400 mt-0.5">Try resetting search keywords or filter dropdowns.</p>
                      {isFiltered && (
                        <button
                          onClick={handleResetFilters}
                          className="mt-3 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-colors"
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer */}
        <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {filteredStudents.length > 0 ? (
              <>
                Showing <strong className="text-slate-800">{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredStudents.length)}</strong> of{' '}
                <strong className="text-slate-800">{filteredStudents.length}</strong>
                {filteredStudents.length !== students.length && <> (filtered from {students.length})</>} students
              </>
            ) : (
              <>No students to show</>
            )}
          </span>
          <nav className="flex flex-wrap items-center gap-2" aria-label="Students pages">
            <label className="flex items-center gap-1.5">
              <span>Rows</span>
              <select
                value={pageSize}
                onChange={(e) => changePageSize(Number(e.target.value))}
                className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-semibold text-slate-800"
                aria-label="Rows per page"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setPage(1)}
              disabled={safePage <= 1}
              className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              aria-label="First page"
            >
              «
            </button>
            <button
              type="button"
              onClick={() => setPage(safePage - 1)}
              disabled={safePage <= 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <span className="px-1 font-semibold text-slate-800 whitespace-nowrap">
              Page {safePage} of {pageCount}
            </span>
            <button
              type="button"
              onClick={() => setPage(safePage + 1)}
              disabled={safePage >= pageCount}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPage(pageCount)}
              disabled={safePage >= pageCount}
              className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Last page"
            >
              »
            </button>
          </nav>
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      {studentToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Student Record?</h3>
                <p className="text-xs text-slate-500">This permanently removes the student record. Students with fee payments, attendance or exam marks cannot be deleted — change their status to Withdrawn instead.</p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-700 space-y-1">
              <div>Name: <strong className="text-slate-900">{studentToDelete.name}</strong></div>
              <div>Admission Number: <strong className="font-mono text-blue-900">{studentToDelete.admissionNumber}</strong></div>
              <div>Class & Section: <strong className="text-slate-900">{studentToDelete.className}-{studentToDelete.section}</strong></div>
            </div>

            {deleteError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setStudentToDelete(null);
                  setDeleteError(null);
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Confirm Delete</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {canEditStudents && !isTeacher && promoteEverOpened && (
        <PromoteClassModal
          isOpen={isPromoteOpen}
          onClose={() => setIsPromoteOpen(false)}
          classes={classes}
          students={students}
          currentSession={settings.currentAcademicSession}
          initialClassId={selectedClass !== 'ALL' ? selectedClass : undefined}
          onPromoted={(message) => {
            loadStudentList();
            setToastMessage({ type: 'success', text: message });
          }}
        />
      )}
      {canReorganizeRolls && rollReorgEverOpened && (
        <ReorganizeRollNumbersModal
          isOpen={isRollReorgOpen}
          onClose={() => setIsRollReorgOpen(false)}
          classes={classes}
          currentSession={settings.currentAcademicSession}
          initialClassId={selectedClass !== 'ALL' ? selectedClass : undefined}
          onDone={(message) => {
            loadStudentList();
            setToastMessage({ type: 'success', text: message });
          }}
        />
      )}
      {/* 1. Admission Modal */}
      {!isTeacher && canAdmitStudents && admissionEverOpened && (
        <StudentAdmissionModal
          isOpen={isAdmissionOpen}
          onClose={() => setIsAdmissionOpen(false)}
          onStudentAdmitted={handleStudentAdmitted}
          classes={classes}
        />
      )}

      {/* 2. Edit Student Modal */}
      {studentToEdit && !isTeacher && canEditStudents && (
        <StudentEditModal
          isOpen={true}
          student={studentToEdit}
          classes={classes}
          onClose={() => setStudentToEdit(null)}
          onStudentUpdated={handleStudentUpdated}
        />
      )}

      {/* 3. Report Card Modal */}
      {selectedStudentForReport && canViewReportCard && (
        <PrintableReportCardModal
          student={selectedStudentForReport}
          isOpen={true}
          onClose={() => setSelectedStudentForReport(null)}
          settings={settings}
        />
      )}

      {/* 4. ID Card Modal (Single or Bulk) */}
      {(selectedStudentForId || isBulkIdModalOpen) && (
        <PrintableIdCardModal
          student={selectedStudentForId}
          students={isBulkIdModalOpen ? selectedStudentsList : undefined}
          isOpen={true}
          onClose={() => {
            setSelectedStudentForId(null);
            setIsBulkIdModalOpen(false);
          }}
          settings={settings}
        />
      )}

      {/* 5. Institutional Certificate Modal */}
      {certificateData && !isTeacher && (
        <PrintableCertificateModal
          student={certificateData.student}
          certType={certificateData.type}
          isOpen={true}
          onClose={() => setCertificateData(null)}
          settings={settings}
        />
      )}

      {/* 6. Official Admission Letter Modal */}
      {selectedStudentForLetter && !isTeacher && (
        <PrintableAdmissionLetterModal
          student={selectedStudentForLetter}
          isOpen={true}
          onClose={() => setSelectedStudentForLetter(null)}
          settings={settings}
        />
      )}
    </div>
  );
};
