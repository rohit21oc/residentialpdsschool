import React, { useState } from 'react';
import {
  CheckCircle2,
  Printer,
  UserCheck,
  Users,
  Sparkles,
  ShieldCheck,
  UserPlus,
  FileText,
  CreditCard,
} from 'lucide-react';
import { Student } from '../../../types';
import { api } from '../../../services/api';
import { fileUploadService } from '../../../services/fileUploadService';
import { PrintableAdmissionLetterModal } from '../PrintableAdmissionLetterModal';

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
  const [showAdmissionLetterModal, setShowAdmissionLetterModal] = useState<boolean>(false);

  const feeProfile = student.feeProfile || {
    totalOneTimeFee: 0,
    monthlyPayableAmount: 0,
    totalApplicableFee: 0,
  };

  const handleOpenAdmissionLetter = () => {
    setShowAdmissionLetterModal(true);
  };

  return (
    <div className="space-y-6 animate-fadeIn py-2">
      {/* On-screen celebratory success view */}
      <div className="space-y-6 text-center max-w-xl mx-auto">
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
            Student fee profile and admission letter credentials have been persisted.
          </p>
        </div>

        {/* Detailed Credential Card */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 shadow-xs text-left space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-3">
              {(student.photo || student.photoFileKey) && (
                <div className="w-12 h-14 rounded-lg bg-slate-200 border border-slate-300 overflow-hidden shrink-0 shadow-2xs">
                  <img
                    src={fileUploadService.getFileUrl(student.photo || student.photoFileKey)}
                    alt={student.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Candidate Name</span>
                <h4 className="text-base font-black text-slate-900">{student.name}</h4>
              </div>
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

          {/* Applicable Fee Summary Box */}
          <div className="bg-white border border-emerald-200/80 rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between pb-1.5 border-b border-emerald-100">
              <span className="font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wide text-[11px]">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                Configured Student Fee Structure
              </span>
              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                PERSISTED
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-left pt-1">
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                <span className="text-[9px] uppercase font-bold text-slate-500 block">Payable at Admission</span>
                <strong className="text-xs font-mono font-black text-blue-900">
                  ₹{feeProfile.totalOneTimeFee.toLocaleString('en-IN')}
                </strong>
              </div>
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                <span className="text-[9px] uppercase font-bold text-slate-500 block">Monthly Payable</span>
                <strong className="text-xs font-mono font-black text-emerald-800">
                  ₹{feeProfile.monthlyPayableAmount.toLocaleString('en-IN')}/mo
                </strong>
              </div>
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                <span className="text-[9px] uppercase font-bold text-slate-500 block">Total Annual Fee</span>
                <strong className="text-xs font-mono font-black text-slate-900">
                  ₹{feeProfile.totalApplicableFee.toLocaleString('en-IN')}
                </strong>
              </div>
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
          <button
            type="button"
            onClick={() => setShowAdmissionLetterModal(true)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-md shadow-blue-700/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Open Admission Letter</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdmissionLetter}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-md shadow-slate-900/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Admission Letter</span>
          </button>

          <button
            type="button"
            onClick={onViewProfile}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <UserCheck className="w-4 h-4" />
            <span>View Student Profile</span>
          </button>

          {onAdmitAnother && (
            <button
              type="button"
              onClick={onAdmitAnother}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Admit Another Student</span>
            </button>
          )}

          <button
            type="button"
            onClick={onGoToList}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-slate-500 hover:text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>Students List</span>
          </button>
        </div>
      </div>

      {/* Modal View for Admission Letter */}
      {showAdmissionLetterModal && (
        <PrintableAdmissionLetterModal
          isOpen={showAdmissionLetterModal}
          onClose={() => setShowAdmissionLetterModal(false)}
          student={student}
          settings={settings}
        />
      )}
    </div>
  );
};
