import React, { useState, useEffect } from 'react';
import { Download, Printer, X, Award, FileCheck, CheckCircle2, GraduationCap } from 'lucide-react';
import { SchoolSettings, Student, CertificateType } from '../../types';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';

interface PrintableCertificateModalProps {
  student: Student | null;
  certType: CertificateType;
  isOpen: boolean;
  onClose: () => void;
  settings: SchoolSettings;
}

export const PrintableCertificateModal: React.FC<PrintableCertificateModalProps> = ({
  student,
  certType: initialCertType,
  isOpen,
  onClose,
  settings,
}) => {
  const [currentCertType, setCurrentCertType] = useState<CertificateType>(initialCertType || 'BONAFIDE');

  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('certificate-modal-active');
      return () => {
        document.body.classList.remove('certificate-modal-active');
      };
    }
  }, [isOpen]);

  if (!isOpen || !student) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = () => {
    const certTitle = `${currentCertType}_Certificate_${student.admissionNumber}_${student.name.replace(/\s+/g, '_')}`;
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>${certTitle}</title>
          <style>
            body { font-family: 'Times New Roman', Times, serif; padding: 40px; background: #fff; color: #000; }
            .border-box { border: 4px double #1e293b; padding: 40px; max-width: 800px; margin: 0 auto; }
            .header { text-align: center; border-bottom: 2px solid #334155; padding-bottom: 16px; margin-bottom: 24px; }
            .header h1 { margin: 0; font-size: 26px; text-transform: uppercase; letter-spacing: 1px; }
            .header p { margin: 4px 0; font-size: 13px; font-family: sans-serif; color: #475569; }
            .badge { display: inline-block; border: 2px solid #000; padding: 6px 20px; font-weight: bold; font-size: 16px; text-transform: uppercase; margin-top: 12px; font-family: sans-serif; background: #f8fafc; }
            .meta { display: flex; justify-content: space-between; font-family: sans-serif; font-size: 13px; margin-bottom: 24px; }
            .content { font-size: 16px; line-height: 2.2; text-align: justify; }
            .content strong { text-decoration: underline; }
            .footer { margin-top: 60px; display: flex; justify-content: space-between; text-align: center; font-family: sans-serif; font-size: 13px; }
            .sig-line { width: 160px; border-top: 1px dashed #000; margin-bottom: 6px; }
          </style>
        </head>
        <body>
          <div class="border-box">
            <div class="header">
              <img src="${getSchoolLogoSrc(settings.schoolLogo)}" style="max-height: 70px; margin-bottom: 8px; object-fit: contain;" />
              <h1>${settings.schoolName}</h1>
              <p>${settings.schoolAddress}</p>
              <p>Affiliated to ${settings.affiliatedBoard || 'BSEB'} (CBSE Pattern) • Affiliation Code: ${settings.affiliationCode || settings.affiliationNumber || '10030206405'} • School Code: ${settings.schoolCode}</p>
              <div class="badge">
                ${currentCertType === 'TC' ? 'TRANSFER CERTIFICATE / SCHOOL LEAVING CERTIFICATE' : currentCertType === 'CHARACTER' ? 'CHARACTER & CONDUCT CERTIFICATE' : 'BONAFIDE STUDY CERTIFICATE'}
              </div>
            </div>
            <div class="meta" style="align-items: center;">
              <div>
                <div>Certificate No: <strong>${currentCertType}/2026/${student.admissionNumber}</strong></div>
                <div>Date of Issue: <strong>${new Date().toLocaleDateString('en-GB')}</strong></div>
              </div>
              ${student.photo ? `<img src="${fileUploadService.getFileUrl(student.photo)}" style="width: 70px; height: 85px; object-fit: cover; border: 1px solid #94a3b8;" />` : ''}
            </div>
            <div class="content">
              ${currentCertType === 'TC' ? `
                1. Name of Pupil: <strong>${student.name}</strong><br/>
                2. Father's / Guardian's Name: <strong>${student.fatherName || student.parentName}</strong><br/>
                3. Mother's Name: <strong>${student.motherName || 'N/A'}</strong><br/>
                4. Admission Number: <strong>${student.admissionNumber}</strong> | Roll Number: <strong>${student.rollNumber}</strong><br/>
                5. Date of Birth: <strong>${student.dob}</strong><br/>
                6. Class in which student last studied: <strong>${student.className} (${student.section})</strong><br/>
                7. Academic Session: <strong>${student.academicSession || settings.currentAcademicSession}</strong><br/>
                8. Dues Clearance: <strong>All school dues paid in full up to date</strong><br/>
                9. General Conduct: <strong>EXEMPLARY & VERY GOOD</strong><br/>
                10. Reason for Leaving: <strong>Course completion / Transfer on parent request</strong>
              ` : currentCertType === 'CHARACTER' ? `
                This is to certify that Master / Kumari <strong>${student.name}</strong>, Son/Daughter of <strong>${student.fatherName || student.parentName}</strong>, bearing Admission Number <strong>${student.admissionNumber}</strong>, has been a bonafide student of this school studying in <strong>${student.className} (${student.section})</strong> during the academic session <strong>${student.academicSession || settings.currentAcademicSession}</strong>.<br/><br/>
                During his/her tenure at this institution, his/her conduct and moral character have been found to be <strong>EXEMPLARY AND COMMENDABLE</strong>. He/She has actively participated in curricular and co-curricular programs with keen interest.<br/><br/>
                We wish him/her success and prosperity in all future academic endeavors.
              ` : `
                This is to certify that Master / Kumari <strong>${student.name}</strong>, Son/Daughter of <strong>${student.fatherName || student.parentName}</strong> and <strong>${student.motherName || 'Guardian'}</strong>, bearing Admission Number <strong>${student.admissionNumber}</strong> and Registration Number <strong>${student.registrationNumber}</strong>, is a bonafide student of <strong>${settings.schoolName}</strong>.<br/><br/>
                He/She is currently enrolled and studying in <strong>${student.className}, Section ${student.section}</strong> during the academic session <strong>${student.academicSession || settings.currentAcademicSession}</strong>.<br/><br/>
                According to the school admission register, his/her official date of birth is <strong>${student.dob}</strong>. This certificate is issued on the request of the parent for official and verified institutional purposes.
              `}
            </div>
            <div class="footer">
              <div><div class="sig-line"></div>Prepared By</div>
              <div><div class="sig-line"></div>Verified By Registrar</div>
              <div><div class="sig-line"></div><strong>${settings.principalName}</strong><br/>Principal / Head of School</div>
            </div>
          </div>
          <script>
            window.onload = function() { window.print(); }
          </script>
        </body>
        </html>
      `);
      printWindow.document.close();
    }
  };

  return (
    <div className="certificate-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl my-6 overflow-hidden flex flex-col print:border-none print:shadow-none print:max-w-none print:w-full print:m-0">
        {/* Controls Ribbon */}
        <div className="px-6 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3">
            <Award className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <span className="text-xs font-bold block text-white">Institutional Certificate Generator</span>
              <span className="text-[11px] text-slate-300">
                Student: {student.name} • Adm: {student.admissionNumber}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Certificate Type Selector */}
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700 text-xs">
              <button
                type="button"
                onClick={() => setCurrentCertType('BONAFIDE')}
                className={`px-2.5 py-1 rounded font-medium transition-colors ${
                  currentCertType === 'BONAFIDE' ? 'bg-blue-600 text-white font-bold' : 'text-slate-300 hover:text-white'
                }`}
              >
                Bonafide
              </button>
              <button
                type="button"
                onClick={() => setCurrentCertType('CHARACTER')}
                className={`px-2.5 py-1 rounded font-medium transition-colors ${
                  currentCertType === 'CHARACTER' ? 'bg-blue-600 text-white font-bold' : 'text-slate-300 hover:text-white'
                }`}
              >
                Character
              </button>
              <button
                type="button"
                onClick={() => setCurrentCertType('TC')}
                className={`px-2.5 py-1 rounded font-medium transition-colors ${
                  currentCertType === 'TC' ? 'bg-blue-600 text-white font-bold' : 'text-slate-300 hover:text-white'
                }`}
              >
                Transfer (TC)
              </button>
            </div>

            <button
              onClick={handleDownload}
              className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 font-semibold text-xs flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded transition-colors ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Certificate Sheet with Responsive Horizontal Scroll Container */}
        <div className="overflow-x-auto p-2 sm:p-4">
          <div className="min-w-[620px] print:min-w-0 p-6 sm:p-10 font-serif text-slate-900 bg-white border-8 border-double border-slate-800 m-2 sm:m-4 print:m-0 shadow-xs">
            {/* School Header */}
            <div className="text-center border-b-2 border-slate-600 pb-5 mb-6">
            <div className="flex justify-center mb-2">
              {getSchoolLogoSrc(settings.schoolLogo) ? (
                <img
                  src={getSchoolLogoSrc(settings.schoolLogo)}
                  alt={settings.schoolName}
                  className="h-16 w-16 object-contain border border-slate-200 rounded-lg p-0.5"
                  referrerPolicy="no-referrer"
                  onError={handleLogoError}
                />
              ) : (
                <div className="h-16 w-16 rounded-lg bg-blue-900 text-amber-300 flex items-center justify-center border border-slate-200 p-0.5">
                  <GraduationCap className="w-8 h-8 text-amber-400" />
                </div>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-wider text-slate-900">
              {settings.schoolName}
            </h2>
            <p className="text-xs font-sans text-slate-700 mt-1">{settings.schoolAddress}</p>
            <p className="text-[11px] font-sans text-slate-500">
              Affiliated to {settings.affiliatedBoard || 'BSEB'} (CBSE Pattern) • Affiliation Code: {settings.affiliationCode || settings.affiliationNumber || '10030206405'} • School Code: {settings.schoolCode}
            </p>
            <div className="mt-4 inline-block border-2 border-slate-900 px-6 py-1 text-sm font-bold uppercase tracking-widest bg-slate-50 font-sans shadow-2xs">
              {currentCertType === 'TC'
                ? 'TRANSFER CERTIFICATE / SCHOOL LEAVING CERTIFICATE'
                : currentCertType === 'CHARACTER'
                ? 'CHARACTER & CONDUCT CERTIFICATE'
                : 'BONAFIDE STUDY CERTIFICATE'}
            </div>
          </div>

          {/* Certificate Number & Date */}
          <div className="flex items-center justify-between text-xs font-sans mb-6 text-slate-700">
            <div>
              <p>
                Cert Ref No:{' '}
                <strong className="font-mono text-slate-900">
                  {currentCertType}/2026/{student.admissionNumber}
                </strong>
              </p>
              <p className="mt-1">
                Date of Issue: <strong className="text-slate-900">{new Date().toLocaleDateString('en-GB')}</strong>
              </p>
            </div>
            {student.photo && fileUploadService.getFileUrl(student.photo) ? (
              <img
                src={fileUploadService.getFileUrl(student.photo)}
                alt={student.name}
                className="w-16 h-20 object-cover border border-slate-400 rounded shadow-2xs"
                referrerPolicy="no-referrer"
              />
            ) : null}
          </div>

          {/* Certificate Body */}
          {currentCertType === 'TC' ? (
            <div className="space-y-3 text-xs leading-relaxed font-sans">
              <p>
                1. Name of the Pupil:{' '}
                <strong className="uppercase border-b border-slate-400 pb-0.5 px-2 text-slate-900 font-bold">
                  {student.name}
                </strong>
              </p>
              <p>
                2. Father's / Guardian's Name:{' '}
                <strong className="uppercase border-b border-slate-400 pb-0.5 px-2 text-slate-900">
                  {student.fatherName || student.parentName}
                </strong>
              </p>
              <p>
                3. Mother's Name:{' '}
                <strong className="uppercase border-b border-slate-400 pb-0.5 px-2 text-slate-900">
                  {student.motherName || 'Verified Guardian'}
                </strong>
              </p>
              <p>
                4. Nationality: <strong className="border-b border-slate-400 pb-0.5 px-2">Indian</strong>
                {'   '}Category: <strong className="border-b border-slate-400 pb-0.5 px-2">{student.category || 'GENERAL'}</strong>
              </p>
              <p>
                5. Institutional Admission Number:{' '}
                <strong className="font-mono border-b border-slate-400 pb-0.5 px-2">{student.admissionNumber}</strong>
                {'   '}Class Roll No:{' '}
                <strong className="font-mono border-b border-slate-400 pb-0.5 px-2">{student.rollNumber}</strong>
              </p>
              <p>
                6. Date of Birth (in figures):{' '}
                <strong className="border-b border-slate-400 pb-0.5 px-2">{student.dob}</strong>
              </p>
              <p>
                7. Class in which pupil last studied:{' '}
                <strong className="border-b border-slate-400 pb-0.5 px-2">{student.className} ({student.section})</strong>
              </p>
              <p>
                8. School / Board Annual Examination last taken with result:{' '}
                <strong className="border-b border-slate-400 pb-0.5 px-2">PROMOTED / PASSED</strong>
              </p>
              <p>
                9. Month up to which the pupil has paid school dues:{' '}
                <strong className="border-b border-slate-400 pb-0.5 px-2">ALL DUES CLEARED IN FULL</strong>
              </p>
              <p>
                10. General Conduct: <strong className="border-b border-slate-400 pb-0.5 px-2">VERY GOOD & EXEMPLARY</strong>
              </p>
              <p>
                11. Reason for leaving the school:{' '}
                <strong className="border-b border-slate-400 pb-0.5 px-2">Parent Transfer / Relocation</strong>
              </p>
            </div>
          ) : currentCertType === 'CHARACTER' ? (
            <div className="text-sm leading-loose font-serif py-6 px-4">
              <p className="indent-8 text-justify">
                This is to certify that Master / Kumari{' '}
                <strong className="uppercase text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.name}
                </strong>
                , Son / Daughter of{' '}
                <strong className="uppercase text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.fatherName || student.parentName}
                </strong>
                , bearing Admission Number{' '}
                <strong className="font-mono text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.admissionNumber}
                </strong>{' '}
                and Registration Number{' '}
                <strong className="font-mono text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.registrationNumber}
                </strong>
                , is a regular bonafide student of this institution studying in{' '}
                <strong className="text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.className}, Section {student.section}
                </strong>{' '}
                during the Academic Session <strong>{student.academicSession || settings.currentAcademicSession}</strong>.
              </p>
              <p className="indent-8 mt-4 text-justify">
                To the best of our knowledge and official institutional records, he/she bears a{' '}
                <strong className="font-bold text-slate-900 underline">GOOD MORAL CHARACTER</strong> and pleasant conduct.
                He/She has demonstrated discipline, courteous demeanor, and active participation in institutional activities.
              </p>
              <p className="indent-8 mt-4 text-justify">
                We wish him/her immense success and bright prospects in all future academic pursuits.
              </p>
            </div>
          ) : (
            <div className="text-sm leading-loose font-serif py-6 px-4">
              <p className="indent-8 text-justify">
                This is to certify that Master / Kumari{' '}
                <strong className="uppercase text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.name}
                </strong>
                , Son / Daughter of{' '}
                <strong className="uppercase text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.fatherName || student.parentName}
                </strong>
                , bearing Admission Number{' '}
                <strong className="font-mono text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.admissionNumber}
                </strong>{' '}
                and Registration Number{' '}
                <strong className="font-mono text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.registrationNumber}
                </strong>
                , is a bona fide student of this institution currently enrolled in{' '}
                <strong className="text-slate-900 font-sans border-b border-slate-500 px-2">
                  {student.className}, Section {student.section}
                </strong>{' '}
                during the Academic Session <strong>{student.academicSession || settings.currentAcademicSession}</strong>.
              </p>
              <p className="indent-8 mt-4 text-justify">
                According to the school admission records, his/her date of birth is{' '}
                <strong className="text-slate-900 font-sans">{student.dob}</strong>. He/She bears a good moral character.
                This certificate is issued on the request of the parent for official verification and record purposes.
              </p>
            </div>
          )}

          {/* Institutional Signatures */}
          <div className="grid grid-cols-3 gap-6 text-center text-xs font-sans pt-14 mt-8 border-t border-slate-300">
            <div>
              <div className="h-8 border-b border-dashed border-slate-400 mx-6"></div>
              <span className="font-semibold block mt-1 text-slate-700">Prepared By (Admin)</span>
            </div>
            <div>
              <div className="h-8 border-b border-dashed border-slate-400 mx-6"></div>
              <span className="font-semibold block mt-1 text-slate-700">Checked by Academic Registrar</span>
            </div>
            <div>
              <div className="h-8 border-b border-dashed border-slate-400 mx-6 flex items-center justify-center">
                {settings.principalSignature ? (
                  <img
                    src={fileUploadService.getFileUrl(settings.principalSignature)}
                    alt="Principal Signature"
                    className="max-h-8 max-w-[120px] object-contain"
                  />
                ) : null}
              </div>
              <span className="font-bold block mt-1 text-slate-900">{settings.principalName}</span>
              <span className="text-[10px] text-slate-500 block">Principal / Head of Institution</span>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
