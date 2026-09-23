import React, { useRef } from 'react';
import {
  CheckCircle2,
  Printer,
  UserCheck,
  Users,
  Sparkles,
  ArrowRight,
  School,
  Calendar,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Student } from '../../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../../constants/schoolLogo';
import { api } from '../../../services/api';

interface AdmissionSuccessPageProps {
  student: Student;
  onViewProfile: () => void;
  onGoToList: () => void;
  onAdmitAnother?: () => void;
}

export const AdmissionSuccessPage: React.FC<AdmissionSuccessPageProps> = ({
  student,
  onViewProfile,
  onGoToList,
  onAdmitAnother,
}) => {
  const settings = api.getSettings();
  const printAreaRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 animate-fadeIn py-2">
      {/* On-screen celebratory success view (hidden during print) */}
      <div className="print:hidden space-y-6 text-center max-w-xl mx-auto">
        <div className="inline-flex p-3.5 bg-emerald-100 text-emerald-600 rounded-2xl shadow-inner mx-auto ring-8 ring-emerald-50">
          <CheckCircle2 className="w-12 h-12 stroke-[2.5]" />
        </div>

        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 inline-block mb-2">
            Institutional Enrollment Verified
          </span>
          <h3 className="text-2xl font-black text-slate-900 tracking-tight">
            Admission Successfully Completed
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            The candidate has been officially admitted into {settings.schoolName || 'Residential PDS Public School'}.
            Student record and unique identifiers have been generated.
          </p>
        </div>

        {/* Detailed Credential Card */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 shadow-xs text-left space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Candidate Name</span>
              <h4 className="text-base font-black text-slate-900">{student.name}</h4>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Academic Session</span>
              <span className="text-xs font-bold text-slate-700 bg-slate-200/80 px-2 py-0.5 rounded">
                {student.academicSession}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-white p-3 rounded-xl border border-slate-200">
              <span className="text-slate-400 text-[10px] block uppercase font-semibold">Admission No.</span>
              <strong className="text-blue-700 font-mono text-sm font-black">{student.admissionNumber}</strong>
            </div>
            <div className="bg-white p-3 rounded-xl border border-slate-200">
              <span className="text-slate-400 text-[10px] block uppercase font-semibold">Class Roll No.</span>
              <strong className="text-emerald-700 text-sm font-black">#{student.rollNumber}</strong>
            </div>
            <div className="bg-white p-3 rounded-xl border border-slate-200">
              <span className="text-slate-400 text-[10px] block uppercase font-semibold">Class Enrolled</span>
              <strong className="text-slate-900 font-bold">{student.className}</strong>
            </div>
            <div className="bg-white p-3 rounded-xl border border-slate-200">
              <span className="text-slate-400 text-[10px] block uppercase font-semibold">Section</span>
              <strong className="text-slate-900 font-bold">Section {student.section}</strong>
            </div>
          </div>

          {/* Portal Access Handover Box */}
          <div className="bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200/80 rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between pb-1.5 border-b border-blue-100">
              <span className="font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Active Portal Login Credentials
              </span>
              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                ACTIVATED
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
              <div className="bg-white/80 p-2.5 rounded-lg border border-blue-100">
                <span className="text-[10px] font-bold text-blue-900 block">Student Portal Login:</span>
                <div className="font-mono text-xs text-slate-800 mt-0.5">
                  ID: <strong className="text-blue-700 font-black">{student.admissionNumber}</strong> / {student.registrationNumber}
                </div>
                <div className="font-mono text-[11px] text-slate-600">
                  Password: <strong className="text-slate-800">{student.dob}</strong> (DOB)
                </div>
              </div>
              <div className="bg-white/80 p-2.5 rounded-lg border border-purple-100">
                <span className="text-[10px] font-bold text-purple-900 block">Parent Portal Login:</span>
                <div className="font-mono text-xs text-slate-800 mt-0.5">
                  ID: <strong className="text-purple-700 font-black">{student.parentPhone || student.fatherMobile || student.mobile || 'Registered Mobile'}</strong>
                </div>
                <div className="font-mono text-[11px] text-slate-600">
                  Password: <strong className="text-purple-800">PDS123</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-1 text-[11px] text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>Father / Guardian: <strong className="text-slate-700">{student.parentName || student.fatherName || 'Parent'}</strong></span>
            <span>Registration Code: <strong className="font-mono text-slate-700">{student.registrationNumber}</strong></span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2 flex-wrap">
          {onAdmitAnother && (
            <button
              type="button"
              onClick={onAdmitAnother}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Admit Another Student</span>
            </button>
          )}

          <button
            type="button"
            onClick={onViewProfile}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-md shadow-blue-700/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <UserCheck className="w-4 h-4" />
            <span>View Student Profile</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-md shadow-slate-900/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Admission Details</span>
          </button>

          <button
            type="button"
            onClick={onGoToList}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>Go to Student List</span>
          </button>
        </div>
      </div>

      {/* Printable Official Admission Receipt / Slip (styled for printer paper) */}
      <div
        ref={printAreaRef}
        className="hidden print:block font-sans text-slate-900 p-6 max-w-2xl mx-auto border border-slate-300 rounded-xl"
      >
        {/* School Header */}
        <div className="flex items-center gap-4 pb-4 border-b-2 border-slate-800">
          {getSchoolLogoSrc(settings.schoolLogo) ? (
            <img
              src={getSchoolLogoSrc(settings.schoolLogo)}
              alt="School Logo"
              className="w-16 h-16 object-contain"
              onError={handleLogoError}
            />
          ) : (
            <div className="w-16 h-16 rounded bg-blue-900 text-amber-300 flex items-center justify-center shrink-0">
              <School className="w-8 h-8 text-amber-400" />
            </div>
          )}
          <div className="flex-1 text-center">
            <h1 className="text-xl font-black uppercase tracking-tight text-slate-950">
              {settings.schoolName || 'Residential PDS Public School'}
            </h1>
            <p className="text-xs text-slate-600 font-medium">
              {settings.schoolAddress || 'Shahpur Road, Sheohar, Bihar - 843329'}
            </p>
            <p className="text-[10px] text-slate-500 font-mono mt-0.5">
              Affiliation Code: {settings.affiliationCode || settings.affiliationNumber || '10030206405'} ({settings.affiliatedBoard || 'CBSE'}) • Phone: {(settings.headerContacts && settings.headerContacts.join(', ')) || settings.contactNumber || '9507595491, 8271676713'} • Email: {settings.email || 'residentialpdspublicschool@gmail.com'}
            </p>
          </div>
        </div>

        {/* Title Badge */}
        <div className="text-center py-3 bg-slate-100 my-3 rounded-lg border border-slate-200">
          <h2 className="text-sm font-black uppercase tracking-widest text-slate-900">
            OFFICIAL ADMISSION RECEIPT & DOSSIER SLIP
          </h2>
          <span className="text-[10px] text-slate-600 font-bold">
            Academic Session: {student.academicSession}
          </span>
        </div>

        {/* Key Identifiers */}
        <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-300 rounded-lg text-xs mb-4">
          <div>
            <span className="text-[9px] text-slate-500 uppercase block font-semibold">Admission Number</span>
            <strong className="text-sm font-mono text-slate-950">{student.admissionNumber}</strong>
          </div>
          <div>
            <span className="text-[9px] text-slate-500 uppercase block font-semibold">Registration Code</span>
            <strong className="font-mono text-slate-900">{student.registrationNumber}</strong>
          </div>
          <div>
            <span className="text-[9px] text-slate-500 uppercase block font-semibold">Class Roll No.</span>
            <strong className="text-sm font-bold text-slate-950">#{student.rollNumber}</strong>
          </div>
        </div>

        {/* Student & Academic Particulars Table */}
        <table className="w-full text-xs border-collapse border border-slate-300 mb-4">
          <tbody>
            <tr className="border-b border-slate-200">
              <td className="p-2 font-bold bg-slate-50 w-1/3 border-r border-slate-300">Candidate's Full Name</td>
              <td className="p-2 font-bold text-slate-950 uppercase">{student.name}</td>
            </tr>
            <tr className="border-b border-slate-200">
              <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Class & Section</td>
              <td className="p-2 font-bold">{student.className} (Section {student.section})</td>
            </tr>
            <tr className="border-b border-slate-200">
              <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Date of Birth & Gender</td>
              <td className="p-2">{student.dob} • {student.gender}</td>
            </tr>
            <tr className="border-b border-slate-200">
              <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Father's Name & Occupation</td>
              <td className="p-2">{student.fatherName || student.parentName} ({student.fatherOccupation || 'N/A'})</td>
            </tr>
            <tr className="border-b border-slate-200">
              <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Mother's Name & Occupation</td>
              <td className="p-2">{student.motherName || 'N/A'} ({student.motherOccupation || 'Homemaker'})</td>
            </tr>
            <tr className="border-b border-slate-200">
              <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Contact Mobile</td>
              <td className="p-2 font-mono font-bold">{student.parentPhone || student.fatherMobile || student.mobile}</td>
            </tr>
            <tr className="border-b border-slate-200">
              <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Address & District</td>
              <td className="p-2">{student.address}, {student.city}, {student.state} - {student.pincode}</td>
            </tr>
            <tr className="border-b border-slate-200">
              <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Religion & Category</td>
              <td className="p-2">{student.religion || 'N/A'} • {student.category || 'GENERAL'}</td>
            </tr>
            <tr>
              <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Date of Admission</td>
              <td className="p-2">{student.admissionDate}</td>
            </tr>
          </tbody>
        </table>

        {/* Signatures */}
        <div className="pt-12 grid grid-cols-2 gap-8 text-center text-xs">
          <div>
            <div className="border-t border-slate-400 pt-1 font-bold text-slate-800">
              Parent / Guardian Signature
            </div>
          </div>
          <div>
            <div className="border-t border-slate-400 pt-1 font-bold text-slate-800">
              Principal / Admission Incharge
            </div>
            <span className="text-[10px] text-slate-500">Residential PDS Public School, Sheohar</span>
          </div>
        </div>
      </div>
    </div>
  );
};
