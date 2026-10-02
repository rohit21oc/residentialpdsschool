import React, { useState, useEffect } from 'react';
import { Download, Printer, X, GraduationCap, ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import { Exam, ExamScheduleItem, SchoolSettings, Student } from '../../types';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';

interface PrintableAdmitCardModalProps {
  student?: Student | null;
  students?: Student[];
  exam: Exam;
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
}

export const PrintableAdmitCardModal: React.FC<PrintableAdmitCardModalProps> = ({
  student,
  students = [],
  exam,
  isOpen,
  onClose,
  settings,
}) => {
  const studentList = students.length > 0 ? students : student ? [student] : [];
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isBulkViewAll, setIsBulkViewAll] = useState(false);

  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('admit-card-modal-active');
      return () => {
        document.body.classList.remove('admit-card-modal-active');
      };
    }
  }, [isOpen]);

  useEffect(() => {
    if (student && studentList.length > 0) {
      const idx = studentList.findIndex((s) => s.id === student.id);
      if (idx !== -1) {
        setCurrentIndex(idx);
      }
    }
  }, [student, studentList]);

  if (!isOpen || studentList.length === 0) return null;

  const currentStudent = studentList[currentIndex] || studentList[0];

  // Helper to filter schedule applicable to this student's class and section
  const getStudentSchedule = (st: Student): ExamScheduleItem[] => {
    if (!exam.schedule || exam.schedule.length === 0) return [];
    return exam.schedule.filter((item) => {
      const matchClass = !item.classId || item.classId === st.classId || (st.className && item.className === st.className);
      const matchSection = !item.section || item.section === 'ALL' || !st.section || item.section === st.section;
      return matchClass && matchSection;
    });
  };

  const handlePrint = () => {
    window.print();
  };

  const renderSingleAdmitCard = (st: Student) => {
    const applicableSchedule = getStudentSchedule(st);

    return (
      <div
        key={st.id}
        className="admit-card-page bg-white p-6 sm:p-8 font-serif text-slate-900 border border-slate-300 rounded-lg shadow-sm mb-8 print:mb-0 print:border-none print:shadow-none print:p-6 print:break-after-page"
        style={{ minHeight: '800px' }}
      >
        {/* School Header */}
        <div className="border-b-2 border-slate-900 pb-4 mb-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {getSchoolLogoSrc(settings.schoolLogo) ? (
                <img
                  src={getSchoolLogoSrc(settings.schoolLogo)}
                  alt={settings.schoolName}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg object-contain border border-slate-300 p-0.5 bg-white shrink-0"
                  referrerPolicy="no-referrer"
                  onError={handleLogoError}
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg bg-blue-900 text-amber-300 flex items-center justify-center border border-slate-300 shrink-0">
                  <GraduationCap className="w-8 h-8 text-amber-400" />
                </div>
              )}
              <div>
                <h1 className="text-lg sm:text-xl font-black uppercase tracking-wide text-slate-900 leading-tight">
                  {settings.schoolName}
                </h1>
                <p className="text-[11px] font-sans text-slate-600 leading-tight mt-0.5">
                  {settings.schoolAddress}
                </p>
                <p className="text-[10px] font-sans font-bold text-slate-700 mt-0.5">
                  Affiliated to {settings.affiliatedBoard || 'BSEB/CBSE Pattern'} • Affiliation No: {settings.affiliationCode || settings.affiliationNumber || '10030206405'} • School Code: {settings.schoolCode || '64010'}
                </p>
              </div>
            </div>

            <div className="text-right hidden sm:block">
              <span className="inline-block px-3 py-1 bg-amber-50 border border-amber-300 text-amber-900 rounded text-[11px] font-bold font-sans uppercase tracking-wider">
                Official Hall Ticket
              </span>
              <p className="text-[10px] font-sans text-slate-500 mt-1">Session {exam.academicSession || settings.currentAcademicSession}</p>
            </div>
          </div>

          <div className="text-center mt-3 pt-2 border-t border-dashed border-slate-300">
            <h2 className="text-sm font-bold uppercase tracking-widest font-sans text-slate-900 inline-block px-4 py-0.5 bg-slate-100 rounded">
              ADMIT CARD: {exam.name || exam.title} ({exam.examType ? exam.examType.replace('_', ' ') : 'EXAMINATION'})
            </h2>
          </div>
        </div>

        {/* Student Particulars and Photo */}
        <div className="flex flex-col sm:flex-row items-start gap-4 border border-slate-300 p-4 mb-5 bg-slate-50/60 rounded">
          <div className="shrink-0 flex flex-col items-center">
            {st.photo && fileUploadService.getFileUrl(st.photo) ? (
              <img
                src={fileUploadService.getFileUrl(st.photo)}
                alt={st.name}
                className="w-24 h-28 sm:w-28 sm:h-32 rounded object-cover border border-slate-400 shadow-2xs bg-white"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-24 h-28 sm:w-28 sm:h-32 rounded bg-slate-200 text-slate-600 font-bold text-2xl flex flex-col items-center justify-center border border-slate-400">
                <span>{st.name?.charAt(0) || 'S'}</span>
                <span className="text-[9px] font-sans uppercase text-slate-500 mt-1">Photo</span>
              </div>
            )}
            <span className="text-[9px] font-mono text-slate-500 mt-1 font-sans">
              Roll No: {st.rollNumber}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs font-sans flex-1 w-full">
            <div>
              <span className="text-slate-500 text-[11px] block">Candidate's Full Name:</span>
              <strong className="text-slate-900 text-sm uppercase">{st.name}</strong>
            </div>
            <div>
              <span className="text-slate-500 text-[11px] block">Class & Section:</span>
              <strong className="text-slate-900 text-sm">{st.className} - Section {st.section}</strong>
            </div>
            <div>
              <span className="text-slate-500 text-[11px] block">Admission / Scholar No:</span>
              <strong className="text-slate-900 font-mono">{st.admissionNumber}</strong>
            </div>
            <div>
              <span className="text-slate-500 text-[11px] block">Registration No:</span>
              <strong className="text-slate-900 font-mono">{st.registrationNumber || st.admissionNumber}</strong>
            </div>
            <div>
              <span className="text-slate-500 text-[11px] block">Father's / Guardian's Name:</span>
              <strong className="text-slate-900">{st.parentName || st.fatherName || 'Guardian'}</strong>
            </div>
            <div>
              <span className="text-slate-500 text-[11px] block">Date of Birth:</span>
              <strong className="text-slate-900">{st.dob || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500 text-[11px] block">Examination Venue / Center:</span>
              <strong className="text-slate-900">{exam.roomVenue || 'Main Campus Examination Hall'}</strong>
            </div>
            <div>
              <span className="text-slate-500 text-[11px] block">Admit Card Status:</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                VERIFIED & ISSUED
              </span>
            </div>
          </div>
        </div>

        {/* Timetable / Schedule Table */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="text-xs font-bold font-sans uppercase tracking-wider text-slate-800">
              Examination Schedule & Seating Allotment
            </h3>
            <span className="text-[10px] font-sans text-slate-500">
              * Candidate must be seated 10 mins prior to start time
            </span>
          </div>

          <table className="w-full text-left border-collapse border border-slate-900 text-xs font-sans">
            <thead>
              <tr className="bg-slate-200 border-b border-slate-900 text-slate-900 font-bold">
                <th className="border border-slate-900 p-2 w-10 text-center">#</th>
                <th className="border border-slate-900 p-2">Date & Day</th>
                <th className="border border-slate-900 p-2">Subject Name</th>
                <th className="border border-slate-900 p-2 text-center">Time</th>
                <th className="border border-slate-900 p-2 text-center">Max Marks</th>
                <th className="border border-slate-900 p-2 text-center">Room / Hall</th>
                <th className="border border-slate-900 p-2 text-center w-28">Invigilator Sign</th>
              </tr>
            </thead>
            <tbody>
              {applicableSchedule.length > 0 ? (
                applicableSchedule.map((item, idx) => {
                  let dayOfWeek = '';
                  try {
                    if (item.date) {
                      const d = new Date(item.date);
                      dayOfWeek = d.toLocaleDateString('en-US', { weekday: 'short' });
                    }
                  } catch {
                    dayOfWeek = '';
                  }

                  return (
                    <tr key={item.id || idx} className="border-b border-slate-300">
                      <td className="border border-slate-900 p-2 text-center font-bold text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-900 p-2 font-semibold">
                        {item.date} {dayOfWeek ? `(${dayOfWeek})` : ''}
                      </td>
                      <td className="border border-slate-900 p-2 font-bold text-slate-900">
                        {item.subjectName}
                      </td>
                      <td className="border border-slate-900 p-2 text-center font-semibold">
                        {item.startTime} - {item.endTime}
                      </td>
                      <td className="border border-slate-900 p-2 text-center">
                        {item.maxMarks || 100}
                      </td>
                      <td className="border border-slate-900 p-2 text-center text-slate-700">
                        {item.roomNumber || exam.roomVenue || 'Exam Hall'}
                      </td>
                      <td className="border border-slate-900 p-2 text-center text-slate-400">
                        &nbsp;
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="border border-slate-900 p-4 text-center text-slate-500 font-sans">
                    No scheduled papers registered for {st.className} in this examination.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Instructions */}
        <div className="border border-slate-300 rounded p-3 mb-6 bg-slate-50/40 text-[11px] font-sans">
          <strong className="block text-slate-900 font-bold mb-1 uppercase tracking-wider text-[10px]">
            Rules & Instructions for Candidates:
          </strong>
          <ol className="list-decimal pl-4 space-y-0.5 text-slate-700 leading-normal">
            <li>Candidates must occupy their allotted seats 15 minutes before the scheduled time. No entry will be permitted after the commencement of the exam.</li>
            <li>Admit Card along with School ID Card must be produced on all examination days.</li>
            <li>Mobile phones, smartwatches, digital calculators, study notes, or any electronic devices are strictly prohibited inside the hall.</li>
            <li>Use only blue or royal blue ballpoint pen for writing answers. Borrowing stationery during exam hours is strictly disallowed.</li>
            <li>{exam.instructions || 'Any candidate caught using unfair means will be disqualified immediately as per school examination bylaws.'}</li>
          </ol>
        </div>

        {/* Signatures */}
        <div className="grid grid-cols-3 gap-6 text-center text-xs font-sans pt-4 border-t border-slate-400">
          <div>
            <div className="h-10 border-b border-dashed border-slate-500 mx-4"></div>
            <span className="font-semibold block mt-1.5 text-slate-700">Candidate's Signature</span>
          </div>
          <div>
            <div className="h-10 border-b border-dashed border-slate-500 mx-4"></div>
            <span className="font-semibold block mt-1.5 text-slate-700">Class Teacher's Signature</span>
          </div>
          <div>
            <div className="h-10 border-b border-dashed border-slate-500 mx-4 flex items-center justify-center">
              {settings.principalSignature ? (
                <img
                  src={fileUploadService.getFileUrl(settings.principalSignature)}
                  alt="Principal Signature"
                  className="max-h-9 max-w-[120px] object-contain"
                />
              ) : null}
            </div>
            <span className="font-bold block mt-1.5 text-slate-900">{settings.principalName || 'Principal'}</span>
            <span className="text-[10px] text-slate-500 block">Controller of Examinations</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="admit-card-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-slate-100 rounded-xl shadow-2xl border border-slate-300 w-full max-w-4xl my-4 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0 print:bg-white">
        {/* Modal Controls Bar (Hidden in Print) */}
        <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500 text-slate-900">
              HALL TICKET
            </span>
            <span className="text-xs font-bold truncate max-w-[240px] sm:max-w-md">
              {exam.name || exam.title} • {studentList.length} Student{studentList.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {studentList.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setIsBulkViewAll(!isBulkViewAll)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isBulkViewAll ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{isBulkViewAll ? 'Single View' : 'View All Class Cards'}</span>
                </button>

                {!isBulkViewAll && (
                  <div className="flex items-center gap-1 bg-slate-800 rounded-lg p-0.5 border border-slate-700 text-xs">
                    <button
                      type="button"
                      disabled={currentIndex === 0}
                      onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                      className="p-1 rounded hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      title="Previous Student"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2 font-mono text-[11px] text-slate-300">
                      {currentIndex + 1} / {studentList.length}
                    </span>
                    <button
                      type="button"
                      disabled={currentIndex === studentList.length - 1}
                      onClick={() => setCurrentIndex((prev) => Math.min(studentList.length - 1, prev + 1))}
                      className="p-1 rounded hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      title="Next Student"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </>
            )}

            <button
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isBulkViewAll ? `Print All (${studentList.length})` : 'Print Admit Card'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Printable Sheet Container */}
        <div className="p-4 sm:p-6 overflow-y-auto max-h-[85vh] print:max-h-none print:overflow-visible print:p-0">
          {isBulkViewAll ? (
            studentList.map((st) => renderSingleAdmitCard(st))
          ) : (
            renderSingleAdmitCard(currentStudent)
          )}
        </div>
      </div>
    </div>
  );
};
