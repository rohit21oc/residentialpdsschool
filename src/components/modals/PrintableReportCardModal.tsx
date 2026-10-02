import React, { useState, useEffect, useMemo } from 'react';
import { Download, Printer, X, GraduationCap, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { SchoolSettings, Student, Subject, Exam, ExamMark } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { calculateEvaluation, getPromotionalStatus } from '../../utils/grading';
import { exportReportCardToPdf, exportBulkReportCardsToPdf } from '../../utils/reportCardPdfExporter';

interface PrintableReportCardModalProps {
  student?: Student | null;
  students?: Student[];
  subjects?: Subject[];
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
  examId?: string;
  isBulk?: boolean;
}

export const PrintableReportCardModal: React.FC<PrintableReportCardModalProps> = ({
  student: initialStudent,
  students = [],
  subjects = [],
  isOpen,
  onClose,
  settings: initialSettings,
  examId,
  isBulk = false,
}) => {
  const [activeSettings, setActiveSettings] = useState<SchoolSettings>(() => initialSettings || api.getSettings());
  const [freshStudentsMap, setFreshStudentsMap] = useState<Map<string, Student>>(new Map());
  const [isLoadingFresh, setIsLoadingFresh] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Deduplicated list of applicable students
  const studentList = useMemo(() => {
    const list: Student[] = [];
    const seen = new Set<string>();

    const rawList = students && students.length > 0 ? students : initialStudent ? [initialStudent] : [];
    for (const s of rawList) {
      const key = s.id || s.admissionNumber;
      if (!seen.has(key)) {
        seen.add(key);
        // Use fresh student if available in fresh map
        const fresh = freshStudentsMap.get(s.id) || freshStudentsMap.get(s.admissionNumber) || s;
        list.push(fresh);
      }
    }
    return list;
  }, [students, initialStudent, freshStudentsMap]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'SINGLE' | 'ALL'>(isBulk && studentList.length > 1 ? 'ALL' : 'SINGLE');

  // Track modal active for print stylesheet isolation
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('report-card-modal-active');
      return () => {
        document.body.classList.remove('report-card-modal-active');
      };
    }
  }, [isOpen]);

  // Fetch the currently selected student's latest data from MongoDB through Student API
  useEffect(() => {
    let isMounted = true;
    if (isOpen) {
      setIsLoadingFresh(true);

      const targetStudents = students && students.length > 0 ? students : initialStudent ? [initialStudent] : [];
      const fetchPromises = targetStudents.slice(0, 10).map((st) => api.fetchStudentDirect(st.id));

      Promise.all(fetchPromises)
        .then((freshResults) => {
          if (!isMounted) return;
          const map = new Map<string, Student>();
          freshResults.forEach((fresh) => {
            if (fresh) {
              map.set(fresh.id, fresh);
              map.set(fresh.admissionNumber, fresh);
            }
          });
          setFreshStudentsMap(map);
        })
        .catch((err) => {
          console.warn('[ReportCardModal] Error syncing student data from MongoDB:', err);
        })
        .finally(() => {
          if (isMounted) setIsLoadingFresh(false);
        });

      // Also dynamically refresh school settings
      api
        .syncSettings()
        .then((freshSettings) => {
          if (isMounted && freshSettings) {
            setActiveSettings(freshSettings);
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [isOpen, initialStudent?.id, students]);

  // Sync index when student changes
  useEffect(() => {
    if (initialStudent && studentList.length > 0) {
      const idx = studentList.findIndex((s) => s.id === initialStudent.id);
      if (idx !== -1) {
        setCurrentIndex(idx);
      }
    }
  }, [initialStudent, studentList]);

  // Ensure viewMode is properly set when isBulk changes
  useEffect(() => {
    if (isBulk && studentList.length > 1) {
      setViewMode('ALL');
    } else {
      setViewMode('SINGLE');
    }
  }, [isBulk, studentList.length]);

  const currentStudent = studentList[currentIndex] || studentList[0];

  // Resolve exam
  const exams = api.getExams();
  const examIdToUse = examId || exams[0]?.id || '';
  const currentExam = exams.find((e) => e.id === examIdToUse) || exams[0];

  // Load marks for the exam from memory and sync fresh from server
  const [allExamMarks, setAllExamMarks] = useState<ExamMark[]>(() =>
    examIdToUse ? api.getExamMarks(examIdToUse) : []
  );

  useEffect(() => {
    if (examIdToUse) {
      setAllExamMarks(api.getExamMarks(examIdToUse));
      api.fetchExamMarks(examIdToUse).then((fresh) => {
        if (Array.isArray(fresh) && fresh.length > 0) {
          setAllExamMarks(fresh);
        }
      });
    }
  }, [examIdToUse]);

  const [, setSubjectsRevision] = useState(0);

  // Pre-fetch class subjects for all student classes
  useEffect(() => {
    const classIds = Array.from(new Set(studentList.map((s) => s.classId).filter(Boolean))) as string[];
    if (classIds.length > 0) {
      Promise.all(classIds.map((cid: string) => api.fetchClassSubjects(cid)))
        .then(() => {
          setSubjectsRevision((prev) => prev + 1);
        })
        .catch(() => {});
    }
  }, [studentList]);

  if (!isOpen || studentList.length === 0) return null;

  // Print action
  const handlePrint = () => {
    window.print();
  };

  // Helper: Get strictly active subjects assigned to a student's class
  const getStudentClassSubjects = (st: Student): Subject[] => {
    if (!st.classId) return [];

    // Prioritize explicitly passed subjects if matching student's class
    if (subjects && subjects.length > 0) {
      const matched = subjects.filter(
        (s) =>
          (s.status || 'ACTIVE') === 'ACTIVE' &&
          Array.isArray(s.classIds) &&
          s.classIds.includes(st.classId)
      );
      if (matched.length > 0) {
        const seen = new Set<string>();
        const list: Subject[] = [];
        for (const sub of matched) {
          if (!seen.has(sub.id)) {
            seen.add(sub.id);
            list.push(sub);
          }
        }
        return list;
      }
    }

    const apiSubs = api.getActiveSubjects(st.classId);
    const seen = new Set<string>();
    const list: Subject[] = [];
    for (const sub of apiSubs) {
      if (
        (sub.status || 'ACTIVE') === 'ACTIVE' &&
        Array.isArray(sub.classIds) &&
        sub.classIds.includes(st.classId) &&
        !seen.has(sub.id)
      ) {
        seen.add(sub.id);
        list.push(sub);
      }
    }
    return list;
  };

  // Helper: Compute student marks & evaluation
  const getStudentEvaluationData = (st: Student) => {
    const classSubs = getStudentClassSubjects(st);
    const stMarks = allExamMarks.filter((m) => m.studentId === st.id);

    const subjectsRows = classSubs.map((sub) => {
      const markEntry = stMarks.find((m) => m.subjectId === sub.id);
      const maxMarks = markEntry?.maxMarks || sub.maxMarks || 100;
      const isRecorded = Boolean(markEntry);
      const isAbsent = markEntry?.isAbsent || false;
      const marksObtained = isRecorded ? (isAbsent ? 0 : markEntry?.marksObtained || 0) : null;
      const evalRes = marksObtained !== null ? calculateEvaluation(marksObtained, maxMarks) : null;

      return {
        subject: sub,
        isRecorded,
        isAbsent,
        maxMarks,
        marksObtained,
        grade: evalRes?.grade || '—',
        gradePoint: evalRes?.gradePoint || 0,
        status: evalRes?.status || 'N/A',
        remark: isAbsent ? 'Absent' : evalRes?.remark || 'Pending',
      };
    });

    const recordedRows = subjectsRows.filter((r) => r.isRecorded);
    const totalMax = recordedRows.reduce((acc, r) => acc + r.maxMarks, 0);
    const totalObtained = recordedRows.reduce((acc, r) => acc + (r.isAbsent ? 0 : r.marksObtained || 0), 0);
    const overallEval =
      totalMax > 0
        ? calculateEvaluation(totalObtained, totalMax)
        : { grade: 'N/A', gradePoint: 0, status: 'N/A' as const, percentage: 0, remark: 'No marks recorded' };
    const promoStatus =
      totalMax > 0
        ? getPromotionalStatus(totalObtained, totalMax)
        : { statusText: 'PENDING EVALUATION', badgeText: 'PENDING', remark: 'Evaluation pending' };

    const attendance = api.getStudentAttendanceSummary(st.id);

    return {
      classSubs,
      subjectsRows,
      hasMarks: recordedRows.length > 0,
      totalMax,
      totalObtained,
      overallEval,
      promoStatus,
      percentage: overallEval.percentage.toFixed(1),
      attendance,
    };
  };

  // High-Resolution PDF Download Action
  const handleDownload = async () => {
    setIsExportingPdf(true);
    try {
      if (viewMode === 'ALL' && studentList.length > 1) {
        await exportBulkReportCardsToPdf({
          settings: activeSettings,
          exam: currentExam,
          students: studentList,
          marksList: allExamMarks,
          getStudentSubjects: getStudentClassSubjects,
          getStudentAttendance: (id) => api.getStudentAttendanceSummary(id),
        });
      } else {
        await exportReportCardToPdf({
          settings: activeSettings,
          exam: currentExam,
          student: currentStudent,
          subjects: getStudentClassSubjects(currentStudent),
          marksList: allExamMarks,
          attendancePercentage: api.getStudentAttendanceSummary(currentStudent.id)?.percentage || 100,
        });
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Single Card Renderer
  const renderSingleReportCard = (st: Student) => {
    const data = getStudentEvaluationData(st);
    const examTitle = currentExam?.name || currentExam?.title || 'Academic Assessment';
    const session = currentExam?.academicSession || st.academicSession || activeSettings.currentAcademicSession || '2026-2027';
    const father = st.fatherName || st.parentName || 'Father';
    const mother = st.motherName || 'Verified Mother';
    const regNo = st.registrationNumber || `PDS${st.admissionNumber}`;

    return (
      <div
        key={st.id}
        className="report-card-page bg-white p-4 sm:p-8 font-serif text-slate-900 border border-slate-300 rounded-xl shadow-xs mb-6 print:mb-0 print:border-slate-900 print:shadow-none print:p-6 print:break-after-page print:rounded-none"
      >
        {/* School Header */}
        <div className="text-center border-b-2 border-slate-900 pb-4 mb-4">
          <div className="flex items-center justify-center gap-4 mb-2">
            {getSchoolLogoSrc(activeSettings.schoolLogo) ? (
              <img
                src={getSchoolLogoSrc(activeSettings.schoolLogo)}
                alt={activeSettings.schoolName}
                className="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-lg border border-slate-200"
                referrerPolicy="no-referrer"
                onError={handleLogoError}
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg bg-blue-900 text-amber-300 flex items-center justify-center border border-slate-300 shrink-0">
                <GraduationCap className="w-8 h-8 text-amber-400" />
              </div>
            )}
            <div>
              <h2 className="text-lg sm:text-xl font-bold uppercase tracking-wide text-slate-950 font-serif">
                {activeSettings.schoolName}
              </h2>
              <p className="text-xs font-sans text-slate-600">{activeSettings.schoolAddress}</p>
              <p className="text-[11px] font-sans font-semibold text-slate-700">
                Affiliated to {activeSettings.affiliatedBoard || 'CBSE'} • Affiliation Code: {activeSettings.affiliationCode || activeSettings.affiliationNumber || '10030206405'} • School Code: {activeSettings.schoolCode || 'PDS-7821'}
              </p>
            </div>
          </div>
          <div className="inline-block border border-slate-900 px-4 py-1 mt-1 text-xs font-bold uppercase tracking-widest bg-slate-50 font-sans">
            Official Examination Marksheet • Academic Session {session}
          </div>
        </div>

        {/* Student Demographic Matrix */}
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 border border-slate-300 p-3 sm:p-4 mb-5 bg-slate-50/60 rounded-lg">
          {st.photo && fileUploadService.getFileUrl(st.photo) ? (
            <img
              src={fileUploadService.getFileUrl(st.photo)}
              alt={st.name}
              className="w-18 h-22 sm:w-20 sm:h-24 rounded-md object-cover border border-slate-300 shadow-2xs shrink-0 bg-white"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-18 h-22 sm:w-20 sm:h-24 rounded-md bg-slate-200 text-slate-700 font-bold text-xl flex items-center justify-center border border-slate-300 shrink-0">
              {st.name.charAt(0)}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-6 text-xs font-sans flex-1 w-full">
            <div>
              <span className="text-slate-500">Student Name:</span>{' '}
              <strong className="text-slate-950 uppercase font-bold">{st.name}</strong>
            </div>
            <div>
              <span className="text-slate-500">Class & Section:</span>{' '}
              <strong className="text-slate-950">{st.className || 'Class'} - {st.section || 'A'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Admission No:</span>{' '}
              <strong className="text-slate-950 font-mono font-bold">{st.admissionNumber}</strong>
            </div>
            <div>
              <span className="text-slate-500">Roll No:</span>{' '}
              <strong className="text-slate-950 font-mono">{st.rollNumber || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Registration No:</span>{' '}
              <strong className="text-slate-950 font-mono">{regNo}</strong>
            </div>
            <div>
              <span className="text-slate-500">Date of Birth:</span>{' '}
              <strong className="text-slate-950">{st.dob || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Gender:</span>{' '}
              <strong className="text-slate-950">{st.gender || 'MALE'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Father&apos;s Name:</span>{' '}
              <strong className="text-slate-950">{father}</strong>
            </div>
            <div>
              <span className="text-slate-500">Mother&apos;s Name:</span>{' '}
              <strong className="text-slate-950">{mother}</strong>
            </div>
            <div>
              <span className="text-slate-500">Attendance:</span>{' '}
              <strong className="text-emerald-700 font-bold">{data.attendance.percentage}%</strong>
            </div>
          </div>
        </div>

        {/* Scholastic Marks Table */}
        <h4 className="text-xs font-bold font-sans uppercase tracking-wider mb-2 text-slate-800">
          Scholastic Performance ({examTitle})
        </h4>
        <div className="overflow-x-auto mb-5">
          <table className="w-full text-left border-collapse border border-slate-900 text-xs font-sans">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-900 text-slate-900">
                <th className="border border-slate-900 p-2">Subject</th>
                <th className="border border-slate-900 p-2 text-center w-24">Max Marks</th>
                <th className="border border-slate-900 p-2 text-center w-28">Marks Obtained</th>
                <th className="border border-slate-900 p-2 text-center w-20">Grade</th>
                <th className="border border-slate-900 p-2 text-center w-28">Performance</th>
              </tr>
            </thead>
            <tbody>
              {data.subjectsRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="border border-slate-900 p-6 text-center text-slate-500 italic">
                    No subjects assigned
                  </td>
                </tr>
              ) : (
                data.subjectsRows.map((row) => {
                  const isPass = row.status === 'PASS';
                  return (
                    <tr key={row.subject.id} className="border-b border-slate-300">
                      <td className="border border-slate-900 p-2 font-semibold text-slate-900">
                        {row.subject.name}
                      </td>
                      <td className="border border-slate-900 p-2 text-center text-slate-700">
                        {row.maxMarks}
                      </td>
                      <td className="border border-slate-900 p-2 text-center font-bold text-slate-900">
                        {row.isRecorded ? (
                          row.isAbsent ? (
                            <span className="text-red-600 font-bold">AB</span>
                          ) : (
                            row.marksObtained
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className={`border border-slate-900 p-2 text-center font-bold ${isPass ? 'text-blue-900' : 'text-red-700'}`}>
                        {row.grade}
                      </td>
                      <td className="border border-slate-900 p-2 text-center text-slate-700">
                        {row.remark}
                      </td>
                    </tr>
                  );
                })
              )}
              <tr className="bg-slate-100 font-bold border-t-2 border-slate-900">
                <td className="border border-slate-900 p-2 uppercase">Grand Total / Overall</td>
                <td className="border border-slate-900 p-2 text-center">{data.totalMax}</td>
                <td className="border border-slate-900 p-2 text-center text-slate-900">{data.totalObtained}</td>
                <td className={`border border-slate-900 p-2 text-center font-bold ${data.overallEval.status === 'PASS' ? 'text-emerald-800' : 'text-red-700'}`}>
                  {data.overallEval.grade}
                </td>
                <td className={`border border-slate-900 p-2 text-center font-bold ${data.overallEval.status === 'PASS' ? 'text-emerald-800' : 'text-red-700'}`}>
                  {data.percentage}% ({data.overallEval.status})
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Remarks Section */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-sans mb-6">
          <div className="border border-slate-300 p-2.5 rounded bg-slate-50/40">
            <span className="font-bold text-slate-700 block mb-1">Class Teacher&apos;s Remarks:</span>
            <p className="italic text-slate-800 text-[11px]">
              {data.overallEval.status === 'PASS'
                ? '"Displays commendable academic diligence, active class participation, and disciplined conduct."'
                : '"Essential repeat required. Needs focused remedial guidance and academic re-assessment."'}
            </p>
          </div>
          <div className="border border-slate-300 p-2.5 rounded bg-slate-50/40">
            <span className="font-bold text-slate-700 block mb-1">Promotional Status & Remarks:</span>
            <p className="italic text-slate-800 text-[11px]">
              {data.promoStatus.remark} ({data.promoStatus.badgeText})
            </p>
          </div>
        </div>

        {/* Signatures */}
        <div className="grid grid-cols-3 gap-4 text-center text-xs font-sans pt-4 border-t border-slate-400">
          <div>
            <div className="h-9 border-b border-dashed border-slate-500 mx-4 sm:mx-8"></div>
            <span className="font-semibold block mt-1.5 text-slate-700">Class Teacher</span>
          </div>
          <div>
            <div className="h-9 border-b border-dashed border-slate-500 mx-4 sm:mx-8"></div>
            <span className="font-semibold block mt-1.5 text-slate-700">Parent / Guardian</span>
          </div>
          <div>
            <div className="h-9 border-b border-dashed border-slate-500 mx-4 sm:mx-8 flex items-center justify-center">
              {activeSettings.principalSignature ? (
                <img
                  src={fileUploadService.getFileUrl(activeSettings.principalSignature)}
                  alt="Principal Signature"
                  className="max-h-8 max-w-[120px] object-contain"
                />
              ) : null}
            </div>
            <span className="font-bold block mt-1.5 text-slate-900">{activeSettings.principalName || 'Principal'}</span>
            <span className="text-[10px] text-slate-500 block">Principal / Head of School</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="report-card-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl my-2 sm:my-4 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0">
        
        {/* ========================================================================= */}
        {/* RESPONSIVE HEADER TOOLBAR */}
        {/* ========================================================================= */}
        <div className="bg-slate-950 text-white shrink-0 sticky top-0 z-30 print:hidden border-b border-slate-800">
          {/* Top Row: Title, Mode Tabs, Student Navigation & Close */}
          <div className="px-3.5 sm:px-6 py-2.5 flex items-center justify-between border-b border-slate-800/80 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-white truncate">
                {studentList.length > 1 ? `Marksheets (${studentList.length})` : 'Examination Marksheet'}
              </h3>
              {isLoadingFresh && (
                <span className="inline-flex items-center gap-1 text-[10px] text-blue-300 font-normal">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Syncing MongoDB...
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Student Pagination in Single View */}
              {viewMode === 'SINGLE' && studentList.length > 1 && (
                <div className="flex items-center gap-1 bg-slate-900 rounded-lg p-0.5 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                    disabled={currentIndex === 0}
                    className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    title="Previous Student"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-mono px-1 text-slate-300 font-bold">
                    {currentIndex + 1} / {studentList.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((prev) => Math.min(studentList.length - 1, prev + 1))}
                    disabled={currentIndex === studentList.length - 1}
                    className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    title="Next Student"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Close Button */}
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Bottom Row: View Mode Switcher + Action Buttons */}
          <div className="px-3.5 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 bg-slate-900/90">
            {studentList.length > 1 ? (
              <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('SINGLE')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    viewMode === 'SINGLE' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Preview Single
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('ALL')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    viewMode === 'ALL' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  All Cards ({studentList.length})
                </button>
              </div>
            ) : (
              <div className="text-xs text-slate-300 truncate">
                {currentStudent.name} • Adm: <span className="font-mono font-bold text-amber-300">{currentStudent.admissionNumber}</span>
              </div>
            )}

            {/* Actions: Download | Print | Close */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownload}
                disabled={isExportingPdf}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
                title="Download High-Resolution PDF"
              >
                {isExportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-blue-400" />
                )}
                <span>{isExportingPdf ? 'Exporting...' : 'Download'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                title="Print Clean A4 Report Card"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold hidden sm:flex items-center gap-1 transition-colors"
                title="Close"
              >
                <span>Close</span>
              </button>
            </div>
          </div>
        </div>

        {/* Printable View Container */}
        <div className="overflow-y-auto max-h-[82vh] p-3 sm:p-6 bg-slate-100 print:bg-white print:p-0 print:overflow-visible print:max-h-none">
          {viewMode === 'ALL' ? (
            <div className="space-y-6 print:space-y-0">
              {studentList.map((st) => renderSingleReportCard(st))}
            </div>
          ) : (
            <div>{renderSingleReportCard(currentStudent)}</div>
          )}
        </div>

      </div>
    </div>
  );
};
