import React, { useState, useEffect, useMemo } from 'react';
import { Download, Printer, X, GraduationCap, ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import { SchoolSettings, Student, Subject, Exam, ExamMark } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { calculateEvaluation, getPromotionalStatus } from '../../utils/grading';
import { downloadBulkMarksheets, downloadSingleMarksheet } from '../../utils/resultSheetGenerator';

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
  student,
  students = [],
  subjects = [],
  isOpen,
  onClose,
  settings,
  examId,
  isBulk = false,
}) => {
  // Deduplicated list of applicable students
  const studentList = useMemo(() => {
    if (students && students.length > 0) {
      const seen = new Set<string>();
      const list: Student[] = [];
      for (const s of students) {
        const key = s.id || s.admissionNumber;
        if (!seen.has(key)) {
          seen.add(key);
          list.push(s);
        }
      }
      return list;
    }
    return student ? [student] : [];
  }, [students, student]);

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

  // Sync index when student changes
  useEffect(() => {
    if (student && studentList.length > 0) {
      const idx = studentList.findIndex((s) => s.id === student.id);
      if (idx !== -1) {
        setCurrentIndex(idx);
      }
    }
  }, [student, studentList]);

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

  const [subjectsRevision, setSubjectsRevision] = useState(0);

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
    // Deduplicate by ID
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

    // Subject breakdown strictly for this student's class assigned subjects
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

  // Download action
  const handleDownload = () => {
    if (viewMode === 'ALL' && studentList.length > 1) {
      downloadBulkMarksheets({
        settings,
        exam: currentExam,
        students: studentList,
        marksList: allExamMarks,
        getStudentSubjects: getStudentClassSubjects,
        getStudentAttendance: (id) => api.getStudentAttendanceSummary(id),
      });
    } else {
      downloadSingleMarksheet({
        settings,
        exam: currentExam,
        student: currentStudent,
        subjects: getStudentClassSubjects(currentStudent),
        marksList: allExamMarks,
        attendancePercentage: api.getStudentAttendanceSummary(currentStudent.id)?.percentage || 100,
      });
    }
  };

  // Single Card Renderer
  const renderSingleReportCard = (st: Student) => {
    const data = getStudentEvaluationData(st);
    const examTitle = currentExam?.name || currentExam?.title || 'Academic Assessment';
    const session = currentExam?.academicSession || settings.currentAcademicSession || '2026-2027';

    return (
      <div
        key={st.id}
        className="report-card-page bg-white p-4 sm:p-8 font-serif text-slate-900 border border-slate-300 rounded-xl shadow-xs mb-8 print:mb-0 print:border-slate-900 print:shadow-none print:p-6 print:break-after-page print:rounded-none"
      >
        {/* School Header */}
        <div className="text-center border-b-2 border-slate-900 pb-4 mb-4">
          <div className="flex items-center justify-center gap-4 mb-2">
            {getSchoolLogoSrc(settings.schoolLogo) ? (
              <img
                src={getSchoolLogoSrc(settings.schoolLogo)}
                alt={settings.schoolName}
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
              <h2 className="text-lg sm:text-xl font-bold uppercase tracking-wide text-slate-900 font-serif">
                {settings.schoolName}
              </h2>
              <p className="text-xs font-sans text-slate-600">{settings.schoolAddress}</p>
              <p className="text-[11px] font-sans font-semibold text-slate-700">
                Affiliated to {settings.affiliatedBoard || 'CBSE'} • Affiliation Code: {settings.affiliationCode || settings.affiliationNumber || '10030206405'} • School Code: {settings.schoolCode || 'PDS-7821'}
              </p>
            </div>
          </div>
          <div className="inline-block border border-slate-900 px-4 py-1 mt-1 text-xs font-bold uppercase tracking-widest bg-slate-50 font-sans">
            Official Examination Marksheet • Academic Session {session}
          </div>
        </div>

        {/* Student Particulars */}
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
              <strong className="text-slate-900 uppercase">{st.name}</strong>
            </div>
            <div>
              <span className="text-slate-500">Class & Section:</span>{' '}
              <strong className="text-slate-900">{st.className || 'Class'} - {st.section || 'A'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Admission No:</span>{' '}
              <strong className="text-slate-900 font-mono">{st.admissionNumber}</strong>
            </div>
            <div>
              <span className="text-slate-500">Roll No:</span>{' '}
              <strong className="text-slate-900 font-mono">{st.rollNumber || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Registration No:</span>{' '}
              <strong className="text-slate-900 font-mono">{st.registrationNumber || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Date of Birth:</span>{' '}
              <strong className="text-slate-900">{st.dob || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Parent/Guardian:</span>{' '}
              <strong className="text-slate-900">{st.parentName || '—'}</strong>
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-sans mb-8">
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
              {settings.principalSignature ? (
                <img
                  src={fileUploadService.getFileUrl(settings.principalSignature)}
                  alt="Principal Signature"
                  className="max-h-8 max-w-[120px] object-contain"
                />
              ) : null}
            </div>
            <span className="font-bold block mt-1.5 text-slate-900">{settings.principalName || 'Principal'}</span>
            <span className="text-[10px] text-slate-500 block">Principal</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="report-card-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl my-4 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0">
        {/* Modal Controls (Hidden in Print) */}
        <div className="px-4 sm:px-6 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-bold uppercase tracking-wider">
              {studentList.length > 1 ? `Class Marksheets (${studentList.length} Students)` : 'Official Examination Marksheet'}
            </h3>
            {studentList.length > 1 && (
              <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('SINGLE')}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors ${
                    viewMode === 'SINGLE' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Preview Single
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('ALL')}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors ${
                    viewMode === 'ALL' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  All Marksheets ({studentList.length})
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Student Pagination in Single View */}
            {viewMode === 'SINGLE' && studentList.length > 1 && (
              <div className="flex items-center gap-1.5 mr-2">
                <button
                  type="button"
                  onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                  disabled={currentIndex === 0}
                  className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                  title="Previous student"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono px-1">
                  {currentIndex + 1} / {studentList.length}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentIndex((prev) => Math.min(studentList.length - 1, prev + 1))}
                  disabled={currentIndex === studentList.length - 1}
                  className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                  title="Next student"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Actions: Download | Print | Close */}
            <button
              type="button"
              onClick={handleDownload}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Download official report card document"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Print official report card (A4 layout)"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded transition-colors cursor-pointer"
              title="Close dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable View Container */}
        <div className="overflow-y-auto max-h-[85vh] p-3 sm:p-6 bg-slate-100 print:bg-white print:p-0 print:overflow-visible print:max-h-none">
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
