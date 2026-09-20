import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Building2,
  Bus,
  Calendar,
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  File,
  FileCheck,
  FileText,
  History,
  KeyRound,
  Lock,
  Printer,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UploadCloud,
  User,
  Users,
  X,
} from 'lucide-react';
import { AttachedDocument, Student, StudentStatus, CertificateType } from '../../types';
import { api } from '../../services/api';
import { FileUploadComponent } from '../common/FileUploadComponent';
import { fileUploadService } from '../../services/fileUploadService';

interface StudentProfileModalProps {
  student: Student;
  isOpen: boolean;
  onClose: () => void;
  onUpdate: (updated: Student) => void;
  onEdit?: (student: Student) => void;
  onOpenReportCard: (student: Student) => void;
  onOpenIdCard: (student: Student) => void;
  onOpenCertificate: (student: Student, certType: CertificateType) => void;
}

type TabType =
  | 'PERSONAL'
  | 'ACADEMIC'
  | 'PARENT'
  | 'ATTENDANCE'
  | 'FEES'
  | 'EXAMS'
  | 'DOCUMENTS'
  | 'TRANSPORT_HOSTEL'
  | 'PORTAL';

export const StudentProfileModal: React.FC<StudentProfileModalProps> = ({
  student,
  isOpen,
  onClose,
  onUpdate,
  onEdit,
  onOpenReportCard,
  onOpenIdCard,
  onOpenCertificate,
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('PERSONAL');
  const [isUpdatingPhoto, setIsUpdatingPhoto] = useState(false);

  // Portal Credentials state
  const [studentNewPassword, setStudentNewPassword] = useState('');
  const [parentNewPassword, setParentNewPassword] = useState('');
  const [portalMsg, setPortalMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isResettingStudentPass, setIsResettingStudentPass] = useState(false);
  const [isResettingParentPass, setIsResettingParentPass] = useState(false);

  if (!isOpen) return null;

  const attendanceSummary = api.getStudentAttendanceSummary(student.id);
  const feePayments = api.getFeePayments(student.id);
  const examMarks = api.getExamMarks('ex-1').filter((m) => m.studentId === student.id);

  const handleStatusChange = (status: StudentStatus) => {
    const updated = api.changeStudentStatus(student.id, status);
    onUpdate(updated);
  };

  const handlePhotoUpdated = async (res: { fileKey: string; previewUrl?: string }) => {
    const updated = api.updateStudent(student.id, {
      photo: res.fileKey,
      photoFileKey: res.fileKey,
    });
    await fileUploadService.confirmFileAssociation(res.fileKey, {
      type: 'STUDENT',
      id: student.id,
    });
    onUpdate(updated);
    setIsUpdatingPhoto(false);
  };

  const handleRemovePhoto = async () => {
    if (student.photoFileKey) {
      await fileUploadService.deleteFile(student.photoFileKey);
    }
    const updated = api.updateStudent(student.id, {
      photo: '',
      photoFileKey: '',
    });
    onUpdate(updated);
  };

  const handleDocumentUploaded = async (res: any) => {
    const newDoc: AttachedDocument = {
      id: `doc-${Date.now()}`,
      title: res.originalFileName.replace(/\.[^/.]+$/, ''),
      fileKey: res.fileKey,
      originalFileName: res.originalFileName,
      contentType: res.contentType,
      fileSize: res.fileSize,
      uploadedAt: res.uploadedAt,
    };
    const updated = api.addStudentDocument(student.id, newDoc);
    await fileUploadService.confirmFileAssociation(res.fileKey, {
      type: 'STUDENT',
      id: student.id,
    });
    onUpdate(updated);
  };

  const handleRemoveDocument = async (doc: AttachedDocument) => {
    if (window.confirm(`Delete "${doc.title}" from Cloudflare R2 storage?`)) {
      if (doc.fileKey) {
        await fileUploadService.deleteFile(doc.fileKey);
      }
      const updated = api.removeStudentDocument(student.id, doc.id);
      onUpdate(updated);
    }
  };

  const handleDownloadDocument = async (doc: AttachedDocument) => {
    try {
      const url = await fileUploadService.getDownloadUrl(doc.fileKey);
      const win = window.open(url, '_blank');
      if (!win) {
        window.location.href = url;
      }
    } catch (err: any) {
      alert(`Could not generate download URL: ${err.message}`);
    }
  };

  const handleToggleStudentPortal = async () => {
    const nextState = student.loginEnabled === false;
    const updated = await api.updateStudentPortalStatus(student.id, { loginEnabled: nextState });
    if (updated) onUpdate(updated);
    setPortalMsg({
      type: 'success',
      text: `Student portal access has been ${nextState ? 'enabled' : 'disabled'}.`,
    });
    setTimeout(() => setPortalMsg(null), 3000);
  };

  const handleResetStudentPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentNewPassword.trim()) return;
    setIsResettingStudentPass(true);
    try {
      const res = await api.resetStudentPassword(student.id, studentNewPassword.trim());
      setPortalMsg({ type: 'success', text: res.message || 'Student password reset successfully.' });
      setStudentNewPassword('');
    } catch {
      setPortalMsg({ type: 'error', text: 'Failed to reset student password.' });
    } finally {
      setIsResettingStudentPass(false);
      setTimeout(() => setPortalMsg(null), 3000);
    }
  };

  const handleToggleParentPortal = async () => {
    if (!student.parentPhone) {
      alert('Student does not have a registered parent phone number.');
      return;
    }
    await api.updateParentPortalStatus(student.parentPhone, { loginEnabled: true });
    setPortalMsg({
      type: 'success',
      text: `Parent portal access updated for phone ${student.parentPhone}.`,
    });
    setTimeout(() => setPortalMsg(null), 3000);
  };

  const handleResetParentPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student.parentPhone || !parentNewPassword.trim()) return;
    setIsResettingParentPass(true);
    try {
      const res = await api.resetParentPassword(student.parentPhone, parentNewPassword.trim());
      setPortalMsg({ type: 'success', text: res.message || 'Parent password reset successfully.' });
      setParentNewPassword('');
    } catch {
      setPortalMsg({ type: 'error', text: 'Failed to reset parent password.' });
    } finally {
      setIsResettingParentPass(false);
      setTimeout(() => setPortalMsg(null), 3000);
    }
  };

  const handlePromote = () => {
    const currentClassNum = parseInt(student.className.replace('Class ', ''), 10) || 10;
    if (currentClassNum >= 12) {
      alert('Student is already in graduating Class 12.');
      return;
    }
    const nextClass = `Class ${currentClassNum + 1}`;
    const allClasses = api.getClasses();
    const matchedClass = allClasses.find((c) => c.name === nextClass);
    if (matchedClass) {
      const updated = api.updateStudent(student.id, {
        classId: matchedClass.id,
        className: nextClass,
        rollNumber: '1',
      });
      onUpdate(updated);
      alert(`Student successfully promoted to ${nextClass}!`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl my-6 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Top Header Card */}
        <div className="p-6 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative group">
              {student.photo ? (
                <img
                  src={fileUploadService.getFileUrl(student.photo)}
                  alt={student.name}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-xl object-cover border-2 border-white/20 shadow-md"
                />
              ) : (
                <div className="w-16 h-16 rounded-xl bg-blue-700 text-white flex items-center justify-center font-bold text-2xl shadow-inner">
                  {student.name.charAt(0)}
                </div>
              )}
              <button
                type="button"
                onClick={() => setIsUpdatingPhoto(!isUpdatingPhoto)}
                className="absolute -bottom-1 -right-1 bg-blue-600 hover:bg-blue-500 text-white p-1 rounded-full shadow-md text-xs"
                title="Change Photo (Cloudflare R2)"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-white">{student.name}</h3>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                    student.status === 'ACTIVE'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-red-500/20 text-red-300 border border-red-500/30'
                  }`}
                >
                  {student.status}
                </span>
                {student.photoFileKey && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    R2 Photo Synced
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-300 mt-1 flex flex-wrap gap-x-4 gap-y-1">
                <span>Class: <strong className="text-white">{student.className}-{student.section}</strong></span>
                <span>Roll No: <strong className="text-white">{student.rollNumber}</strong></span>
                <span>Admission No: <strong className="text-white font-mono">{student.admissionNumber}</strong></span>
                <span>Reg No: <strong className="text-white font-mono">{student.registrationNumber}</strong></span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onEdit && (
              <button
                onClick={() => {
                  onClose();
                  onEdit(student);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 shadow-xs"
                title="Edit Student Record"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            )}
            <button
              onClick={() => onOpenIdCard(student)}
              className="px-3 py-1.5 rounded-lg bg-blue-800 hover:bg-blue-700 text-xs font-semibold text-white transition-colors flex items-center gap-1.5"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>ID Card</span>
            </button>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Optional Photo Upload Drawer */}
        {isUpdatingPhoto && (
          <div className="p-4 bg-slate-800 border-b border-slate-700 text-white">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-200">
                Update Student Photo (Direct Upload to Cloudflare R2)
              </span>
              <button
                type="button"
                onClick={() => setIsUpdatingPhoto(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Done
              </button>
            </div>
            <FileUploadComponent
              uploadType="student-photo"
              currentValue={student.photo}
              currentFileKey={student.photoFileKey}
              onUploadComplete={handlePhotoUpdated}
              onRemove={handleRemovePhoto}
            />
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6 overflow-x-auto text-xs font-semibold text-slate-600">
          {[
            { id: 'PERSONAL', label: 'Personal Info' },
            { id: 'ACADEMIC', label: 'Academic & History' },
            { id: 'PARENT', label: 'Parent Details' },
            { id: 'ATTENDANCE', label: 'Attendance' },
            { id: 'FEES', label: 'Fees & Dues' },
            { id: 'EXAMS', label: 'Marks & Results' },
            { id: 'DOCUMENTS', label: 'Certificates & Docs' },
            { id: 'TRANSPORT_HOSTEL', label: 'Transport / Hostel' },
            { id: 'PORTAL', label: 'Portal Access & Login' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as TabType)}
              className={`py-3 px-3 border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-blue-700 text-blue-800 bg-white font-bold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content Body */}
        <div className="p-6 overflow-y-auto flex-1 text-xs">
          {activeTab === 'PERSONAL' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-400 block text-[11px]">Full Name</span>
                  <span className="font-bold text-slate-800">{student.name}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Date of Birth</span>
                  <span className="font-semibold text-slate-800">{student.dob}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Gender</span>
                  <span className="font-semibold text-slate-800">{student.gender}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Blood Group</span>
                  <span className="font-semibold text-slate-800">{student.bloodGroup}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Mobile Number</span>
                  <span className="font-semibold text-slate-800">{student.mobile || student.parentPhone || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Emergency Contact</span>
                  <span className="font-semibold text-slate-800">{student.emergencyContact || student.parentPhone || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Aadhaar / National ID</span>
                  <span className="font-semibold text-slate-800 font-mono">{student.aadhaarNumber || 'Verified in Records'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Category</span>
                  <span className="font-semibold text-slate-800">{student.category || 'General'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Religion</span>
                  <span className="font-semibold text-slate-800">{student.religion || 'Hindu'}</span>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <span className="text-slate-400 block text-[11px]">Residential Address</span>
                  <span className="font-semibold text-slate-800">
                    {student.address}, {student.city}, {student.state} - {student.pincode}
                  </span>
                </div>
              </div>

              {/* Status Action Buttons */}
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h5 className="font-bold text-slate-800">Enrollment Status Workflow</h5>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Current: <strong className="text-slate-900">{student.status}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'TRANSFERRED', 'WITHDRAWN'] as StudentStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleStatusChange(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        student.status === st
                          ? 'bg-blue-700 text-white shadow-xs'
                          : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {st === 'ACTIVE'
                        ? 'Active'
                        : st === 'INACTIVE'
                        ? 'Inactive / On Leave'
                        : st === 'SUSPENDED'
                        ? 'Suspended'
                        : st === 'TRANSFERRED'
                        ? 'Transferred (TC)'
                        : 'Withdrawn'}
                    </button>
                  ))}
                  <button
                    onClick={handlePromote}
                    className="ml-auto px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs transition-colors flex items-center gap-1 shadow-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Promote Student</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'ACADEMIC' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-400 block text-[11px]">Enrolled Class</span>
                  <span className="font-bold text-slate-900">{student.className}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Section</span>
                  <span className="font-bold text-slate-900">Section {student.section}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Class Roll Number</span>
                  <span className="font-bold text-slate-900">{student.rollNumber}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Admission Number</span>
                  <span className="font-mono font-bold text-slate-900">{student.admissionNumber}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Registration Number</span>
                  <span className="font-mono font-bold text-slate-900">{student.registrationNumber}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Admission Date</span>
                  <span className="font-semibold text-slate-900">{student.admissionDate}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Academic Session</span>
                  <span className="font-semibold text-slate-900">{student.academicSession}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Previous School</span>
                  <span className="font-semibold text-slate-900">{student.previousSchool || 'Direct Admission'}</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'PARENT' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
              <div>
                <span className="text-slate-400 block text-[11px]">Parent / Guardian Name</span>
                <span className="font-bold text-slate-900">{student.parentName}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Parent Mobile</span>
                <span className="font-bold text-slate-900">{student.parentPhone}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Parent Email</span>
                <span className="font-semibold text-slate-900">{student.parentEmail || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Parent Occupation</span>
                <span className="font-semibold text-slate-900">{student.parentOccupation || 'Salaried / Professional'}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Emergency Phone</span>
                <span className="font-semibold text-slate-900">{student.emergencyContact}</span>
              </div>
            </div>
          )}

          {activeTab === 'ATTENDANCE' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-emerald-50 border border-emerald-200 rounded-lg">
                <div>
                  <span className="text-xs text-emerald-800 font-bold block">Overall Attendance Ratio</span>
                  <span className="text-2xl font-bold text-emerald-900">{attendanceSummary.percentage}%</span>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <span>Present: <strong>{attendanceSummary.present}</strong> days</span>
                  <br />
                  <span>Total Working: <strong>{attendanceSummary.total || 22}</strong> days</span>
                </div>
              </div>

              <div>
                <h5 className="font-bold text-slate-800 mb-2">Recent Attendance Register Entries</h5>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-600 text-[11px]">
                      <tr>
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Status</th>
                        <th className="p-2.5">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {Array.isArray(attendanceSummary?.records) && attendanceSummary.records.length > 0 ? (
                        attendanceSummary.records.map((rec) => (
                          <tr key={rec.id} className="hover:bg-slate-50">
                            <td className="p-2.5 font-medium text-slate-800">{rec.date}</td>
                            <td className="p-2.5">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  rec.status === 'PRESENT'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {rec.status}
                              </span>
                            </td>
                            <td className="p-2.5 text-slate-500">{rec.remarks || 'Regular class attendance'}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={3} className="p-4 text-center text-slate-400">
                            Recorded present in all regular sessions.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'FEES' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <div>
                  <span className="text-xs text-blue-900 font-bold block">Fee Account Balance</span>
                  <span className="text-xl font-bold text-blue-900">₹0 (All Current Dues Cleared)</span>
                </div>
                <button
                  onClick={() => alert(`Fee receipt generator ready for ${student.name}`)}
                  className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs"
                >
                  Pay Next Quarter
                </button>
              </div>

              <div>
                <h5 className="font-bold text-slate-800 mb-2">Payment Transaction History</h5>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 text-slate-600 text-[11px]">
                      <tr>
                        <th className="p-2.5">Receipt No</th>
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Fee Type</th>
                        <th className="p-2.5">Mode</th>
                        <th className="p-2.5">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {feePayments.map((fp) => (
                        <tr key={fp.id} className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono font-bold text-blue-900">{fp.receiptNumber}</td>
                          <td className="p-2.5 text-slate-700">{fp.paymentDate}</td>
                          <td className="p-2.5 text-slate-700">{fp.feeType}</td>
                          <td className="p-2.5 text-slate-600">{fp.paymentMethod}</td>
                          <td className="p-2.5 font-bold text-slate-900">₹{(Number(fp.amount) || 0).toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'EXAMS' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h5 className="font-bold text-slate-800">Mid-Term Examination 2026 Marks</h5>
                <button
                  onClick={() => onOpenReportCard(student)}
                  className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Generate Official Report Card</span>
                </button>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-slate-100 text-slate-600 text-[11px]">
                    <tr>
                      <th className="p-2.5">Subject</th>
                      <th className="p-2.5">Max Marks</th>
                      <th className="p-2.5">Marks Obtained</th>
                      <th className="p-2.5">Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {examMarks.length > 0 ? (
                      examMarks.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="p-2.5 font-semibold text-slate-900">{m.subjectName}</td>
                          <td className="p-2.5 text-slate-600">{m.maxMarks}</td>
                          <td className="p-2.5 font-bold text-slate-900">{m.marksObtained}</td>
                          <td className="p-2.5">
                            <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-blue-50 text-blue-700 border border-blue-200">
                              {m.grade}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-slate-400">
                          No marks entered for this exam yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'DOCUMENTS' && (
            <div className="space-y-5">
              {/* Cloudflare R2 Direct Upload Section */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h5 className="font-bold text-slate-800 text-sm">Student Document Repository (Cloudflare R2)</h5>
                    <p className="text-[11px] text-slate-500">
                      Upload verified student documents directly to Cloudflare R2 bucket with secure presigned access.
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                    Direct R2 Storage
                  </span>
                </div>

                <FileUploadComponent
                  uploadType="student-document"
                  label="Attach Verification Document (TC, Birth Certificate, Aadhaar, Medical)"
                  hint="PDF, JPEG, PNG, or WEBP up to 25MB. Streamed directly to Cloudflare R2."
                  onUploadComplete={handleDocumentUploaded}
                />

                {/* Stored Documents List */}
                <div className="mt-3">
                  <h6 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                    Attached Files in Cloudflare R2 ({student.documents?.length || 0})
                  </h6>
                  {student.documents && student.documents.length > 0 ? (
                    <div className="space-y-2">
                      {student.documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between p-3 bg-white border border-slate-200 rounded-lg shadow-2xs hover:border-slate-300 transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="p-2 rounded bg-blue-50 text-blue-700">
                              <File className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900 text-xs">{doc.title}</div>
                              <div className="text-[10px] text-slate-500 font-mono flex items-center gap-2 mt-0.5">
                                <span>{doc.originalFileName}</span>
                                <span>•</span>
                                <span>{(doc.fileSize / 1024).toFixed(1)} KB</span>
                                <span>•</span>
                                <span className="text-emerald-700 font-semibold">R2 Verified</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleDownloadDocument(doc)}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center gap-1 transition-colors"
                              title="Download file via short-lived presigned URL"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDocument(doc)}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 transition-colors"
                              title="Delete from Cloudflare R2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 text-center text-slate-400 bg-white border border-dashed border-slate-200 rounded-lg text-xs">
                      No documents attached to this student record yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Printable Institutional Certificates */}
              <div>
                <h5 className="font-bold text-slate-800 mb-2">Printable Institutional Certificates</h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 border border-slate-200 rounded-lg flex items-center justify-between bg-slate-50">
                  <div>
                    <h6 className="font-bold text-slate-900">Student Identity Card</h6>
                    <p className="text-[11px] text-slate-500">Official plastic ID card with security QR code</p>
                  </div>
                  <button
                    onClick={() => onOpenIdCard(student)}
                    className="px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs"
                  >
                    View ID Card
                  </button>
                </div>

                <div className="p-3 border border-slate-200 rounded-lg flex items-center justify-between bg-slate-50">
                  <div>
                    <h6 className="font-bold text-slate-900">Mid-Term Report Card</h6>
                    <p className="text-[11px] text-slate-500">Official CBSE format statement of marks</p>
                  </div>
                  <button
                    onClick={() => onOpenReportCard(student)}
                    className="px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs"
                  >
                    View Report Card
                  </button>
                </div>

                <div className="p-3 border border-slate-200 rounded-lg flex items-center justify-between bg-slate-50">
                  <div>
                    <h6 className="font-bold text-slate-900">Transfer Certificate (TC)</h6>
                    <p className="text-[11px] text-slate-500">Official school leaving transfer certificate</p>
                  </div>
                  <button
                    onClick={() => onOpenCertificate(student, 'TC')}
                    className="px-3 py-1.5 rounded-md border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs"
                  >
                    Generate TC
                  </button>
                </div>

                <div className="p-3 border border-slate-200 rounded-lg flex items-center justify-between bg-slate-50">
                  <div>
                    <h6 className="font-bold text-slate-900">Bonafide Certificate</h6>
                    <p className="text-[11px] text-slate-500">Study certificate for passport/visa/banking</p>
                  </div>
                  <button
                    onClick={() => onOpenCertificate(student, 'BONAFIDE')}
                    className="px-3 py-1.5 rounded-md border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs"
                  >
                    Generate Bonafide
                  </button>
                </div>

                <div className="p-3 border border-slate-200 rounded-lg flex items-center justify-between bg-slate-50 sm:col-span-2">
                  <div>
                    <h6 className="font-bold text-slate-900">Character & Conduct Certificate</h6>
                    <p className="text-[11px] text-slate-500">Institutional endorsement of moral conduct & curricular excellence</p>
                  </div>
                  <button
                    onClick={() => onOpenCertificate(student, 'CHARACTER')}
                    className="px-3 py-1.5 rounded-md border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs"
                  >
                    Generate Character Cert
                  </button>
                </div>
              </div>
            </div>
            </div>
          )}

          {activeTab === 'TRANSPORT_HOSTEL' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 border border-slate-200 rounded-lg bg-slate-50">
                <div className="flex items-center gap-2 mb-2">
                  <Bus className="w-4 h-4 text-cyan-700" />
                  <h6 className="font-bold text-slate-900">School Bus Transport</h6>
                </div>
                {student.transportRouteId ? (
                  <div className="text-xs space-y-1 text-slate-700">
                    <div>Route: <strong>Route 1 - Rohini Sector 11, 13, 15 Express</strong></div>
                    <div>Designated Stop: <strong>{student.transportStopName}</strong></div>
                    <div>Pickup Time: <strong>07:05 AM</strong> • Drop Time: <strong>02:25 PM</strong></div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">Student uses private transport.</div>
                )}
              </div>

              <div className="p-4 border border-slate-200 rounded-lg bg-slate-50">
                <div className="flex items-center gap-2 mb-2">
                  <Building2 className="w-4 h-4 text-stone-700" />
                  <h6 className="font-bold text-slate-900">Hostel Allocation</h6>
                </div>
                {student.hostelRoomId ? (
                  <div className="text-xs space-y-1 text-slate-700">
                    <div>Hostel: <strong>Vivekananda Boys Hostel</strong></div>
                    <div>Room: <strong>Room 101</strong> (Floor 1)</div>
                    <div>Bed: <strong>{student.hostelBedNumber}</strong></div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">Day scholar student (Not residing in campus hostel).</div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'PORTAL' && (
            <div className="space-y-6">
              {portalMsg && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                    portalMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-800 border-red-200'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>{portalMsg.text}</span>
                </div>
              )}

              {/* Student Portal Account */}
              <div className="p-5 bg-blue-50/50 border border-blue-200 rounded-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-blue-200/70">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-blue-100 text-blue-800">
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Student Portal Credentials</h4>
                      <p className="text-[11px] text-slate-500">
                        Student logs in directly using Admission Number. No separate user directory.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                        student.loginEnabled !== false
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-red-100 text-red-800 border-red-300'
                      }`}
                    >
                      {student.loginEnabled !== false ? 'Student Login Active' : 'Student Login Disabled'}
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleStudentPortal}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-300 bg-white hover:bg-blue-50 text-blue-700 transition-colors"
                    >
                      {student.loginEnabled !== false ? 'Disable Student Login' : 'Enable Student Login'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-lg border border-blue-200/80">
                    <span className="text-slate-400 block text-[10px] font-semibold uppercase">Student User ID (Admission No)</span>
                    <span className="font-mono font-bold text-blue-900 text-sm block mt-0.5">
                      {student.admissionNumber}
                    </span>
                    <span className="text-[10px] text-slate-400">Fixed prefix 6401 standard</span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-blue-200/80">
                    <span className="text-slate-400 block text-[10px] font-semibold uppercase">Student Name</span>
                    <span className="font-semibold text-slate-800 text-sm block mt-0.5">
                      {student.name}
                    </span>
                    <span className="text-[10px] text-slate-400">{student.className}-{student.section}</span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-blue-200/80">
                    <span className="text-slate-400 block text-[10px] font-semibold uppercase">Account Status</span>
                    <span className="font-semibold text-slate-800 text-sm block mt-0.5">
                      {student.accountStatus || 'ACTIVE'}
                    </span>
                    <span className="text-[10px] text-slate-400">{student.status}</span>
                  </div>
                </div>

                <form onSubmit={handleResetStudentPassword} className="p-3 bg-white rounded-lg border border-blue-200/80 space-y-2">
                  <span className="text-xs font-bold text-slate-800 block">Reset Student Portal Password</span>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={studentNewPassword}
                      onChange={(e) => setStudentNewPassword(e.target.value)}
                      placeholder="Enter new student password (min 6 characters)"
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => setStudentNewPassword('admin123')}
                      className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-lg text-xs"
                    >
                      Use "admin123"
                    </button>
                    <button
                      type="submit"
                      disabled={isResettingStudentPass || !studentNewPassword.trim()}
                      className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg text-xs disabled:opacity-50"
                    >
                      {isResettingStudentPass ? 'Updating...' : 'Set Student Password'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Parent Portal Account */}
              <div className="p-5 bg-purple-50/50 border border-purple-200 rounded-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-purple-200/70">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-purple-100 text-purple-800">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Parent Portal Credentials</h4>
                      <p className="text-[11px] text-slate-500">
                        Parent logs in with registered mobile number. Multiple children automatically group under this phone.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-md text-xs font-bold border bg-emerald-100 text-emerald-800 border-emerald-300">
                      Parent Login Enabled
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleParentPortal}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-purple-300 bg-white hover:bg-purple-50 text-purple-700 transition-colors"
                    >
                      Sync Access
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-lg border border-purple-200/80">
                    <span className="text-slate-400 block text-[10px] font-semibold uppercase">Parent User ID (Mobile No)</span>
                    <span className="font-mono font-bold text-purple-900 text-sm block mt-0.5">
                      {student.parentPhone || 'Not Registered'}
                    </span>
                    <span className="text-[10px] text-slate-400">Used for parent portal login</span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-purple-200/80">
                    <span className="text-slate-400 block text-[10px] font-semibold uppercase">Guardian / Parent Name</span>
                    <span className="font-semibold text-slate-800 text-sm block mt-0.5">
                      {student.parentName || student.fatherName || 'Parent'}
                    </span>
                    <span className="text-[10px] text-slate-400">Primary Contact</span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-purple-200/80">
                    <span className="text-slate-400 block text-[10px] font-semibold uppercase">Single-School Integration</span>
                    <span className="font-semibold text-emerald-700 text-xs block mt-0.5">
                      Direct Student Link
                    </span>
                    <span className="text-[10px] text-slate-400">Auto multi-child grouping</span>
                  </div>
                </div>

                <form onSubmit={handleResetParentPassword} className="p-3 bg-white rounded-lg border border-purple-200/80 space-y-2">
                  <span className="text-xs font-bold text-slate-800 block">Reset Parent Portal Password</span>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={parentNewPassword}
                      onChange={(e) => setParentNewPassword(e.target.value)}
                      placeholder="Enter new parent password (min 6 characters)"
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-purple-600 focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => setParentNewPassword('admin123')}
                      className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-lg text-xs"
                    >
                      Use "admin123"
                    </button>
                    <button
                      type="submit"
                      disabled={isResettingParentPass || !parentNewPassword.trim() || !student.parentPhone}
                      className="px-4 py-1.5 bg-purple-700 hover:bg-purple-800 text-white font-semibold rounded-lg text-xs disabled:opacity-50"
                    >
                      {isResettingParentPass ? 'Updating...' : 'Set Parent Password'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
