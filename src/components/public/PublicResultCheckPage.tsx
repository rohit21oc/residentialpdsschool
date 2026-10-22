import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  GraduationCap,
  LogIn,
  Printer,
  Search,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Exam, ExamMark, SchoolSettings, Student, Subject } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { calculateEvaluation, getGradeRemark, getPromotionalStatus } from '../../utils/grading';
import { schoolIdentity } from '../../utils/schoolIdentity';

const RID = () => schoolIdentity(api.getSettings());

interface PublicResultCheckPageProps {
  settings: SchoolSettings;
  onBackToHome: () => void;
  onGoToLogin: () => void;
}

export const PublicResultCheckPage: React.FC<PublicResultCheckPageProps> = ({
  settings,
  onBackToHome,
  onGoToLogin,
}) => {
  const allRawExams = api.getExams();
  // Controlled visibility: Only exams where status !== 'DRAFT' and resultsStatus === 'PUBLISHED'
  const exams = allRawExams.filter((e) => e.status !== 'DRAFT' && e.resultsStatus === 'PUBLISHED');
  const classes = api.getClasses().filter((c) => (c.status || 'ACTIVE') === 'ACTIVE');
  const subjects = api.getSubjects().filter((s) => (s.status || 'ACTIVE') === 'ACTIVE');

  const [academicSession, setAcademicSession] = useState(settings.currentAcademicSession || '2026-2027');
  const [selectedExamId, setSelectedExamId] = useState<string>(() => exams[0]?.id || '');
  const [selectedClassId, setSelectedClassId] = useState<string>(() => classes[0]?.id || '');
  const [queryId, setQueryId] = useState<string>('');
  const [dob, setDob] = useState<string>('');
  const [searchAttempted, setSearchAttempted] = useState(false);
  const [foundStudent, setFoundStudent] = useState<Student | null>(null);
  const [studentMarks, setStudentMarks] = useState<ExamMark[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const activeExam = exams.find((e) => e.id === selectedExamId) || exams[0];

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searching) return;
    setSearchAttempted(true);
    setErrorMessage(null);

    if (exams.length === 0 || !activeExam) {
      setErrorMessage('No published examination results are available for public verification at this time.');
      setFoundStudent(null);
      return;
    }

    const q = queryId.trim();
    if (!q) {
      setErrorMessage('Please enter an Admission Number or Roll Number.');
      setFoundStudent(null);
      return;
    }

    // One student and one published exam, looked up on the server.
    setSearching(true);
    const res = await api.lookupPublicResult({
      examId: activeExam.id,
      classId: selectedClassId || undefined,
      query: q,
      dob: dob || undefined,
    });
    setSearching(false);

    if (!res.ok) {
      setFoundStudent(null);
      setStudentMarks([]);
      setErrorMessage(
        res.status === 404
          ? `No published result was found matching "${queryId}". Please verify your official Admission Number (e.g. 64010001) or Roll Number.`
          : res.error
      );
      return;
    }

    setFoundStudent(res.student as Student);
    setStudentMarks(res.marks);
  };

  const calculateOverallStats = () => {
    if (studentMarks.length === 0) {
      return {
        total: 0,
        max: 0,
        pct: 0,
        grade: 'N/A',
        status: 'FAIL' as const,
        promoBadge: 'FAIL / ESSENTIAL REPEAT',
        isPass: false,
      };
    }
    const total = studentMarks.reduce((acc, m) => acc + m.marksObtained, 0);
    const max = studentMarks.reduce((acc, m) => acc + m.maxMarks, 0);
    const evalRes = calculateEvaluation(total, max);
    const promo = getPromotionalStatus(total, max);
    return {
      total,
      max,
      pct: evalRes.percentage,
      grade: evalRes.grade,
      status: evalRes.status,
      promoBadge: promo.badgeText,
      isPass: evalRes.status === 'PASS',
    };
  };

  const stats = calculateOverallStats();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans">
      {/* Top Notification / Branding Bar */}
      <div className="bg-slate-900 text-slate-300 py-2.5 px-4 text-xs border-b border-slate-800 print:hidden">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
              Official Examination Portal
            </span>
            {RID().affiliationNo && <span>Affiliation Code: <strong className="text-white">{RID().affiliationNo}</strong></span>}
          </div>
          <div className="flex items-center gap-4 text-xs font-medium">
            <span>Helpline: <strong className="text-white">95075 95491</strong></span>
            <button
              onClick={onGoToLogin}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Portal Login</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs print:hidden">
        <div className="max-w-6xl mx-auto px-4 min-h-[5rem] py-2 flex items-center justify-between">
          <button
            onClick={onBackToHome}
            className="flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-blue-600" />
            <span>Return to School Website</span>
          </button>

          <div className="flex items-center gap-3">
            {getSchoolLogoSrc(settings.schoolLogo) ? (
              <img
                src={getSchoolLogoSrc(settings.schoolLogo)}
                alt={settings.schoolName}
                className="w-16 h-16 sm:w-18 sm:h-18 rounded-xl object-contain bg-white border border-slate-200 shadow-xs shrink-0 p-0"
                referrerPolicy="no-referrer"
                onError={handleLogoError}
              />
            ) : (
              <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-xl bg-blue-900 text-amber-300 flex items-center justify-center shrink-0">
                <GraduationCap className="w-8 h-8 text-amber-400" />
              </div>
            )}
            <div className="text-right sm:text-left">
              <h1 className="text-sm sm:text-base font-black text-slate-900 leading-tight">
                {settings.schoolName}
              </h1>
              <p className="text-[11px] text-slate-500 font-medium">
                {RID().address}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Hero Banner */}
      <div className="bg-gradient-to-br from-blue-900 via-indigo-900 to-slate-900 text-white py-10 px-4 print:hidden">
        <div className="max-w-4xl mx-auto text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-blue-200 border border-white/15 text-xs font-semibold">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span>Official Examination Result Service</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Online Statement of Marks & Report Cards
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto leading-relaxed">
            Students and parents of RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR can verify and print their term examination marksheets by entering their credentials below.
          </p>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Search Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm mb-8 print:hidden">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 mb-5">
            <Search className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">Enter Examination & Student Details</h3>
          </div>

          <form onSubmit={handleSearch} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Session</label>
                <select
                  value={academicSession}
                  onChange={(e) => setAcademicSession(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="2026-2027">2026-2027 (Current)</option>
                  <option value="2025-2026">2025-2026</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Examination</label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Class</label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Admission Number / Roll Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={queryId}
                  onChange={(e) => setQueryId(e.target.value)}
                  placeholder="e.g. 64010001, 20260401, or Roll 1"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none font-medium"
                  required
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Tip: New admission numbers start with prefix 6401. Try <code className="bg-slate-100 px-1 py-0.5 rounded text-blue-600 font-bold">64010001</code> or <code className="bg-slate-100 px-1 py-0.5 rounded text-blue-600 font-bold">20260401</code>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth (Optional)</label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {errorMessage && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 mt-0.5 flex-shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500">
                {RID().affiliationNo ? <>School Affiliation Code: <strong className="text-slate-800">{RID().affiliationNo}</strong></> : null}
              </span>
              <button
                type="submit"
                disabled={searching}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-xs transition-colors flex items-center gap-2 shadow-sm"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{searching ? 'Checking…' : 'Check Marksheet'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Marksheet Output Card */}
        {foundStudent && (
          <div className="bg-white rounded-2xl border-2 border-slate-300 shadow-md p-6 sm:p-8 space-y-6 print:border-none print:shadow-none print:p-0">
            {/* Print Header Actions (Hidden in Print) */}
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 print:hidden">
              <div className="flex items-center gap-2 text-emerald-600 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Marksheet verified from central school examination records</span>
              </div>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 transition-colors shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Official Marksheet</span>
              </button>
            </div>

            {/* Official Institutional Marksheet Header */}
            <div className="text-center pb-4 border-b-2 border-slate-900">
              <div className="flex items-center justify-center mb-2">
                {getSchoolLogoSrc(settings.schoolLogo) ? (
                  <img
                    src={getSchoolLogoSrc(settings.schoolLogo)}
                    alt={settings.schoolName}
                    className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl object-contain bg-white p-0 shadow-sm border border-slate-200"
                    referrerPolicy="no-referrer"
                    onError={handleLogoError}
                  />
                ) : (
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-blue-900 text-amber-300 flex items-center justify-center shadow-sm border border-slate-200">
                    <GraduationCap className="w-12 h-12 text-amber-400" />
                  </div>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 uppercase">
                {settings.schoolName}
              </h2>
              <p className="text-xs font-semibold text-slate-700 mt-0.5">
                {RID().address}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-600 font-medium mt-1">
                {RID().affiliationNo && <span>Affiliation Code: <strong className="text-slate-900">{RID().affiliationNo}</strong></span>}
                <span>•</span>
                <span>School Code: <strong className="text-slate-900">{settings.schoolCode}</strong></span>
                <span>•</span>
                <span>Helpline: <strong className="text-slate-900">95075 95491</strong></span>
              </div>
              <div className="mt-3 inline-block px-4 py-1 rounded-full bg-slate-100 border border-slate-300 text-xs font-black uppercase tracking-wider text-slate-800">
                Official Statement of Marks — {activeExam?.name || 'Examination'} ({academicSession})
              </div>
            </div>

            {/* Student Biodata Table with Student Photo */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              {foundStudent.photo && fileUploadService.getFileUrl(foundStudent.photo) ? (
                <img
                  src={fileUploadService.getFileUrl(foundStudent.photo)}
                  alt={foundStudent.name}
                  className="w-20 h-24 rounded-lg object-cover border border-slate-300 shadow-2xs shrink-0 bg-white"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-20 h-24 rounded-lg bg-blue-100 text-blue-900 font-bold text-2xl flex items-center justify-center border border-blue-200 shrink-0">
                  {foundStudent.name.charAt(0)}
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs flex-1 w-full">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Student Name</span>
                  <span className="font-bold text-slate-900 text-sm">{foundStudent.name}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Admission No</span>
                  <span className="font-mono font-bold text-blue-900">{foundStudent.admissionNumber}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Class & Section</span>
                  <span className="font-bold text-slate-900">{foundStudent.className} - {foundStudent.section}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Roll Number</span>
                  <span className="font-mono font-bold text-slate-900">{foundStudent.rollNumber}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Father&apos;s Name</span>
                  <span className="font-medium text-slate-800">{foundStudent.fatherName || foundStudent.parentName || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Mother&apos;s Name</span>
                  <span className="font-medium text-slate-800">{foundStudent.motherName || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Date of Birth</span>
                  <span className="font-medium text-slate-800">{foundStudent.dob || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Registration No</span>
                  <span className="font-mono text-slate-700">{foundStudent.registrationNumber || 'N/A'}</span>
                </div>
              </div>
            </div>

            {/* Subject Marks Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border border-slate-300">
                <thead className="bg-slate-900 text-white font-bold uppercase text-[11px]">
                  <tr>
                    <th className="p-2.5 border border-slate-700">Code</th>
                    <th className="p-2.5 border border-slate-700">Subject Name</th>
                    <th className="p-2.5 text-center border border-slate-700">Max Marks</th>
                    <th className="p-2.5 text-center border border-slate-700">Marks Obtained</th>
                    <th className="p-2.5 text-center border border-slate-700">Grade</th>
                    <th className="p-2.5 border border-slate-700">Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium">
                  {studentMarks.length > 0 ? (
                    studentMarks.map((m, idx) => {
                      const subj = subjects.find((s) => s.id === m.subjectId);
                      return (
                        <tr key={m.id || idx} className="hover:bg-slate-50">
                          <td className="p-2.5 border border-slate-200 font-mono text-slate-500">
                            {subj?.code || `SUB-${idx + 1}`}
                          </td>
                          <td className="p-2.5 border border-slate-200 font-bold text-slate-900">
                            {subj?.name || 'Subject ' + (idx + 1)}
                          </td>
                          <td className="p-2.5 text-center border border-slate-200">{m.maxMarks}</td>
                          <td className="p-2.5 text-center border border-slate-200 font-bold text-slate-900">
                            {m.marksObtained}
                          </td>
                          <td className="p-2.5 text-center border border-slate-200">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[11px] font-mono border ${
                                m.status === 'FAIL' || m.grade === 'E/F'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-blue-50 text-blue-800 border-blue-200'
                              }`}
                            >
                              {m.grade}
                            </span>
                          </td>
                          <td className="p-2.5 border border-slate-200 text-slate-600">
                            {m.remark || getGradeRemark(m.grade)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-500 font-sans">
                        No examination marks recorded for this student in this examination.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="bg-slate-100 font-bold text-slate-900">
                  <tr>
                    <td colSpan={2} className="p-2.5 border border-slate-300 text-right">
                      Grand Total:
                    </td>
                    <td className="p-2.5 text-center border border-slate-300">{stats.max}</td>
                    <td className="p-2.5 text-center border border-slate-300 text-blue-900 text-sm">
                      {stats.total}
                    </td>
                    <td className={`p-2.5 text-center border border-slate-300 text-sm font-black ${stats.isPass ? 'text-blue-900' : 'text-red-700'}`}>
                      {stats.grade}
                    </td>
                    <td className={`p-2.5 border border-slate-300 uppercase font-black ${stats.isPass ? 'text-emerald-700' : 'text-red-700'}`}>
                      {stats.promoBadge}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Summary Statistics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Marks</span>
                <p className="text-base font-black text-slate-900">{stats.total} / {stats.max}</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-slate-400">Percentage</span>
                <p className={`text-base font-black ${stats.isPass ? 'text-blue-700' : 'text-red-700'}`}>{stats.pct}%</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-slate-400">Overall Grade</span>
                <p className={`text-base font-black ${stats.isPass ? 'text-slate-900' : 'text-red-700'}`}>{stats.grade}</p>
              </div>
              <div className={`p-3 rounded-xl border ${stats.isPass ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                <span className={`text-[10px] uppercase font-bold ${stats.isPass ? 'text-emerald-600' : 'text-red-600'}`}>Result Status</span>
                <p className={`text-base font-black ${stats.isPass ? 'text-emerald-800' : 'text-red-800'}`}>{stats.status}</p>
              </div>
            </div>

            {/* Official Signatures & Verification */}
            <div className="pt-8 grid grid-cols-2 sm:grid-cols-3 gap-6 text-center text-xs text-slate-600 border-t border-slate-200">
              <div>
                <div className="h-10 border-b border-dashed border-slate-400 mx-auto w-36"></div>
                <p className="mt-1.5 font-bold text-slate-800">Class Teacher</p>
              </div>
              <div>
                <div className="h-10 border-b border-dashed border-slate-400 mx-auto w-36 flex items-center justify-center text-[11px] font-mono text-slate-400 italic">
                  [Verified Seal]
                </div>
                <p className="mt-1.5 font-bold text-slate-800">Controller of Examinations</p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <div className="h-10 border-b border-dashed border-slate-400 mx-auto w-36 flex items-center justify-center text-[11px] font-mono text-blue-900 font-bold">
                  {settings.principalName}
                </div>
                <p className="mt-1.5 font-bold text-slate-800">Principal Signature</p>
              </div>
            </div>

            {/* Footer Disclaimer */}
            <p className="text-[11px] text-slate-400 text-center pt-2">
              {`Note: This is a computer-generated marksheet issued by ${RID().name}.${RID().affiliationNo ? ` Affiliation Code: ${RID().affiliationNo}.` : ''}${RID().phones[0] ? ` For verification, contact the school office at ${RID().phones[0]}.` : ''}`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
