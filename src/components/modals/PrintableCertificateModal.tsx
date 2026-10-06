import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X, Award, GraduationCap, Loader2 } from 'lucide-react';
import { SchoolSettings, Student, CertificateType } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { exportCertificateToPdf } from '../../utils/certificatePdfExporter';
import { getDocumentImageBase64Async, preloadDocumentAssets } from '../../utils/documentImageHelper';

interface PrintableCertificateModalProps {
  student: Student | null;
  certType: CertificateType;
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
}

export const PrintableCertificateModal: React.FC<PrintableCertificateModalProps> = ({
  student: initialStudent,
  certType: initialCertType,
  isOpen,
  onClose,
  settings: initialSettings,
}) => {
  const [currentCertType, setCurrentCertType] = useState<CertificateType>(initialCertType || 'BONAFIDE');
  const [activeStudent, setActiveStudent] = useState<Student | null>(initialStudent);
  const [activeSettings, setActiveSettings] = useState<SchoolSettings>(() => initialSettings || api.getSettings());
  const [isLoadingFresh, setIsLoadingFresh] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [sigBase64, setSigBase64] = useState<string | null>(null);

  // Sync initial student whenever prop changes
  useEffect(() => {
    if (initialStudent) {
      setActiveStudent(initialStudent);
    }
  }, [initialStudent]);

  // Fetch the currently selected student's latest data from MongoDB through Student API
  useEffect(() => {
    let isMounted = true;
    if (isOpen && initialStudent?.id) {
      setIsLoadingFresh(true);
      api
        .fetchStudentDirect(initialStudent.id)
        .then((fresh) => {
          if (isMounted && fresh) {
            setActiveStudent(fresh);
          }
        })
        .catch((err) => {
          console.warn('[CertificateModal] Error loading fresh student data from MongoDB:', err);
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
  }, [isOpen, initialStudent?.id]);

  // Preload base64 images for student photo, school crest, and principal signature
  useEffect(() => {
    let isMounted = true;
    if (isOpen && activeStudent) {
      preloadDocumentAssets([activeStudent], activeSettings).then((assets) => {
        if (!isMounted) return;
        setLogoBase64(assets.logoBase64);
        setSigBase64(assets.sigBase64);
        setPhotoBase64(assets.photosMap.get(activeStudent.id) || null);
      });
    }
    return () => {
      isMounted = false;
    };
  }, [isOpen, activeStudent?.id, activeSettings]);

  // Body print class for complete print isolation
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('certificate-modal-active');
      return () => {
        document.body.classList.remove('certificate-modal-active');
      };
    }
  }, [isOpen]);

  if (!isOpen || !activeStudent) return null;

  const currentStudent = activeStudent;

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = async () => {
    if (!currentStudent) return;
    setIsExportingPdf(true);
    try {
      await exportCertificateToPdf({
        student: currentStudent,
        certType: currentCertType,
        settings: activeSettings,
        photoBase64,
        logoBase64,
        sigBase64,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const studentFather = currentStudent.fatherName || currentStudent.parentName || 'Father';
  const studentMother = currentStudent.motherName || 'Verified Mother';
  const session = currentStudent.academicSession || activeSettings.currentAcademicSession || '2026-2027';
  const regNo = currentStudent.registrationNumber || `PDS${currentStudent.admissionNumber}`;
  const studentAddress = `${currentStudent.address || ''}, ${currentStudent.city || ''}, ${currentStudent.state || 'Bihar'} - ${currentStudent.pincode || '843329'}`.trim();
  const affiliationCode = activeSettings.affiliationCode || activeSettings.affiliationNumber || '10030206405';
  const schoolCode = activeSettings.schoolCode || 'PDS-7821';
  const affiliatedBoard = activeSettings.affiliatedBoard || 'CBSE, New Delhi';

  const photoSrc =
    photoBase64 ||
    (currentStudent.photo ? fileUploadService.getFileUrl(currentStudent.photo) : '');

  const logoSrc = logoBase64 || getSchoolLogoSrc(activeSettings.schoolLogo);
  const sigSrc =
    sigBase64 ||
    (activeSettings.principalSignature
      ? fileUploadService.getFileUrl(activeSettings.principalSignature)
      : '');

  const modalContent = (
    <div className="certificate-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl my-2 sm:my-4 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0">
        
        {/* ========================================================================= */}
        {/* FIXED / RESPONSIVE HEADER TOOLBAR */}
        {/* ========================================================================= */}
        <div className="bg-slate-950 text-white shrink-0 sticky top-0 z-30 print:hidden border-b border-slate-800">
          
          {/* Top Row: Title, Student Info, Close */}
          <div className="px-3.5 sm:px-6 py-2.5 flex items-center justify-between border-b border-slate-800/80 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Award className="w-5 h-5 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                    Institutional Certificate
                  </h3>
                  {isLoadingFresh && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-blue-300 font-normal">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Syncing MongoDB...
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300 truncate">
                  {currentStudent.name} • Adm: <span className="font-mono font-bold text-amber-300">{currentStudent.admissionNumber}</span> • Class {currentStudent.className}-{currentStudent.section}
                </p>
              </div>
            </div>

            {/* Always visible Close (X) button */}
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors shrink-0"
              title="Close Preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Bottom Row: Certificate Type Selector + Download & Print Actions */}
          <div className="px-3.5 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 bg-slate-900/90">
            {/* Certificate Type Selector Tabs */}
            <div className="flex items-center rounded-lg bg-slate-800 p-0.5 border border-slate-700 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setCurrentCertType('BONAFIDE')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  currentCertType === 'BONAFIDE' ? 'bg-blue-600 text-white font-bold shadow-xs' : 'text-slate-300 hover:text-white'
                }`}
              >
                Bonafide
              </button>
              <button
                type="button"
                onClick={() => setCurrentCertType('CHARACTER')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  currentCertType === 'CHARACTER' ? 'bg-blue-600 text-white font-bold shadow-xs' : 'text-slate-300 hover:text-white'
                }`}
              >
                Character
              </button>
              <button
                type="button"
                onClick={() => setCurrentCertType('TC')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  currentCertType === 'TC' ? 'bg-blue-600 text-white font-bold shadow-xs' : 'text-slate-300 hover:text-white'
                }`}
              >
                Transfer (TC)
              </button>
            </div>

            {/* Actions: Download | Print | Close */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownload}
                disabled={isExportingPdf}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 text-slate-100 font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                title="Download High-Resolution A4 Certificate PDF"
              >
                {isExportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-blue-400" />
                )}
                <span>{isExportingPdf ? 'Exporting...' : 'Download PDF'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                title="Print Clean A4 Certificate"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold hidden sm:flex items-center gap-1 transition-colors cursor-pointer"
                title="Close"
              >
                <span>Close</span>
              </button>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* PREVIEW CONTAINER & A4 PRINT ISOLATED SHEET */}
        {/* ========================================================================= */}
        <div className="overflow-x-auto overflow-y-auto max-h-[82vh] p-2 sm:p-5 bg-slate-100 print:bg-white print:p-0 print:overflow-visible print:max-h-none">
          <div className="certificate-sheet-container min-w-[620px] print:min-w-0 max-w-[780px] mx-auto p-4 sm:p-6 font-serif text-slate-900 bg-white border-4 sm:border-6 border-double border-slate-900 shadow-md print:shadow-none print:m-0 print:border-4 print:border-slate-900 flex flex-col justify-between">
            
            {/* School Institutional Header */}
            <div className="text-center border-b border-slate-900 pb-2 mb-2">
              <div className="flex justify-center mb-1">
                {logoSrc ? (
                  <img
                    src={logoSrc}
                    alt={activeSettings.schoolName}
                    className="h-12 w-12 sm:h-14 sm:w-14 object-contain rounded-md"
                    referrerPolicy="no-referrer"
                    onError={handleLogoError}
                  />
                ) : (
                  <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-md bg-blue-900 text-amber-300 flex items-center justify-center p-0.5">
                    <GraduationCap className="w-7 h-7 text-amber-400" />
                  </div>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold uppercase tracking-wider text-slate-950 font-serif leading-tight">
                {activeSettings.schoolName}
              </h2>
              <p className="text-[11px] sm:text-xs font-sans text-slate-700 mt-0.5 leading-snug">{activeSettings.schoolAddress}</p>
              <p className="text-[10px] sm:text-[10.5px] font-sans text-slate-600 font-medium leading-snug mt-0.5">
                Affiliated to {affiliatedBoard} • Affiliation No: {affiliationCode} • School Code: {schoolCode}
              </p>
              <div className="mt-1.5 inline-block border border-slate-950 px-3 py-0.5 text-xs font-bold uppercase tracking-widest bg-slate-50 font-sans shadow-2xs">
                {currentCertType === 'TC'
                  ? 'TRANSFER CERTIFICATE / SCHOOL LEAVING CERTIFICATE'
                  : currentCertType === 'CHARACTER'
                  ? 'CHARACTER & CONDUCT CERTIFICATE'
                  : 'BONAFIDE STUDY CERTIFICATE'}
              </div>
            </div>

            {/* Certificate Meta & Student Photo */}
            <div className="flex items-center justify-between text-xs font-sans mb-2 text-slate-700">
              <div className="space-y-0.5">
                <p>
                  Cert Ref No:{' '}
                  <strong className="font-mono text-slate-950 font-bold">
                    {currentCertType}/2026/{currentStudent.admissionNumber}
                  </strong>
                </p>
                <p>
                  Date of Issue: <strong className="text-slate-950">{new Date().toLocaleDateString('en-GB')}</strong>
                </p>
              </div>
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt={currentStudent.name}
                  className="w-14 h-[68px] sm:w-16 sm:h-[76px] object-cover border border-slate-400 rounded shadow-2xs"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-14 h-[68px] sm:w-16 sm:h-[76px] rounded bg-slate-100 border border-slate-300 flex flex-col items-center justify-center text-slate-400 font-sans text-[10px]">
                  <span className="font-bold text-sm text-slate-600">{currentStudent.name.charAt(0)}</span>
                  <span>PHOTO</span>
                </div>
              )}
            </div>

            {/* Certificate Body (Dynamic Student Data) */}
            {currentCertType === 'TC' ? (
              <div className="space-y-1 sm:space-y-1.5 text-xs font-sans print:space-y-0.5 print:text-[10.5px]">
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">1. Name of the Pupil:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong className="uppercase text-slate-950 font-bold">{currentStudent.name}</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">2. Father&apos;s / Guardian&apos;s Name:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong className="uppercase text-slate-950">{studentFather}</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">3. Mother&apos;s Name:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong className="uppercase text-slate-950">{studentMother}</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">4. Nationality:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong className="px-1">Indian</strong>
                  <span className="text-slate-400 mx-1.5">|</span>
                  <span className="text-slate-700 shrink-0">Category:</span>
                  <strong className="px-1">{currentStudent.category || 'GENERAL'}</strong>
                  <span className="text-slate-400 mx-1.5">|</span>
                  <span className="text-slate-700 shrink-0">Gender:</span>
                  <strong className="px-1">{currentStudent.gender || 'MALE'}</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">5. Institutional Admission No:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong className="font-mono font-bold">{currentStudent.admissionNumber}</strong>
                  <span className="text-slate-400 mx-1.5">|</span>
                  <span className="text-slate-700 shrink-0">Roll No:</span>
                  <strong className="font-mono px-1">{currentStudent.rollNumber || '—'}</strong>
                  <span className="text-slate-400 mx-1.5">|</span>
                  <span className="text-slate-700 shrink-0">Reg No:</span>
                  <strong className="font-mono px-1">{regNo}</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">6. Date of Birth (in figures):</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong className="font-bold">{currentStudent.dob || '—'}</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">7. Class in which pupil last studied:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong className="font-bold">{currentStudent.className} ({currentStudent.section})</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">8. School / Board Annual Exam last taken with result:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong>PROMOTED / PASSED</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">9. Academic Session:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong>{session}</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">10. Month up to which pupil paid school dues:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong>ALL DUES CLEARED IN FULL</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">11. General Conduct & Character:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong>VERY GOOD & EXEMPLARY</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">12. Reason for leaving the school:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong>Course completion / Transfer on parent request</strong>
                </p>
                <p className="flex items-baseline">
                  <span className="text-slate-700 shrink-0">13. Permanent Residential Address:</span>
                  <span className="grow border-b border-dotted border-slate-300 mx-1.5"></span>
                  <strong className="text-right text-[11px] truncate">{studentAddress}</strong>
                </p>
              </div>
            ) : currentCertType === 'CHARACTER' ? (
              <div className="text-xs sm:text-sm leading-relaxed sm:leading-loose font-serif py-2 px-1 sm:px-3">
                <p className="indent-6 sm:indent-8 text-justify">
                  This is to certify that Master / Kumari{' '}
                  <strong className="uppercase text-slate-950 font-sans border-b border-slate-500 px-2 font-bold">
                    {currentStudent.name}
                  </strong>
                  , Son / Daughter of Shri{' '}
                  <strong className="uppercase text-slate-950 font-sans border-b border-slate-500 px-2">
                    {studentFather}
                  </strong>{' '}
                  and Smt.{' '}
                  <strong className="uppercase text-slate-950 font-sans border-b border-slate-500 px-2">
                    {studentMother}
                  </strong>
                  , bearing Admission Number{' '}
                  <strong className="font-mono text-slate-950 font-sans border-b border-slate-500 px-2 font-bold">
                    {currentStudent.admissionNumber}
                  </strong>{' '}
                  and Registration Number{' '}
                  <strong className="font-mono text-slate-950 font-sans border-b border-slate-500 px-2">
                    {regNo}
                  </strong>
                  , has been a regular student of this institution studying in{' '}
                  <strong className="text-slate-950 font-sans border-b border-slate-500 px-2 font-bold">
                    {currentStudent.className}, Section {currentStudent.section}
                  </strong>{' '}
                  during the Academic Session <strong>{session}</strong>.
                </p>
                <p className="indent-6 sm:indent-8 mt-3 text-justify">
                  According to institutional admission records, his/her official date of birth is{' '}
                  <strong className="text-slate-950 font-sans font-bold">{currentStudent.dob || '—'}</strong>.
                  To the best of our knowledge and official institutional records, he/she bears an{' '}
                  <strong className="font-bold text-slate-950 underline">EXEMPLARY MORAL CHARACTER</strong> and pleasant conduct.
                  He/She has demonstrated active discipline, courteous demeanor, and cheerful participation in scholastic and co-curricular programs.
                </p>
                <p className="indent-6 sm:indent-8 mt-3 text-justify">
                  We wish him/her immense success, bright health, and outstanding prospects in all future academic pursuits.
                </p>
              </div>
            ) : (
              <div className="text-xs sm:text-sm leading-relaxed sm:leading-loose font-serif py-2 px-1 sm:px-3">
                <p className="indent-6 sm:indent-8 text-justify">
                  This is to certify that Master / Kumari{' '}
                  <strong className="uppercase text-slate-950 font-sans border-b border-slate-500 px-2 font-bold">
                    {currentStudent.name}
                  </strong>
                  , Son / Daughter of Shri{' '}
                  <strong className="uppercase text-slate-950 font-sans border-b border-slate-500 px-2">
                    {studentFather}
                  </strong>{' '}
                  and Smt.{' '}
                  <strong className="uppercase text-slate-950 font-sans border-b border-slate-500 px-2">
                    {studentMother}
                  </strong>
                  , bearing Admission Number{' '}
                  <strong className="font-mono text-slate-950 font-sans border-b border-slate-500 px-2 font-bold">
                    {currentStudent.admissionNumber}
                  </strong>{' '}
                  and Registration Number{' '}
                  <strong className="font-mono text-slate-950 font-sans border-b border-slate-500 px-2">
                    {regNo}
                  </strong>
                  , is a bonafide student of this institution currently enrolled in{' '}
                  <strong className="text-slate-950 font-sans border-b border-slate-500 px-2 font-bold">
                    {currentStudent.className}, Section {currentStudent.section}
                  </strong>{' '}
                  during the Academic Session <strong>{session}</strong>.
                </p>
                <p className="indent-6 sm:indent-8 mt-3 text-justify">
                  According to the school admission register, his/her official date of birth is{' '}
                  <strong className="text-slate-950 font-sans font-bold">{currentStudent.dob || '—'}</strong>.
                  His/Her registered permanent address is <strong className="font-sans text-slate-800">{studentAddress}</strong>.
                  He/She bears a good moral character.
                </p>
                <p className="indent-6 sm:indent-8 mt-3 text-justify">
                  This certificate is issued upon the request of the parent / guardian for official documentation, banking, passport, and educational verification purposes.
                </p>
              </div>
            )}

            {/* Institutional Signatures */}
            <div className="grid grid-cols-3 gap-3 sm:gap-6 text-center text-xs font-sans pt-3 sm:pt-4 mt-2 sm:mt-3 border-t border-slate-300">
              <div>
                <div className="h-6 border-b border-dashed border-slate-400 mx-3 sm:mx-6"></div>
                <span className="font-semibold block mt-1 text-slate-700 text-[11px]">Prepared By (Admin)</span>
              </div>
              <div>
                <div className="h-6 border-b border-dashed border-slate-400 mx-3 sm:mx-6"></div>
                <span className="font-semibold block mt-1 text-slate-700 text-[11px]">Checked by Registrar</span>
              </div>
              <div>
                <div className="h-6 border-b border-dashed border-slate-400 mx-3 sm:mx-6 flex items-center justify-center">
                  {sigSrc ? (
                    <img
                      src={sigSrc}
                      alt="Principal Signature"
                      className="max-h-6 max-w-[100px] object-contain"
                    />
                  ) : null}
                </div>
                <span className="font-bold block mt-1 text-slate-950 text-[11px]">{activeSettings.principalName || 'Principal'}</span>
                <span className="text-[9.5px] text-slate-500 block">Principal / Head of Institution</span>
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
