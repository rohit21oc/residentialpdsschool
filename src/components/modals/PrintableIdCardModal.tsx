import React, { useState } from 'react';
import {
  Download,
  Printer,
  X,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Layers,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
} from 'lucide-react';
import { SchoolSettings, Student, TeacherStaff } from '../../types';
import { StudentIdCard } from '../common/StudentIdCard';
import { exportIdCardToPdf, exportMultipleCardsToPdf } from '../../utils/idCardPdfExporter';

interface PrintableIdCardModalProps {
  student?: Student | null;
  students?: Student[];
  staff?: TeacherStaff | null;
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
  onBackToProfile?: () => void;
}

export const PrintableIdCardModal: React.FC<PrintableIdCardModalProps> = ({
  student,
  students = [],
  staff,
  isOpen,
  onClose,
  settings,
  onBackToProfile,
}) => {
  const [activeSide, setActiveSide] = useState<'both' | 'front' | 'back'>('both');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isBulkViewAll, setIsBulkViewAll] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  // Determine active student or list
  const studentList = students.length > 0 ? students : student ? [student] : [];
  const isBulk = studentList.length > 1;
  const currentStudent = studentList[currentIndex] || student;
  const isStudent = !!currentStudent || studentList.length > 0;
  const currentTarget = currentStudent || staff;

  if (!currentTarget && studentList.length === 0) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadSinglePdf = async () => {
    if (!currentTarget) return;
    setIsGeneratingPdf(true);
    setFeedback('Generating High-Definition PDF...');

    const adm = isStudent ? (currentStudent?.admissionNumber || 'ADM') : (staff?.employeeId || 'EMP');
    const name = currentTarget.name.replace(/\s+/g, '_');
    const filename = `StudentID_${adm}_${name}.pdf`;

    const success = await exportIdCardToPdf('printable-id-card-view', filename);
    setIsGeneratingPdf(false);

    if (success) {
      setFeedback('PDF downloaded successfully!');
      setTimeout(() => setFeedback(null), 3000);
    } else {
      setFeedback('Error creating PDF. Please use the Print option.');
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const handleDownloadAllPdf = async () => {
    if (studentList.length === 0) return;
    setIsGeneratingPdf(true);
    setPdfProgress(`0 / ${studentList.length}`);

    // If currently viewing all, use their rendered IDs
    const ids = studentList.map((_, i) => `bulk-card-${i}`);
    
    // Ensure all cards are visible in DOM during bulk capture
    setIsBulkViewAll(true);
    await new Promise((r) => setTimeout(r, 400));

    const success = await exportMultipleCardsToPdf(
      ids,
      `Batch_Student_ID_Cards_${studentList.length}_Students.pdf`,
      (current, total) => {
        setPdfProgress(`${current} / ${total}`);
      }
    );

    setIsGeneratingPdf(false);
    setPdfProgress(null);

    if (success) {
      setFeedback(`Successfully generated PDF for ${studentList.length} students!`);
      setTimeout(() => setFeedback(null), 3500);
    } else {
      setFeedback('Failed to generate batch PDF. You can print individual cards.');
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static print:overflow-visible">
      {/* Container Dialog */}
      <div className="bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-800 w-full max-w-4xl my-4 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0 print:bg-white print:text-black">
        {/* Top Control Bar */}
        <div className="px-6 py-4 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3">
            {onBackToProfile && (
              <button
                onClick={onBackToProfile}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5"
                title="Return to Student Profile"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Profile</span>
              </button>
            )}

            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-400" />
              <div>
                <h3 className="text-sm font-bold text-white leading-tight">
                  {isBulk
                    ? `Bulk Student ID Cards (${studentList.length} Selected)`
                    : isStudent
                    ? `Student ID Card: ${currentTarget?.name}`
                    : `Faculty ID Card: ${staff?.name}`}
                </h3>
                <p className="text-[11px] text-slate-400">
                  CR80 High-HD Standard • Dynamic QR Code & School Directives
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Side Selector */}
            <div className="flex rounded-lg bg-slate-800 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveSide('both')}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  activeSide === 'both' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
              >
                Both Sides
              </button>
              <button
                type="button"
                onClick={() => setActiveSide('front')}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  activeSide === 'front' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
              >
                Front
              </button>
              <button
                type="button"
                onClick={() => setActiveSide('back')}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  activeSide === 'back' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
              >
                Back
              </button>
            </div>

            {/* Print button */}
            <button
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs flex items-center gap-1.5 border border-slate-700 transition-colors"
              title="Print directly to physical card printer"
            >
              <Printer className="w-4 h-4 text-blue-400" />
              <span>Print</span>
            </button>

            {/* Download PDF button */}
            {isBulk ? (
              <button
                onClick={handleDownloadAllPdf}
                disabled={isGeneratingPdf}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-colors"
                title="Download all selected cards in one PDF"
              >
                {isGeneratingPdf ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{pdfProgress || 'Exporting...'}</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download All (PDF)</span>
                  </>
                )}
              </button>
            ) : (
              <button
                onClick={handleDownloadSinglePdf}
                disabled={isGeneratingPdf}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-colors"
                title="Download pristine high-definition PDF"
              >
                {isGeneratingPdf ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
            )}

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-md transition-colors ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Feedback Banner if any */}
        {feedback && (
          <div className="px-6 py-2 bg-blue-950 border-b border-blue-800 text-xs text-blue-200 flex items-center gap-2 print:hidden">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{feedback}</span>
          </div>
        )}

        {/* Bulk Pager or Grid Switcher if multiple students */}
        {isBulk && (
          <div className="px-6 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs print:hidden">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsBulkViewAll(!isBulkViewAll)}
                className={`px-3 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                  isBulkViewAll
                    ? 'bg-blue-900/60 border-blue-500 text-blue-200'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isBulkViewAll ? 'View Single Card' : 'View All Selected Cards Grid'}</span>
              </button>
            </div>

            {!isBulkViewAll && (
              <div className="flex items-center gap-3">
                <span className="text-slate-400 text-xs">
                  Card <strong className="text-white">{currentIndex + 1}</strong> of <strong className="text-white">{studentList.length}</strong>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                    disabled={currentIndex === 0}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setCurrentIndex((prev) => Math.min(studentList.length - 1, prev + 1))}
                    disabled={currentIndex === studentList.length - 1}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Card Stage / Canvas Area */}
        <div className="p-6 sm:p-10 bg-slate-950 flex flex-col items-center justify-center min-h-[560px] overflow-y-auto print:bg-white print:p-0 print:min-h-0">
          {isBulk && isBulkViewAll ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-5xl justify-items-center print:block print:w-full">
              {studentList.map((stu, idx) => (
                <div
                  key={stu.id}
                  id={`bulk-card-${idx}`}
                  className="flex flex-col items-center gap-2 p-4 bg-slate-900/60 rounded-2xl border border-slate-800 print:border-none print:p-0 print:break-after-page"
                >
                  <span className="text-[11px] font-bold text-slate-400 print:hidden">
                    #{idx + 1} • {stu.name} ({stu.className}-{stu.section})
                  </span>
                  <StudentIdCard
                    student={stu}
                    settings={settings}
                    side={activeSide}
                    idPrefix={`bulk-card-${idx}`}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div
              id="printable-id-card-view"
              className="p-4 bg-slate-900/40 rounded-3xl border border-slate-800/80 shadow-2xl print:bg-white print:p-0 print:border-none print:shadow-none"
            >
              <StudentIdCard
                student={currentStudent}
                staff={staff}
                settings={settings}
                side={activeSide}
                idPrefix="active-card"
              />
            </div>
          )}
        </div>

        {/* Footer info bar */}
        <div className="px-6 py-3 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between text-[11px] text-slate-400 print:hidden">
          <div className="flex items-center gap-2">
            <span>Dimensions: 54mm × 85.6mm (CR80 PVC / Lamination Standard)</span>
            <span>•</span>
            <span>Resolution: 300 DPI High-Definition</span>
          </div>
          <div>
            <span>School Code: <strong className="text-slate-200">{settings.schoolCode}</strong></span>
          </div>
        </div>
      </div>
    </div>
  );
};
