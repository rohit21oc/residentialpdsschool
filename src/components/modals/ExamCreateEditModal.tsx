import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  Calendar,
  Clock,
  BookOpen,
  Building2,
  FileText,
  AlertCircle,
  CheckCircle2,
  Layers,
  Sparkles,
} from 'lucide-react';
import { AcademicClass, Exam, ExamScheduleItem, SchoolSettings, Subject } from '../../types';
import { api } from '../../services/api';

interface ExamCreateEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  exam?: Exam | null;
  onSaved: (exam: Exam) => void;
  settings: SchoolSettings;
}

export const ExamCreateEditModal: React.FC<ExamCreateEditModalProps> = ({
  isOpen,
  onClose,
  exam,
  onSaved,
  settings,
}) => {
  const allClasses = api.getClasses();
  const allSubjects = api.getSubjects();
  const sessions = api.getAcademicSessions();

  // ONLY ACTIVE classes and subjects
  const activeClasses = allClasses.filter((c) => (c.status || 'ACTIVE') === 'ACTIVE');
  const activeSubjects = allSubjects.filter((s) => (s.status || 'ACTIVE') === 'ACTIVE');

  const [name, setName] = useState('');
  const [academicSession, setAcademicSession] = useState(
    settings.currentAcademicSession || '2026-2027'
  );
  const [examType, setExamType] = useState<string>('MID_TERM');
  const [selectedClassId, setSelectedClassId] = useState<string>(activeClasses[0]?.id || '');
  const [section, setSection] = useState<string>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [roomVenue, setRoomVenue] = useState('School Examination Center');
  const [instructions, setInstructions] = useState('');
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED' | 'COMPLETED'>('DRAFT');
  const [admitCardStatus, setAdmitCardStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT');
  const [resultsStatus, setResultsStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT');
  const [schedule, setSchedule] = useState<ExamScheduleItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (exam) {
      setName(exam.name || exam.title || '');
      setAcademicSession(exam.academicSession || settings.currentAcademicSession || '2026-2027');
      setExamType(exam.examType || 'MID_TERM');
      setSelectedClassId(exam.classIds?.[0] || activeClasses[0]?.id || '');
      setSection(exam.section || 'ALL');
      setStartDate(exam.startDate || '');
      setEndDate(exam.endDate || '');
      setRoomVenue(exam.roomVenue || 'School Examination Center');
      setInstructions(exam.instructions || '');
      setStatus((exam.status as any) || 'DRAFT');
      setAdmitCardStatus(exam.admitCardStatus || 'DRAFT');
      setResultsStatus(exam.resultsStatus || 'DRAFT');
      setSchedule(exam.schedule || []);
    } else {
      const today = new Date().toISOString().substring(0, 10);
      setName('');
      setAcademicSession(settings.currentAcademicSession || '2026-2027');
      setExamType('MID_TERM');
      setSelectedClassId(activeClasses[0]?.id || '');
      setSection('ALL');
      setStartDate(today);
      setEndDate(today);
      setRoomVenue('School Examination Center');
      setInstructions(
        'Candidates must be present 15 minutes before the start of the examination in full school uniform with valid Admit Card. Electronic devices are strictly prohibited.'
      );
      setStatus('DRAFT');
      setAdmitCardStatus('DRAFT');
      setResultsStatus('DRAFT');
      setSchedule([]);
    }
    setErrorMessage(null);
  }, [exam, isOpen]);

  if (!isOpen) return null;

  const handleAddScheduleRow = () => {
    const cls = activeClasses.find((c) => c.id === selectedClassId) || activeClasses[0];
    const availableSubs = activeSubjects.filter(
      (s) => !s.classIds || s.classIds.length === 0 || s.classIds.includes(cls?.id || '')
    );
    const sub = availableSubs[0] || activeSubjects[0];

    const newItem: ExamScheduleItem = {
      id: `sch-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      classId: cls?.id || '',
      className: cls?.name || 'Class',
      section: section || 'ALL',
      subjectId: sub?.id || '',
      subjectName: sub?.name || 'Subject',
      date: startDate || new Date().toISOString().substring(0, 10),
      startTime: '10:00 AM',
      endTime: '01:00 PM',
      maxMarks: sub?.maxMarks || 100,
      passMarks: sub?.passMarks || 33,
      roomNumber: roomVenue || 'Exam Hall',
      instructions: '',
    };
    setSchedule([...schedule, newItem]);
  };

  const handleAutoPopulateSubjects = () => {
    const cls = activeClasses.find((c) => c.id === selectedClassId) || activeClasses[0];
    if (!cls) return;

    const classSubs = activeSubjects.filter(
      (s) => !s.classIds || s.classIds.length === 0 || s.classIds.includes(cls.id)
    );

    if (classSubs.length === 0) {
      setErrorMessage(`No active subjects found for ${cls.name}.`);
      return;
    }

    const baseDate = new Date(startDate || new Date());
    const generated: ExamScheduleItem[] = classSubs.map((sub, index) => {
      const examDate = new Date(baseDate);
      examDate.setDate(baseDate.getDate() + index * 2); // Every 2 days
      const dateStr = examDate.toISOString().substring(0, 10);

      return {
        id: `sch-${Date.now()}-${index}`,
        classId: cls.id,
        className: cls.name,
        section: section || 'ALL',
        subjectId: sub.id,
        subjectName: sub.name,
        date: dateStr,
        startTime: '10:00 AM',
        endTime: '01:00 PM',
        maxMarks: sub.maxMarks || 100,
        passMarks: sub.passMarks || 33,
        roomNumber: roomVenue || 'Exam Hall',
        instructions: '',
      };
    });

    setSchedule([...schedule, ...generated]);
    if (generated.length > 0 && generated[generated.length - 1].date) {
      setEndDate(generated[generated.length - 1].date);
    }
  };

  const handleUpdateScheduleRow = (index: number, field: keyof ExamScheduleItem, value: any) => {
    const updated = [...schedule];
    if (field === 'classId') {
      const cls = activeClasses.find((c) => c.id === value);
      const availableSubs = activeSubjects.filter(
        (s) => !s.classIds || s.classIds.length === 0 || s.classIds.includes(value)
      );
      const sub = availableSubs.find((s) => s.id === updated[index].subjectId) || availableSubs[0] || activeSubjects[0];
      updated[index] = {
        ...updated[index],
        classId: value,
        className: cls?.name || updated[index].className,
        subjectId: sub?.id || updated[index].subjectId,
        subjectName: sub?.name || updated[index].subjectName,
        maxMarks: sub?.maxMarks || updated[index].maxMarks,
        passMarks: sub?.passMarks || updated[index].passMarks,
      };
    } else if (field === 'subjectId') {
      const sub = activeSubjects.find((s) => s.id === value);
      updated[index] = {
        ...updated[index],
        subjectId: value,
        subjectName: sub?.name || updated[index].subjectName,
        maxMarks: sub?.maxMarks || updated[index].maxMarks,
        passMarks: sub?.passMarks || updated[index].passMarks,
      };
    } else {
      updated[index] = { ...updated[index], [field]: value };
    }
    setSchedule(updated);
  };

  const handleRemoveScheduleRow = (index: number) => {
    setSchedule(schedule.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMessage('Please enter an Examination Name.');
      return;
    }
    if (!startDate || !endDate) {
      setErrorMessage('Please select exam start and end dates.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    // Class IDs array
    const distinctClassIds = Array.from(
      new Set([selectedClassId, ...schedule.map((s) => s.classId).filter(Boolean)])
    );

    const examPayload: Partial<Exam> = {
      name: name.trim(),
      title: name.trim(),
      academicSession,
      examType,
      classIds: distinctClassIds,
      section,
      startDate,
      endDate,
      roomVenue,
      instructions,
      status,
      admitCardStatus,
      resultsStatus,
      schedule,
    };

    try {
      let saved: Exam;
      if (exam?.id) {
        saved = await api.updateExam(exam.id, examPayload);
      } else {
        saved = await api.createExam(examPayload);
      }
      onSaved(saved);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to save examination schedule');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl my-6 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-400" />
              <span>{exam ? 'Edit Examination & Schedule' : 'Create New Examination'}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Configure exam dates, class-wise and subject-wise timetables, and publishing status.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Container */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Section 1: Basic Information */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-4">
            <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-blue-700" />
              <span>1. Exam General Information</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  Examination Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Half-Yearly Examination 2026"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Academic Session</label>
                <select
                  value={academicSession}
                  onChange={(e) => setAcademicSession(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  {sessions.length > 0 ? (
                    sessions.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} {s.status === 'ACTIVE' ? '(Current)' : ''}
                      </option>
                    ))
                  ) : (
                    <option value={settings.currentAcademicSession || '2026-2027'}>
                      {settings.currentAcademicSession || '2026-2027'}
                    </option>
                  )}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Exam Type</label>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  <option value="UNIT_TEST">Unit Test</option>
                  <option value="PERIODIC_TEST">Periodic Assessment</option>
                  <option value="MID_TERM">Mid-Term Examination</option>
                  <option value="FINAL_TERM">Final Term / Annual Examination</option>
                  <option value="PRE_BOARD">Pre-Board Examination</option>
                  <option value="ANNUAL">Annual Board Exam</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Target Class</label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  {activeClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Section</label>
                <select
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  <option value="ALL">All Sections (A, B, C)</option>
                  <option value="A">Section A</option>
                  <option value="B">Section B</option>
                  <option value="C">Section C</option>
                  <option value="D">Section D</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Venue / Center</label>
                <input
                  type="text"
                  placeholder="e.g. Main Campus Examination Hall"
                  value={roomVenue}
                  onChange={(e) => setRoomVenue(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Important Instructions</label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Guidelines for students during examination..."
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-medium text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
              />
            </div>
          </div>

          {/* Section 2: Visibility & Publishing Status */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
            <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px] mb-3 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-700" />
              <span>2. Publishing & Controlled Visibility</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Exam Schedule Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  <option value="DRAFT">DRAFT (Hidden from Portal/Website)</option>
                  <option value="PUBLISHED">PUBLISHED (Visible to Public, Student, Parent)</option>
                  <option value="COMPLETED">COMPLETED (Examination Concluded)</option>
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  Publishing creates official exam notices on public board and student portals.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Admit Card Status</label>
                <select
                  value={admitCardStatus}
                  onChange={(e) => setAdmitCardStatus(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  <option value="DRAFT">DRAFT (Withheld by Admin)</option>
                  <option value="PUBLISHED">PUBLISHED (Available to Student & Parent)</option>
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  When published, candidates can download their hall tickets.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Results Status</label>
                <select
                  value={resultsStatus}
                  onChange={(e) => setResultsStatus(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  <option value="DRAFT">DRAFT (Hidden from Portal/Website)</option>
                  <option value="PUBLISHED">PUBLISHED (Mark Sheets Visible)</option>
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  Controlled visibility: Students/parents only see marks after published.
                </p>
              </div>
            </div>
          </div>

          {/* Section 3: Class & Subject Schedule Builder */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-700" />
                  <span>3. Class & Subject-Wise Timetable Schedule</span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  Allow exam schedules to be created class-wise and subject-wise with specific dates and timings.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoPopulateSubjects}
                  className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-semibold text-xs border border-indigo-200 flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Auto-Populate Subjects</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddScheduleRow}
                  className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs flex items-center gap-1 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Subject Paper</span>
                </button>
              </div>
            </div>

            {schedule.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-300 text-slate-500">
                <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="font-semibold text-slate-700">No subject papers scheduled yet.</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Click "Auto-Populate Subjects" or "Add Subject Paper" to schedule examination dates.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">Class</th>
                      <th className="p-2.5">Section</th>
                      <th className="p-2.5">Subject</th>
                      <th className="p-2.5">Exam Date</th>
                      <th className="p-2.5">Timing</th>
                      <th className="p-2.5 w-16 text-center">Max</th>
                      <th className="p-2.5 w-16 text-center">Pass</th>
                      <th className="p-2.5">Room</th>
                      <th className="p-2.5 text-right w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {schedule.map((row, idx) => (
                      <tr key={row.id || idx} className="hover:bg-slate-50">
                        <td className="p-2">
                          <select
                            value={row.classId}
                            onChange={(e) => handleUpdateScheduleRow(idx, 'classId', e.target.value)}
                            className="w-28 px-2 py-1 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                          >
                            {activeClasses.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="p-2">
                          <select
                            value={row.section || 'ALL'}
                            onChange={(e) => handleUpdateScheduleRow(idx, 'section', e.target.value)}
                            className="w-20 px-2 py-1 bg-white border border-slate-300 rounded font-medium text-slate-900"
                          >
                            <option value="ALL">ALL</option>
                            <option value="A">A</option>
                            <option value="B">B</option>
                            <option value="C">C</option>
                            <option value="D">D</option>
                          </select>
                        </td>

                        <td className="p-2">
                          {(() => {
                            const rowSubs = activeSubjects.filter(
                              (s) => !s.classIds || s.classIds.length === 0 || s.classIds.includes(row.classId)
                            );
                            const displaySubs = rowSubs.length > 0 ? rowSubs : activeSubjects;
                            return (
                              <select
                                value={row.subjectId}
                                onChange={(e) => handleUpdateScheduleRow(idx, 'subjectId', e.target.value)}
                                className="w-36 px-2 py-1 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                              >
                                {displaySubs.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.code} - {s.name}
                                  </option>
                                ))}
                              </select>
                            );
                          })()}
                        </td>

                        <td className="p-2">
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) => handleUpdateScheduleRow(idx, 'date', e.target.value)}
                            className="w-32 px-2 py-1 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                          />
                        </td>

                        <td className="p-2">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={row.startTime}
                              placeholder="10:00 AM"
                              onChange={(e) => handleUpdateScheduleRow(idx, 'startTime', e.target.value)}
                              className="w-20 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-medium"
                            />
                            <span>-</span>
                            <input
                              type="text"
                              value={row.endTime}
                              placeholder="01:00 PM"
                              onChange={(e) => handleUpdateScheduleRow(idx, 'endTime', e.target.value)}
                              className="w-20 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-medium"
                            />
                          </div>
                        </td>

                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min={1}
                            max={1000}
                            value={row.maxMarks}
                            onChange={(e) => handleUpdateScheduleRow(idx, 'maxMarks', Number(e.target.value))}
                            className="w-14 px-1 py-1 bg-white border border-slate-300 rounded text-center font-bold"
                          />
                        </td>

                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min={1}
                            max={1000}
                            value={row.passMarks}
                            onChange={(e) => handleUpdateScheduleRow(idx, 'passMarks', Number(e.target.value))}
                            className="w-14 px-1 py-1 bg-white border border-slate-300 rounded text-center font-bold text-red-700"
                          />
                        </td>

                        <td className="p-2">
                          <input
                            type="text"
                            placeholder="Room / Hall"
                            value={row.roomNumber || ''}
                            onChange={(e) => handleUpdateScheduleRow(idx, 'roomNumber', e.target.value)}
                            className="w-24 px-1.5 py-1 bg-white border border-slate-300 rounded text-xs"
                          />
                        </td>

                        <td className="p-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveScheduleRow(idx)}
                            className="p-1 rounded text-red-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                            title="Remove Subject"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold flex items-center gap-2 cursor-pointer shadow-md shadow-blue-700/20"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Saving...' : exam ? 'Update Examination' : 'Create Examination'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
