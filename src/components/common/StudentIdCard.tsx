import React, { useEffect, useState } from 'react';
import { Phone, MapPin, Globe, Shield, AlertTriangle, GraduationCap } from 'lucide-react';
import { SchoolSettings, Student, TeacherStaff } from '../../types';
import { generateStudentQRCode } from '../../utils/qrcodeHelper';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { TeacherIdCard } from './TeacherIdCard';

interface StudentIdCardProps {
  student?: Student | null;
  staff?: TeacherStaff | null;
  settings: SchoolSettings;
  side?: 'front' | 'back' | 'both';
  scale?: number;
  idPrefix?: string;
}

export const StudentIdCard: React.FC<StudentIdCardProps> = ({
  student,
  staff,
  settings,
  side = 'both',
  idPrefix = 'card',
}) => {
  // If staff is provided without student, delegate to dedicated TeacherIdCard
  if (staff && !student) {
    return (
      <TeacherIdCard
        staff={staff}
        settings={settings}
        side={side}
        idPrefix={idPrefix}
      />
    );
  }

  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [imgError, setImgError] = useState(false);


  const isStudent = !!student;
  const target = student || staff;

  useEffect(() => {
    if (student) {
      generateStudentQRCode({
        id: student.id,
        admissionNumber: student.admissionNumber,
        name: student.name,
        className: student.className,
        section: student.section,
        rollNumber: student.rollNumber,
        dob: student.dob,
        bloodGroup: student.bloodGroup,
        emergencyContact: student.emergencyContact || student.parentPhone || '',
        schoolName: settings.schoolName,
      }).then(setQrCodeUrl);
    } else if (staff) {
      generateStudentQRCode({
        id: staff.id,
        admissionNumber: staff.employeeId,
        name: staff.name,
        className: staff.designation,
        section: staff.department,
        rollNumber: staff.employeeId,
        dob: staff.dob,
        bloodGroup: 'O+',
        emergencyContact: staff.phone,
        schoolName: settings.schoolName,
      }).then(setQrCodeUrl);
    }
  }, [student, staff, settings]);

  if (!target) return null;

  const fatherName = isStudent ? (student?.fatherName || student?.parentName || 'Mr. Guardian') : '';
  const motherName = isStudent ? (student?.motherName || 'Mrs. Guardian') : '';
  const contactNo = isStudent ? (student?.mobile || student?.parentPhone || student?.emergencyContact || '') : (staff?.phone || '');
  const emergencyNo = isStudent ? (student?.emergencyContact || student?.parentPhone || '') : (staff?.phone || '');
  const sessionYear = isStudent ? (student?.academicSession || settings.currentAcademicSession || '2026-2027') : settings.currentAcademicSession;

  // FRONT SIDE CARD
  const FrontSide = (
    <div
      id={`${idPrefix}-front`}
      className="w-[320px] h-[510px] bg-white rounded-2xl border-2 border-blue-950 shadow-xl overflow-hidden flex flex-col justify-between relative select-none print:shadow-none print:border-blue-900"
      style={{
        boxSizing: 'border-box',
        backgroundColor: '#ffffff',
      }}
    >
      {/* Top School Header */}
      <div className="bg-gradient-to-b from-blue-950 via-blue-900 to-blue-950 text-white pt-3 pb-2.5 px-3 text-center relative border-b-2 border-amber-400">
        <div className="flex items-center justify-center gap-2 mb-1">
          {getSchoolLogoSrc(settings.schoolLogo) ? (
            <img
              src={getSchoolLogoSrc(settings.schoolLogo)}
              alt="School Logo"
              className="w-8 h-8 rounded-full border border-amber-300 object-contain p-0.5 shrink-0 bg-white"
              referrerPolicy="no-referrer"
              onError={handleLogoError}
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-blue-900 border border-amber-300 flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4 text-amber-400" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <h2 className="text-[12.5px] font-black uppercase tracking-tight text-white leading-tight truncate">
              {settings.schoolName}
            </h2>
            <p className="text-[8px] font-bold text-amber-300 tracking-wide uppercase mt-0.5">
              (Govt. Recognised) • Affiliated to {settings.affiliatedBoard}
            </p>
          </div>
        </div>

        <div className="text-[7.5px] text-blue-100/90 leading-tight space-y-0.5 border-t border-blue-800/80 pt-1">
          <p className="truncate">{settings.schoolAddress}</p>
          <p className="font-semibold text-blue-200">
            District: Sheohar • Bihar - 843329 • Ph: {settings.contactNumber}
          </p>
        </div>
      </div>

      {/* Sub-header ribbon */}
      <div className="bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 text-slate-950 py-1 px-3 flex items-center justify-between text-[9px] font-black tracking-wider uppercase shadow-xs">
        <span>{isStudent ? 'STUDENT IDENTITY CARD' : 'FACULTY IDENTITY CARD'}</span>
        <span className="bg-blue-950 text-white px-2 py-0.5 rounded-full text-[8px] font-bold">
          {sessionYear}
        </span>
      </div>

      {/* Main Body */}
      <div className="p-3 flex-1 flex flex-col items-center justify-start space-y-2">
        {/* Photo Box */}
        <div className="relative mt-1">
          <div className="w-24 h-28 rounded-xl border-2 border-blue-900 overflow-hidden shadow-md bg-slate-100 flex items-center justify-center">
            {target.photo && fileUploadService.getFileUrl(target.photo) && !imgError ? (
              <img
                src={fileUploadService.getFileUrl(target.photo)}
                alt={target.name}
                className="w-full h-full object-cover"
                onError={() => setImgError(true)}
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-slate-200 text-slate-500">
                <span className="font-black text-2xl uppercase">{target.name.charAt(0)}</span>
                <span className="text-[8px] font-bold mt-1 text-slate-400">STUDENT</span>
              </div>
            )}
          </div>

          {/* Blood group floating badge */}
          {isStudent && student?.bloodGroup && (
            <div className="absolute -bottom-1.5 -right-2 bg-red-600 text-white font-black text-[9px] px-2 py-0.5 rounded-full shadow-md border border-white">
              {student.bloodGroup}
            </div>
          )}
        </div>

        {/* Student Full Name */}
        <div className="text-center w-full mt-1">
          <h3 className="text-[14px] font-black uppercase text-slate-900 tracking-wide leading-snug">
            {target.name}
          </h3>

          {/* Class & Roll badge */}
          {isStudent && student ? (
            <div className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-950 border border-blue-200 px-3 py-0.5 rounded-full text-[10px] font-bold mt-0.5">
              <span>{student.className}</span>
              <span className="text-blue-400">•</span>
              <span>SEC: {student.section}</span>
              <span className="text-blue-400">•</span>
              <span className="font-mono">ROLL: {student.rollNumber}</span>
            </div>
          ) : (
            <div className="inline-block bg-blue-50 text-blue-950 border border-blue-200 px-3 py-0.5 rounded-full text-[10px] font-bold mt-0.5">
              {staff?.designation} • {staff?.department}
            </div>
          )}
        </div>

        {/* Structured Info Grid */}
        <div className="w-full bg-slate-50/80 rounded-xl border border-slate-200 p-2 text-[10px] space-y-1">
          {isStudent && student ? (
            <>
              <div className="flex justify-between items-center border-b border-slate-200/60 pb-0.5">
                <span className="text-slate-500 font-semibold">Admission No:</span>
                <span className="font-mono font-black text-blue-900 bg-blue-100/60 px-1.5 py-0.2 rounded text-[10px]">
                  {student.admissionNumber}
                </span>
              </div>
              <div className="flex justify-between items-center border-b border-slate-200/60 pb-0.5">
                <span className="text-slate-500 font-semibold">Father's Name:</span>
                <span className="font-bold text-slate-800 truncate max-w-[170px] text-right">{fatherName}</span>
              </div>
              <div className="flex justify-between items-center border-b border-slate-200/60 pb-0.5">
                <span className="text-slate-500 font-semibold">Mother's Name:</span>
                <span className="font-bold text-slate-800 truncate max-w-[170px] text-right">{motherName}</span>
              </div>
              <div className="flex justify-between items-center border-b border-slate-200/60 pb-0.5">
                <span className="text-slate-500 font-semibold">DOB & Gender:</span>
                <span className="font-bold text-slate-800">{student.dob} • {student.gender || 'MALE'}</span>
              </div>
              <div className="flex justify-between items-center border-b border-slate-200/60 pb-0.5">
                <span className="text-slate-500 font-semibold">Reg / Roll No:</span>
                <span className="font-mono font-bold text-slate-900">{student.registrationNumber || `PDS${student.admissionNumber}`} • R:{student.rollNumber || '—'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-semibold">Contact No:</span>
                <span className="font-mono font-bold text-slate-900">{contactNo}</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex justify-between items-center border-b border-slate-200/60 pb-0.5">
                <span className="text-slate-500 font-semibold">Employee ID:</span>
                <span className="font-mono font-black text-blue-900">{staff?.employeeId}</span>
              </div>
              <div className="flex justify-between items-center border-b border-slate-200/60 pb-0.5">
                <span className="text-slate-500 font-semibold">Department:</span>
                <span className="font-bold text-slate-800">{staff?.department}</span>
              </div>
              <div className="flex justify-between items-center border-b border-slate-200/60 pb-0.5">
                <span className="text-slate-500 font-semibold">Mobile Phone:</span>
                <span className="font-mono font-bold text-slate-900">{staff?.phone}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-semibold">Joining Date:</span>
                <span className="font-bold text-slate-800">{staff?.joiningDate}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Card Footer: Signature & Validity */}
      <div className="px-3 pb-2 pt-1 border-t border-slate-200 bg-white flex items-end justify-between text-[8px]">
        <div>
          <span className="text-slate-400 block text-[7.5px]">CARD VALID TILL</span>
          <span className="font-bold text-blue-950 text-[9px]">31 MARCH 2027</span>
        </div>

        {/* Principal Signature */}
        <div className="text-center">
          <div className="w-24 border-b border-slate-700 pb-0.5 mb-0.5 min-h-[22px] flex items-center justify-center">
            {settings.principalSignature ? (
              <img
                src={fileUploadService.getFileUrl(settings.principalSignature)}
                alt="Principal Signature"
                className="max-h-5 max-w-[90px] object-contain"
              />
            ) : (
              <span
                style={{ fontFamily: 'cursive' }}
                className="text-[11px] font-bold text-blue-900 italic tracking-wider block"
              >
                {settings.principalName || 'R. Sharma'}
              </span>
            )}
          </div>
          <span className="text-[7.5px] font-bold text-slate-600 uppercase tracking-tight block">
            Principal / Auth. Signatory
          </span>
        </div>
      </div>

      {/* Bottom Color Stripe */}
      <div className="h-1.5 w-full bg-gradient-to-r from-blue-950 via-blue-800 to-blue-950" />
    </div>
  );

  // BACK SIDE CARD
  const BackSide = (
    <div
      id={`${idPrefix}-back`}
      className="w-[320px] h-[510px] bg-white rounded-2xl border-2 border-blue-950 shadow-xl overflow-hidden flex flex-col justify-between relative select-none print:shadow-none print:border-blue-900"
      style={{
        boxSizing: 'border-box',
        backgroundColor: '#ffffff',
      }}
    >
      {/* Top Header Ribbon */}
      <div className="bg-gradient-to-b from-blue-950 to-blue-900 text-white p-2.5 text-center border-b-2 border-amber-400">
        <div className="flex items-center justify-center gap-2">
          {getSchoolLogoSrc(settings.schoolLogo) ? (
            <img
              src={getSchoolLogoSrc(settings.schoolLogo)}
              alt="School Logo"
              className="w-5 h-5 rounded-full border border-amber-300 object-contain p-0.5 shrink-0 bg-white"
              referrerPolicy="no-referrer"
              onError={handleLogoError}
            />
          ) : (
            <div className="w-5 h-5 rounded-full bg-blue-900 border border-amber-300 flex items-center justify-center shrink-0">
              <GraduationCap className="w-3 h-3 text-amber-400" />
            </div>
          )}
          <h4 className="text-[11px] font-black uppercase tracking-tight text-white truncate">
            {settings.schoolName}
          </h4>
        </div>
        <p className="text-[7.5px] font-bold text-amber-300 uppercase tracking-widest mt-0.5">
          IDENTITY CARD RULES & DIRECTIVES
        </p>
      </div>

      {/* Main Body */}
      <div className="p-3 flex-1 flex flex-col items-center justify-between space-y-2">
        {/* Dynamic QR Code */}
        <div className="flex flex-col items-center justify-center p-2 rounded-xl bg-slate-50 border border-slate-200 w-full shadow-2xs">
          {qrCodeUrl && qrCodeUrl.trim() !== '' ? (
            <img
              src={qrCodeUrl}
              alt="Student QR Code"
              className="w-24 h-24 rounded-lg bg-white p-1 border border-slate-300 shadow-2xs"
            />
          ) : (
            <div className="w-24 h-24 bg-slate-200 animate-pulse rounded-lg flex items-center justify-center text-[10px] text-slate-500">
              Loading QR...
            </div>
          )}
          <span className="text-[8px] font-extrabold text-blue-950 tracking-wider uppercase mt-1.5 flex items-center gap-1">
            <Shield className="w-3 h-3 text-emerald-600" />
            SCAN FOR OFFICIAL VERIFICATION
          </span>
        </div>

        {/* Institutional Rules */}
        <div className="w-full bg-blue-50/60 rounded-xl border border-blue-100 p-2 text-[8px] text-slate-700 leading-relaxed space-y-1">
          <p className="font-bold text-blue-950 text-[8.5px] uppercase tracking-wider mb-0.5">
            Important Instructions:
          </p>
          <ol className="list-decimal pl-3 space-y-0.5">
            <li>This card is non-transferable and must be carried at all times within the school campus.</li>
            <li>Loss of this card must be reported immediately to the School Administrative Office.</li>
            <li>If found, please return to the school address or call the emergency contact number below.</li>
            <li>This card remains the property of the school and must be surrendered upon withdrawal/TC.</li>
          </ol>
        </div>

        {/* Emergency & Address Box */}
        <div className="w-full bg-slate-50 rounded-xl border border-slate-200 p-2 text-[8.5px] space-y-1">
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="w-3 h-3 text-red-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-slate-900 block">Emergency Contact:</span>
              <span className="font-mono font-bold text-red-700 text-[9px]">{emergencyNo}</span>
            </div>
          </div>

          <div className="flex items-start gap-1.5 border-t border-slate-200/80 pt-1">
            <MapPin className="w-3 h-3 text-blue-700 shrink-0 mt-0.5" />
            <div className="text-[8px] leading-tight">
              <span className="font-bold text-slate-900 block">Residential Address:</span>
              <span className="text-slate-600">
                {(() => {
                  // Join only the parts that exist; empty records rendered as ", , -".
                  const line = [target.address, target.city, target.state].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
                  const pin = String(target.pincode || '').trim();
                  const full = pin ? (line ? `${line} - ${pin}` : pin) : line;
                  return full || 'Not recorded';
                })()}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Back Footer */}
      <div className="bg-slate-900 text-white p-2 text-center text-[7.5px] leading-tight border-t border-slate-800 space-y-0.5">
        <p className="font-bold text-amber-300">
          CAMPUS: {settings.schoolAddress}
        </p>
        <div className="flex items-center justify-center gap-3 text-slate-300">
          <span>Ph: {settings.contactNumber}</span>
          <span>•</span>
          <span>Web: {settings.website}</span>
        </div>
      </div>

      {/* Bottom Color Stripe */}
      <div className="h-1.5 w-full bg-gradient-to-r from-blue-950 via-amber-400 to-blue-950" />
    </div>
  );

  return (
    <div className="flex flex-wrap items-center justify-center gap-6 print:gap-4 print:p-0">
      {(side === 'both' || side === 'front') && FrontSide}
      {(side === 'both' || side === 'back') && BackSide}
    </div>
  );
};
