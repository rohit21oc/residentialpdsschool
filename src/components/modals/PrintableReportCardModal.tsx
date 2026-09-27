import React, { useEffect } from 'react';
import { Download, Printer, X, GraduationCap } from 'lucide-react';
import { SchoolSettings, Student } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { calculateEvaluation, getGradeRemark, getPromotionalStatus } from '../../utils/grading';

interface PrintableReportCardModalProps {
  student: Student | null;
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
  examId?: string;
}

export const PrintableReportCardModal: React.FC<PrintableReportCardModalProps> = ({
  student,
  isOpen,
  onClose,
  settings,
  examId,
}) => {
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('report-card-modal-active');
      return () => {
        document.body.classList.remove('report-card-modal-active');
      };
    }
  }, [isOpen]);

  if (!isOpen || !student) return null;

  const exams = api.getExams();
  const examIdToUse = examId || exams[0]?.id || '';
  const currentExam = exams.find((e) => e.id === examIdToUse) || exams[0];
  const marks = examIdToUse
    ? api.getExamMarks(examIdToUse).filter((m) => m.studentId === student.id)
    : [];
  const attendance = api.getStudentAttendanceSummary(student.id);

  const hasMarks = marks.length > 0;
  const totalMax = marks.reduce((acc, m) => acc + m.maxMarks, 0);
  const totalObtained = marks.reduce((acc, m) => acc + m.marksObtained, 0);
  const overallEval = totalMax > 0
    ? calculateEvaluation(totalObtained, totalMax)
    : { grade: 'N/A', gradePoint: 0, status: 'N/A', percentage: 0, remark: 'No marks recorded' };
  const promoStatus = totalMax > 0
    ? getPromotionalStatus(totalObtained, totalMax)
    : { statusText: 'PENDING EVALUATION', badgeText: 'PENDING', remark: 'Evaluation pending' };
  const percentage = overallEval.percentage.toFixed(1);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="report-card-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl my-6 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0">
        {/* Modal Controls (Hidden in Print) */}
        <div className="px-6 py-3 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="text-xs font-bold">
            Official Examination Report Card Preview
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Report Card Sheet */}
        <div className="overflow-x-auto p-4 sm:p-8 font-serif text-slate-900 bg-white">
          <div className="min-w-[620px] print:min-w-0">
            {/* School Header */}
            <div className="text-center border-b-2 border-slate-900 pb-4 mb-4">
            <div className="flex items-center justify-center gap-4 mb-2">
              {getSchoolLogoSrc(settings.schoolLogo) ? (
                <img
                  src={getSchoolLogoSrc(settings.schoolLogo)}
                  alt={settings.schoolName}
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-contain border border-slate-300 p-0"
                  referrerPolicy="no-referrer"
                  onError={handleLogoError}
                />
              ) : (
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-blue-900 text-amber-300 flex items-center justify-center border border-slate-300 shrink-0">
                  <GraduationCap className="w-10 h-10 text-amber-400" />
                </div>
              )}
              <div>
                <h2 className="text-xl font-bold uppercase tracking-wide text-slate-900">
                  {settings.schoolName}
                </h2>
                <p className="text-xs font-sans text-slate-600">
                  {settings.schoolAddress}
                </p>
                <p className="text-[11px] font-sans font-semibold text-slate-700">
                  Affiliated to {settings.affiliatedBoard || 'BSEB'} (CBSE Pattern of Education) • Affiliation Code: {settings.affiliationCode || settings.affiliationNumber || '10030206405'} • School Code: {settings.schoolCode}
                </p>
              </div>
            </div>
            <div className="inline-block border border-slate-900 px-4 py-1 mt-1 text-xs font-bold uppercase tracking-widest bg-slate-100 font-sans">
              Continuous & Comprehensive Evaluation Report Card • Academic Session {settings.currentAcademicSession}
            </div>
          </div>

          {/* Student Particulars */}
          <div className="flex items-center gap-4 border border-slate-300 p-4 mb-6 bg-slate-50/50">
            {student.photo && fileUploadService.getFileUrl(student.photo) ? (
              <img
                src={fileUploadService.getFileUrl(student.photo)}
                alt={student.name}
                className="w-20 h-24 rounded-md object-cover border border-slate-300 shadow-2xs shrink-0 bg-white"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-20 h-24 rounded-md bg-slate-200 text-slate-700 font-bold text-xl flex items-center justify-center border border-slate-300 shrink-0">
                {student.name.charAt(0)}
              </div>
            )}
            <div className="grid grid-cols-2 gap-y-2 gap-x-6 text-xs font-sans flex-1">
              <div>
                <span className="text-slate-500">Student Name:</span>{' '}
                <strong className="text-slate-900 uppercase">{student.name}</strong>
              </div>
              <div>
                <span className="text-slate-500">Class & Section:</span>{' '}
                <strong className="text-slate-900">{student.className} - {student.section}</strong>
              </div>
              <div>
                <span className="text-slate-500">Admission No:</span>{' '}
                <strong className="text-slate-900 font-mono">{student.admissionNumber}</strong>
              </div>
              <div>
                <span className="text-slate-500">Roll No:</span>{' '}
                <strong className="text-slate-900 font-mono">{student.rollNumber}</strong>
              </div>
              <div>
                <span className="text-slate-500">Registration No:</span>{' '}
                <strong className="text-slate-900 font-mono">{student.registrationNumber}</strong>
              </div>
              <div>
                <span className="text-slate-500">Date of Birth:</span>{' '}
                <strong className="text-slate-900">{student.dob}</strong>
              </div>
              <div>
                <span className="text-slate-500">Parent/Guardian:</span>{' '}
                <strong className="text-slate-900">{student.parentName}</strong>
              </div>
              <div>
                <span className="text-slate-500">Attendance:</span>{' '}
                <strong className="text-emerald-700">{attendance.percentage}%</strong>
              </div>
            </div>
          </div>

          {/* Scholastic Marks Table */}
          <h4 className="text-xs font-bold font-sans uppercase tracking-wider mb-2 text-slate-800">
            Part 1: Scholastic Assessment ({currentExam?.title || currentExam?.name || 'Academic Assessment'})
          </h4>
          <table className="w-full text-left border-collapse border border-slate-900 text-xs mb-6 font-sans">
            <thead>
              <tr className="bg-slate-200 border-b border-slate-900 text-slate-900">
                <th className="border border-slate-900 p-2">Subject Name</th>
                <th className="border border-slate-900 p-2 text-center">Max Marks</th>
                <th className="border border-slate-900 p-2 text-center">Marks Obtained</th>
                <th className="border border-slate-900 p-2 text-center">Grade</th>
                <th className="border border-slate-900 p-2 text-center">Performance</th>
              </tr>
            </thead>
            <tbody>
              {marks.length > 0 ? (
                marks.map((m) => {
                  const evalRes = calculateEvaluation(m.marksObtained, m.maxMarks);
                  const isPass = evalRes.status === 'PASS';
                  return (
                    <tr key={m.id} className="border-b border-slate-300">
                      <td className="border border-slate-900 p-2 font-semibold">{m.subjectName}</td>
                      <td className="border border-slate-900 p-2 text-center">{m.maxMarks}</td>
                      <td className="border border-slate-900 p-2 text-center font-bold">{m.marksObtained}</td>
                      <td className={`border border-slate-900 p-2 text-center font-bold ${isPass ? 'text-blue-900' : 'text-red-700'}`}>
                        {evalRes.grade}
                      </td>
                      <td className="border border-slate-900 p-2 text-center text-slate-700">
                        {evalRes.remark}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500 font-sans">
                    No examination marks recorded for this student in this examination.
                  </td>
                </tr>
              )}
              <tr className="bg-slate-100 font-bold border-t-2 border-slate-900">
                <td className="border border-slate-900 p-2">Grand Total / Overall</td>
                <td className="border border-slate-900 p-2 text-center">{totalMax}</td>
                <td className="border border-slate-900 p-2 text-center text-slate-900">{totalObtained}</td>
                <td className={`border border-slate-900 p-2 text-center font-bold ${overallEval.status === 'PASS' ? 'text-emerald-800' : 'text-red-700'}`}>
                  {overallEval.grade}
                </td>
                <td className={`border border-slate-900 p-2 text-center font-bold ${overallEval.status === 'PASS' ? 'text-emerald-800' : 'text-red-700'}`}>
                  {percentage}% ({overallEval.status})
                </td>
              </tr>
            </tbody>
          </table>

          {/* Remarks */}
          <div className="grid grid-cols-2 gap-4 text-xs font-sans mb-12">
            <div className="border border-slate-300 p-3 rounded">
              <span className="font-bold text-slate-700 block mb-1">Class Teacher's Remarks:</span>
              <p className="italic text-slate-800">
                {overallEval.status === 'PASS'
                  ? '"Displays exceptional analytical acumen, diligent class participation, and leadership qualities."'
                  : '"Essential repeat required. Student needs intensive remedial guidance and academic re-evaluation."'}
              </p>
            </div>
            <div className="border border-slate-300 p-3 rounded">
              <span className="font-bold text-slate-700 block mb-1">Principal's Observations & Promotional Status:</span>
              <p className="italic text-slate-800">
                {promoStatus.remark} ({promoStatus.badgeText})
              </p>
            </div>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-6 text-center text-xs font-sans pt-8 border-t border-slate-400">
            <div>
              <div className="h-10 border-b border-dashed border-slate-500 mx-8"></div>
              <span className="font-semibold block mt-2 text-slate-700">Class Teacher</span>
            </div>
            <div>
              <div className="h-10 border-b border-dashed border-slate-500 mx-8"></div>
              <span className="font-semibold block mt-2 text-slate-700">Parent / Guardian</span>
            </div>
            <div>
              <div className="h-10 border-b border-dashed border-slate-500 mx-8 flex items-center justify-center">
                {settings.principalSignature ? (
                  <img
                    src={fileUploadService.getFileUrl(settings.principalSignature)}
                    alt="Principal Signature"
                    className="max-h-9 max-w-[120px] object-contain"
                  />
                ) : null}
              </div>
              <span className="font-bold block mt-2 text-slate-900">{settings.principalName}</span>
              <span className="text-[10px] text-slate-500 block">Principal</span>
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
