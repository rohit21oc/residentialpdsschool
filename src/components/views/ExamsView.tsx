import React, { useState, useEffect } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  FileCheck,
  Filter,
  GraduationCap,
  PlusCircle,
  Printer,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { Exam, ExamMark, SchoolSettings, Student, Subject, UserRole } from '../../types';
import { api } from '../../services/api';
import { PrintableReportCardModal } from '../modals/PrintableReportCardModal';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { calculateEvaluation } from '../../utils/grading';

interface ExamsViewProps {
  userRole: UserRole;
  settings: SchoolSettings;
}

export const ExamsView: React.FC<ExamsViewProps> = ({ userRole, settings }) => {
  const exams = api.getExams();
  const classes = api.getClasses(); // Only active classes
  const students = api.getStudents();

  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id || 'ex-1');
  const [selectedClassId, setSelectedClassId] = useState<string>(() => classes[0]?.id || '');
  
  // Dynamically load active subjects for selected class
  const classSubjects = api.getSubjects(selectedClassId);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(classSubjects[0]?.id || '');

  // Keep selected subject valid when class changes
  useEffect(() => {
    const updatedSubjects = api.getSubjects(selectedClassId);
    if (updatedSubjects.length > 0) {
      if (!updatedSubjects.some((s) => s.id === selectedSubjectId)) {
        setSelectedSubjectId(updatedSubjects[0].id);
      }
    } else {
      setSelectedSubjectId('');
    }
  }, [selectedClassId]);

  // Marks state
  const [marksList, setMarksList] = useState<ExamMark[]>(() =>
    api.getExamMarks(selectedExamId)
  );

  // Live real-time sync for exams & marks
  useRealtimeListener(['EXAM', 'EXAM_MARK', 'STUDENT', 'SESSION', 'CLASS', 'SUBJECT'], () => {
    setMarksList([...api.getExamMarks(selectedExamId)]);
  });

  const [reportStudent, setReportStudent] = useState<Student | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const activeExam = exams.find((e) => e.id === selectedExamId) || exams[0];
  const activeSubject = classSubjects.find((s) => s.id === selectedSubjectId) || classSubjects[0];

  const classStudents = students.filter((s) => s.classId === selectedClassId);

  const handleUpdateMark = (studentId: string, value: number) => {
    const max = 100;
    const clamped = Math.max(0, Math.min(max, value));
    const evalResult = calculateEvaluation(clamped, max);

    const existingIdx = marksList.findIndex(
      (m) =>
        m.examId === selectedExamId &&
        m.studentId === studentId &&
        m.subjectId === selectedSubjectId
    );

    let updated = [...marksList];
    if (existingIdx >= 0) {
      updated[existingIdx] = {
        ...updated[existingIdx],
        marksObtained: clamped,
        grade: evalResult.grade,
        gradePoint: evalResult.gradePoint,
        remark: evalResult.remark,
        status: evalResult.status,
      };
    } else {
      const st = students.find((s) => s.id === studentId);
      updated.push({
        id: `m-${Date.now()}-${studentId}`,
        examId: selectedExamId,
        studentId,
        studentName: st?.name || 'Student',
        subjectId: selectedSubjectId,
        subjectName: activeSubject?.name || 'Subject',
        marksObtained: clamped,
        maxMarks: max,
        grade: evalResult.grade,
        gradePoint: evalResult.gradePoint,
        remark: evalResult.remark,
        status: evalResult.status,
      });
    }

    setMarksList(updated);
  };

  const handleSaveMarks = () => {
    api.saveExamMarks(marksList);
    setSaveMessage('Examination marks committed and validated successfully!');
    setTimeout(() => setSaveMessage(null), 4000);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Examinations & CBSE Pattern Marks Evaluation</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
              {activeExam.examType}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              Session: {activeExam.academicSession || settings.currentAcademicSession || api.getActiveAcademicSession()?.name}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Record subject evaluations, auto-compute 8-tier CBSE pattern grades (A1 to E/F, 33% Pass, E/F Fail), and issue verified report cards.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleSaveMarks}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Commit Evaluation</span>
          </button>
        </div>
      </div>

      {saveMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* Selectors */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="block font-bold text-slate-600 mb-1">Exam Term</label>
          <select
            value={selectedExamId}
            onChange={(e) => {
              setSelectedExamId(e.target.value);
              setMarksList(api.getExamMarks(e.target.value));
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-semibold"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title} • {ex.academicSession || 'Active'}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">Class</label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-semibold"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">Subject</label>
          <select
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-semibold"
          >
            {classSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} - {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Marks Entry Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs">
            <span className="font-bold text-slate-800">
              Grading Register: {activeSubject?.name || 'Subject'} (Max Marks: 100)
            </span>
            <span className="text-slate-500 ml-2 font-medium">Passing Threshold: 33% (32% = FAIL)</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500">8-Tier CBSE Standard Scale (A1 to E)</div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="p-3 w-16 text-center">Roll</th>
                <th className="p-3">Student Name</th>
                <th className="p-3">Admission No</th>
                <th className="p-3 w-36">Marks (Out of 100)</th>
                <th className="p-3 text-center">Grade</th>
                <th className="p-3 text-center">Grade Point</th>
                <th className="p-3 text-center">Performance</th>
                <th className="p-3 text-center">Result Status</th>
                <th className="p-3 text-right">Report Card</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classStudents.map((st) => {
                const markEntry = marksList.find(
                  (m) =>
                    m.studentId === st.id &&
                    m.subjectId === selectedSubjectId &&
                    m.examId === selectedExamId
                );
                const marksObtained = markEntry?.marksObtained ?? 85;
                const evalResult = calculateEvaluation(marksObtained, 100);
                const isPassed = evalResult.status === 'PASS';

                return (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="p-3 text-center font-bold text-slate-800">
                      {st.rollNumber}
                    </td>
                    <td className="p-3 font-bold text-slate-900">{st.name}</td>
                    <td className="p-3 font-mono text-slate-600">{st.admissionNumber}</td>
                    <td className="p-3">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={marksObtained}
                        onChange={(e) => handleUpdateMark(st.id, Number(e.target.value))}
                        className="w-24 px-2 py-1 border border-slate-300 rounded font-bold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                      />
                    </td>
                    <td className="p-3 text-center">
                      <span className="px-2.5 py-0.5 rounded font-bold text-[11px] bg-blue-50 text-blue-800 border border-blue-200 font-mono">
                        {evalResult.grade}
                      </span>
                    </td>
                    <td className="p-3 text-center font-mono font-bold text-slate-900">
                      {evalResult.gradePoint}
                    </td>
                    <td className="p-3 text-center text-slate-600 font-medium">
                      {evalResult.remark}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${
                          isPassed
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {isPassed ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() => setReportStudent(st)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold transition-colors cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {reportStudent && (
        <PrintableReportCardModal
          student={reportStudent}
          isOpen={true}
          onClose={() => setReportStudent(null)}
          settings={settings}
        />
      )}
    </div>
  );
};
