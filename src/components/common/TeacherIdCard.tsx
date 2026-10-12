import React, { useEffect, useState } from 'react';
import {
  Phone,
  Mail,
  Globe,
  MapPin,
  ShieldCheck,
  GraduationCap,
  Calendar,
  Briefcase,
  Award,
  UserCheck,
  Droplet,
} from 'lucide-react';
import { SchoolSettings, TeacherStaff } from '../../types';
import { generateStaffQRCode } from '../../utils/qrcodeHelper';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';

interface TeacherIdCardProps {
  staff: TeacherStaff;
  settings: SchoolSettings;
  side?: 'front' | 'back' | 'both';
  idPrefix?: string;
}

export const TeacherIdCard: React.FC<TeacherIdCardProps> = React.memo(({
  staff,
  settings,
  side = 'both',
  idPrefix = 'staff-card',
}) => {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [photoError, setPhotoError] = useState(false);
  const [sigError, setSigError] = useState(false);

  const schoolName = settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';
  const schoolAddress = settings.schoolAddress || 'BRC Near Shahpur Road, Sheohar, Bihar - 843329';
  const affiliationCode = settings.affiliationCode || settings.affiliationNumber || '10030206405';
  const contactPhone = settings.contactNumber || '95075 95491';
  const contactEmail = settings.email || 'contact@residentialpdssheohar.edu.in';
  const website = settings.website || 'https://residentialpdssheohar.edu.in';

  // Dynamic principal signature from school settings
  const principalSignatureSrc = settings.principalSignature
    ? fileUploadService.getFileUrl(settings.principalSignature)
    : null;

  // Reset image errors when staff identity changes
  useEffect(() => {
    setPhotoError(false);
  }, [staff?.id, staff?.photo, staff?.photoFileKey]);

  useEffect(() => {
    setSigError(false);
  }, [settings?.principalSignature]);

  const staffId = staff?.id || '';
  const empId = staff?.employeeId || '';
  const staffName = staff?.name || '';
  const staffDesig = staff?.designation || '';
  const staffDept = staff?.department || 'ACADEMICS';
  const joiningDate = staff?.joiningDate || '';
  const emergencyContact = staff?.emergencyContact || staff?.phone || '';

  useEffect(() => {
    let isMounted = true;
    if (staffId || empId) {
      generateStaffQRCode({
        id: staffId || empId,
        employeeId: empId || staffId,
        name: staffName,
        designation: staffDesig,
        department: staffDept,
        joiningDate,
        emergencyContact,
        schoolName,
        affiliationCode,
      })
        .then((url) => {
          if (isMounted && url) {
            setQrCodeUrl(url);
          }
        })
        .catch((err) => {
          console.warn('[TeacherIdCard] QR generation warning:', err);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [staffId, empId, staffName, staffDesig, staffDept, joiningDate, emergencyContact, schoolName, affiliationCode]);

  if (!staff) return null;

  // Resolve staff photo URL
  const photoUrl = staff.photo || staff.photoFileKey
    ? fileUploadService.getFileUrl(staff.photo || staff.photoFileKey || '')
    : null;

  // Resolve department / subjects
  const deptDisplay = staff.department || 'ACADEMICS';
  const subjectsDisplay = staff.subjectExpertise && staff.subjectExpertise.length > 0
    ? staff.subjectExpertise.slice(0, 2).join(', ')
    : staff.assignedSubjects && staff.assignedSubjects.length > 0
    ? staff.assignedSubjects.slice(0, 2).join(', ')
    : null;

  // FRONT SIDE OF STAFF ID CARD
  const FrontSide = (
    <div
      id={`${idPrefix}-front`}
      className="w-[340px] h-[540px] shrink-0 bg-[#071626] text-white rounded-2xl shadow-2xl overflow-hidden flex flex-col justify-between relative select-none border border-[#1b334d] print:shadow-none print:border-[#0b1e36] print:break-inside-avoid"
      style={{
        boxSizing: 'border-box',
      }}
    >
      {/* Background Subtle Gradient & Accents */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#061423] via-[#091f36] to-[#05111c] pointer-events-none" />

      {/* Decorative Gold & Teal Curved Top Waves (SVG for crisp render in html2canvas) */}
      <svg
        className="absolute top-0 left-0 w-full h-32 pointer-events-none opacity-20"
        viewBox="0 0 340 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M0 0H340V90C280 120 180 80 100 110C40 130 0 100 0 100V0Z"
          fill="url(#goldTealGradFront)"
        />
        <defs>
          <linearGradient id="goldTealGradFront" x1="0" y1="0" x2="340" y2="128" gradientUnits="userSpaceOnUse">
            <stop stopColor="#F59E0B" />
            <stop offset="0.5" stopColor="#0EA5E9" />
            <stop offset="1" stopColor="#D97706" />
          </linearGradient>
        </defs>
      </svg>

      {/* FRONT HEADER */}
      <div className="relative z-10 pt-3 px-3 pb-1.5 text-center border-b border-amber-500/30 bg-[#061423]/90 backdrop-blur-xs">
        {/* School Logo & Institutional Name */}
        <div className="flex items-center justify-center gap-2 mb-1">
          {getSchoolLogoSrc(settings.schoolLogo) ? (
            <img
              src={getSchoolLogoSrc(settings.schoolLogo)}
              alt="School Logo"
              className="w-10 h-10 rounded-full border-2 border-amber-400 object-contain p-0.5 shrink-0 bg-white shadow-md"
              crossOrigin="anonymous"
              referrerPolicy="no-referrer"
              onError={handleLogoError}
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#0b2545] to-[#133e6f] border-2 border-amber-400 flex items-center justify-center shrink-0 shadow-md">
              <GraduationCap className="w-5 h-5 text-amber-400" />
            </div>
          )}

          <div className="flex-1 min-w-0 text-left">
            <h2 className="text-[12px] font-black uppercase tracking-tight text-white leading-tight">
              {schoolName}
            </h2>
            <p className="text-[7.5px] font-bold text-amber-400 tracking-wider uppercase mt-0.5">
              CBSE Affiliation Code: {affiliationCode}
            </p>
            <p className="text-[7px] text-slate-300 leading-none truncate mt-0.5">
              {schoolAddress}
            </p>
          </div>
        </div>

        {/* Golden Wave Badge Ribbon */}
        <div className="mt-1 py-0.5 px-3 rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-[#091b2c] flex items-center justify-center shadow-sm">
          <span className="text-[8.5px] font-black tracking-widest uppercase text-center">
            FACULTY / STAFF IDENTITY CARD
          </span>
        </div>
      </div>

      {/* FRONT BODY */}
      <div className="relative z-10 px-3.5 py-2 flex-1 flex flex-col items-center justify-between">
        {/* Staff Portrait Area - Increased size slightly as requested */}
        <div className="relative mt-1">
          {/* Dual Ring Golden/Navy Border */}
          <div className="w-[114px] h-[130px] rounded-xl p-[2.5px] bg-gradient-to-b from-amber-400 via-amber-300 to-amber-500 shadow-lg">
            <div className="w-full h-full rounded-[9px] overflow-hidden bg-[#0d2238] border border-[#061423] flex items-center justify-center">
              {photoUrl && !photoError ? (
                <img
                  src={photoUrl}
                  alt={staff.name}
                  className="w-full h-full object-cover object-top"
                  crossOrigin="anonymous"
                  onError={() => setPhotoError(true)}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#0f2d4d] to-[#071626] text-amber-300">
                  <span className="font-black text-3xl uppercase tracking-wider">
                    {staff.name ? staff.name.charAt(0) : 'T'}
                  </span>
                  <span className="text-[7.5px] font-bold tracking-widest text-slate-300 uppercase mt-1">
                    STAFF
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Blood Group Badge matching reference design */}
          {staff.bloodGroup && (
            <div className="absolute -bottom-2 -right-2.5 z-20 flex items-center gap-1 bg-[#c8102e] text-white px-2.5 py-0.5 rounded-full border-2 border-white shadow-md">
              <Droplet className="w-2.5 h-3 shrink-0" fill="#ffffff" color="#ffffff" />
              <span className="text-[10px] font-black tracking-wide leading-none pt-0.5">
                {staff.bloodGroup}
              </span>
            </div>
          )}
        </div>

        {/* Staff Name & Designation */}
        <div className="text-center w-full mt-1.5">
          <h3 className="text-[14.5px] font-black uppercase text-white tracking-wide leading-tight drop-shadow-sm truncate">
            {staff.name}
          </h3>
          <div className="inline-flex items-center gap-1.5 mt-0.5 px-2.5 py-0.5 rounded-md bg-[#0e2742] border border-amber-500/40 text-amber-300 text-[9.5px] font-bold uppercase tracking-wider shadow-xs">
            <Briefcase className="w-3 h-3 text-amber-400 shrink-0" />
            <span>{staff.designation}</span>
          </div>
        </div>

        {/* White/Off-White Information Panel with Golden Left Accent */}
        <div className="w-full bg-[#f8fafc] text-slate-900 rounded-xl p-2.5 shadow-md border-l-4 border-l-amber-500 border border-slate-200 mt-1.5 space-y-1">
          {/* Emp ID Row */}
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-1">
            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-tight flex items-center gap-1">
              <UserCheck className="w-3 h-3 text-slate-400" />
              Staff ID:
            </span>
            <span className="font-mono font-black text-[10px] text-[#071626] bg-amber-100/90 text-amber-950 px-2 py-0.5 rounded border border-amber-300">
              {staff.employeeId}
            </span>
          </div>

          {/* Qualification Row */}
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-1">
            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-tight flex items-center gap-1">
              <Award className="w-3 h-3 text-slate-400" />
              Qualification:
            </span>
            <span className="font-bold text-[9px] text-slate-800 text-right truncate max-w-[170px]">
              {staff.qualification || 'Graduate'}
            </span>
          </div>

          {/* Dept & Subject Row */}
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-1">
            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-tight flex items-center gap-1">
              <GraduationCap className="w-3 h-3 text-slate-400" />
              Dept / Subject:
            </span>
            <span className="font-bold text-[9px] text-slate-800 text-right truncate max-w-[170px]" title={subjectsDisplay || deptDisplay}>
              {deptDisplay}{subjectsDisplay ? ` · ${subjectsDisplay}` : ''}
            </span>
          </div>

          {/* Joining Date Row */}
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-tight flex items-center gap-1">
              <Calendar className="w-3 h-3 text-slate-400" />
              Joining Date:
            </span>
            <span className="font-semibold text-[9px] text-slate-800">
              {staff.joiningDate || 'Permanent'}
            </span>
          </div>
        </div>
      </div>

      {/* FRONT FOOTER (Signatures & Validity) */}
      <div className="relative z-10 px-3.5 py-1.5 bg-[#05111c]/95 border-t border-amber-500/40 flex items-end justify-between text-[8px]">
        <div>
          <span className="text-slate-400 block text-[7px] uppercase tracking-wider font-semibold">
            Card Valid Till
          </span>
          <span className="font-black text-amber-300 text-[8.5px] tracking-wide">
            31 MARCH 2027
          </span>
        </div>

        {/* Principal / Authorized Signature dynamically loaded from Settings */}
        <div className="text-center">
          <div className="w-28 border-b border-amber-400/60 pb-0.5 mb-0.5 min-h-[24px] flex items-center justify-center">
            {principalSignatureSrc && !sigError ? (
              <img
                src={principalSignatureSrc}
                alt="Principal Signature"
                className="max-h-6 max-w-[105px] object-contain"
                crossOrigin="anonymous"
                onError={() => setSigError(true)}
              />
            ) : (
              <span
                style={{ fontFamily: 'Georgia, serif' }}
                className="text-[10px] font-bold text-amber-300 italic tracking-wider block"
              >
                {settings.principalName || 'R. Sharma'}
              </span>
            )}
          </div>
          <span className="text-[7px] font-bold text-slate-300 uppercase tracking-tight block">
            Principal / Auth. Signatory
          </span>
        </div>
      </div>

      {/* Bottom Golden Curved Stripe */}
      <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-amber-300 to-amber-500" />
    </div>
  );

  // BACK SIDE OF STAFF ID CARD
  const BackSide = (
    <div
      id={`${idPrefix}-back`}
      className="w-[340px] h-[540px] shrink-0 bg-[#071626] text-white rounded-2xl shadow-2xl overflow-hidden flex flex-col justify-between relative select-none border border-[#1b334d] print:shadow-none print:border-[#0b1e36] print:break-inside-avoid"
      style={{
        boxSizing: 'border-box',
      }}
    >
      {/* Background Subtle Gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#061423] via-[#091f36] to-[#05111c] pointer-events-none" />

      {/* BACK HEADER */}
      <div className="relative z-10 pt-3 px-3.5 pb-2 text-center border-b border-amber-500/30 bg-[#061423]/90 backdrop-blur-xs">
        <div className="flex items-center justify-center gap-2">
          {getSchoolLogoSrc(settings.schoolLogo) ? (
            <img
              src={getSchoolLogoSrc(settings.schoolLogo)}
              alt="School Logo"
              className="w-6 h-6 rounded-full border border-amber-400 object-contain p-0.5 shrink-0 bg-white"
              crossOrigin="anonymous"
              referrerPolicy="no-referrer"
              onError={handleLogoError}
            />
          ) : (
            <div className="w-6 h-6 rounded-full bg-[#0b2545] border border-amber-400 flex items-center justify-center shrink-0">
              <GraduationCap className="w-3.5 h-3.5 text-amber-400" />
            </div>
          )}
          <h4 className="text-[11px] font-black uppercase tracking-tight text-white truncate">
            {schoolName}
          </h4>
        </div>
        <p className="text-[7.5px] font-bold text-amber-400 uppercase tracking-widest mt-1">
          STAFF DIRECTIVES & VERIFICATION
        </p>
      </div>

      {/* BACK BODY */}
      <div className="relative z-10 px-3.5 py-2.5 flex-1 flex flex-col items-center justify-between space-y-2">
        {/* Secure QR Code Box */}
        <div className="w-full bg-[#f8fafc] rounded-xl p-2.5 border-2 border-amber-400/80 shadow-md flex items-center gap-3">
          <div className="p-1 bg-white rounded-lg border border-slate-300 shrink-0 shadow-xs">
            {qrCodeUrl ? (
              <img
                src={qrCodeUrl}
                alt="Faculty QR Code"
                className="w-18 h-18 object-contain"
              />
            ) : (
              <div className="w-18 h-18 bg-slate-200 animate-pulse rounded flex items-center justify-center text-[8px] text-slate-500">
                Generating QR...
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 text-slate-900">
            <div className="flex items-center gap-1 text-emerald-700 font-extrabold text-[8.5px] uppercase tracking-wide">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>OFFICIAL VERIFIED STAFF</span>
            </div>
            <p className="text-[10px] font-black text-[#071626] uppercase mt-0.5 truncate">
              {staff.name}
            </p>
            <p className="text-[8.5px] font-semibold text-slate-600 truncate">
              {staff.employeeId} · {staff.designation}
            </p>
            <p className="text-[7px] text-slate-500 mt-1 leading-tight">
              Scan with camera to verify institutional credentials. Contains no sensitive private tokens.
            </p>
          </div>
        </div>

        {/* Institutional Terms & Conditions - 2 to 3 short lines with larger text size */}
        <div className="w-full bg-[#0b2238]/95 rounded-xl border border-amber-500/30 p-2.5 shadow-sm space-y-1">
          <p className="font-black text-amber-400 text-[8.5px] uppercase tracking-wider flex items-center gap-1">
            <span>Terms & Conditions:</span>
          </p>
          <ol className="list-decimal pl-3.5 space-y-1 text-slate-200 text-[9px] font-medium leading-normal">
            <li>This card is institutional property and must be worn visibly at all times on school campus.</li>
            <li>Report loss of this card immediately to the School Administrative Office.</li>
            <li>Card is strictly non-transferable and must be surrendered upon separation from school.</li>
          </ol>
        </div>

        {/* Official Authorized / Principal Signatory Section */}
        <div className="w-full bg-[#061423]/90 rounded-xl p-2.5 border border-amber-500/30 flex items-center justify-between">
          <div>
            <span className="text-[7.5px] font-bold text-slate-400 uppercase tracking-wider block">
              Official Validation
            </span>
            <span className="text-[8.5px] font-semibold text-slate-200">
              {settings.principalName || 'Principal / Head of School'}
            </span>
          </div>
          <div className="text-center">
            <div className="h-8 min-w-[110px] border-b border-amber-400/80 flex items-center justify-center pb-0.5">
              {principalSignatureSrc && !sigError ? (
                <img
                  src={principalSignatureSrc}
                  alt="Principal Signature"
                  className="max-h-7 max-w-[120px] object-contain"
                  crossOrigin="anonymous"
                  onError={() => setSigError(true)}
                />
              ) : (
                <span
                  style={{ fontFamily: 'Georgia, serif' }}
                  className="text-[10.5px] font-bold text-amber-300 italic tracking-wider"
                >
                  {settings.principalName ? settings.principalName.split(' ')[0] + ' ' + (settings.principalName.split(' ')[1] || '') : 'R. Sharma'}
                </span>
              )}
            </div>
            <span className="text-[7px] font-bold text-amber-400 uppercase tracking-tight block mt-0.5">
              Principal / Authorized Signatory
            </span>
          </div>
        </div>

        {/* Contact & Residential Details */}
        <div className="w-full bg-[#f8fafc] text-slate-900 rounded-xl p-2 border border-slate-200 text-[8px] space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-600 flex items-center gap-1">
              <Phone className="w-2.5 h-2.5 text-amber-600" />
              Staff Contact:
            </span>
            <span className="font-mono font-bold text-slate-900">
              {staff.phone || contactPhone}
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200/80 pt-0.5">
            <span className="font-bold text-slate-600 flex items-center gap-1">
              <MapPin className="w-2.5 h-2.5 text-blue-600" />
              Address:
            </span>
            <span className="text-slate-800 text-[7.5px] truncate max-w-[190px] text-right font-medium">
              {staff.address ? `${staff.address}, ${staff.city || 'Sheohar'}` : 'Sheohar, Bihar - 843329'}
            </span>
          </div>
        </div>
      </div>

      {/* BACK FOOTER */}
      <div className="relative z-10 bg-[#05111c] text-white px-3 py-1.5 text-center text-[7px] leading-tight border-t border-amber-500/30 space-y-0.5">
        <p className="font-bold text-amber-300 tracking-wide uppercase">
          CAMPUS: {schoolAddress}
        </p>
        <div className="flex items-center justify-center gap-2 text-slate-300">
          <span>Ph: {contactPhone}</span>
          <span>•</span>
          <span>Email: {contactEmail}</span>
          <span>•</span>
          <span>Web: {website.replace('https://', '')}</span>
        </div>
      </div>

      {/* Bottom Golden Curved Accent */}
      <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-amber-300 to-amber-500" />
    </div>
  );

  return (
    <div className="flex flex-wrap items-center justify-center gap-6 print:gap-4 print:p-0">
      {(side === 'both' || side === 'front') && FrontSide}
      {(side === 'both' || side === 'back') && BackSide}
    </div>
  );
});
