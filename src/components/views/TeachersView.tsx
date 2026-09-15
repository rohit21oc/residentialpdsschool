import React, { useState } from 'react';
import {
  Briefcase,
  Calendar,
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  File,
  GraduationCap,
  Key,
  KeyRound,
  Lock,
  Mail,
  Phone,
  PlusCircle,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AcademicClass, AttachedDocument, SchoolSettings, TeacherStaff, UserRole } from '../../types';
import { api } from '../../services/api';
import { PrintableIdCardModal } from '../modals/PrintableIdCardModal';
import { FileUploadComponent } from '../common/FileUploadComponent';
import { fileUploadService } from '../../services/fileUploadService';

interface TeachersViewProps {
  userRole: UserRole;
  settings: SchoolSettings;
}

export const TeachersView: React.FC<TeachersViewProps> = ({
  userRole,
  settings,
}) => {
  const [staffList, setStaffList] = useState<TeacherStaff[]>(() => api.getStaff());
  const classes = api.getClasses();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [selectedStaffForId, setSelectedStaffForId] = useState<TeacherStaff | null>(null);
  const [selectedStaffDetail, setSelectedStaffDetail] = useState<TeacherStaff | null>(null);
  const [isAddStaffOpen, setIsAddStaffOpen] = useState(false);
  const [isUpdatingStaffPhoto, setIsUpdatingStaffPhoto] = useState(false);

  // Password reset modal state
  const [staffForPasswordReset, setStaffForPasswordReset] = useState<TeacherStaff | null>(null);
  const [newStaffPasswordInput, setNewStaffPasswordInput] = useState('');
  const [staffPasswordResetSuccess, setStaffPasswordResetSuccess] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // New staff form state
  const [newStaffForm, setNewStaffForm] = useState({
    name: '',
    designation: 'Senior PGT Teacher',
    department: 'Science',
    qualification: 'M.Sc., B.Ed.',
    phone: '',
    email: '',
    joiningDate: new Date().toISOString().substring(0, 10),
    salary: 62000,
    bankAccountNo: '918237192837',
    ifscCode: 'SBIN0001234',
    photo: '',
    photoFileKey: '',
    loginEnabled: true,
    systemRole: 'TEACHER' as UserRole,
    initialPassword: 'admin123',
  });

  const handleStaffPhotoUpdated = async (res: { fileKey: string; previewUrl?: string }) => {
    if (!selectedStaffDetail) return;
    const updated = api.updateStaff(selectedStaffDetail.id, {
      photo: res.fileKey,
      photoFileKey: res.fileKey,
    });
    await fileUploadService.confirmFileAssociation(res.fileKey, {
      type: 'STAFF',
      id: selectedStaffDetail.id,
    });
    setSelectedStaffDetail(updated);
    setStaffList(api.getStaff());
    setIsUpdatingStaffPhoto(false);
  };

  const handleStaffDocumentUploaded = async (res: any) => {
    if (!selectedStaffDetail) return;
    const newDoc: AttachedDocument = {
      id: `doc-${Date.now()}`,
      title: res.originalFileName.replace(/\.[^/.]+$/, ''),
      fileKey: res.fileKey,
      originalFileName: res.originalFileName,
      contentType: res.contentType,
      fileSize: res.fileSize,
      uploadedAt: res.uploadedAt,
    };
    const updated = api.addStaffDocument(selectedStaffDetail.id, newDoc);
    await fileUploadService.confirmFileAssociation(res.fileKey, {
      type: 'STAFF',
      id: selectedStaffDetail.id,
    });
    setSelectedStaffDetail(updated);
    setStaffList(api.getStaff());
  };

  const handleStaffDocumentRemove = async (doc: AttachedDocument) => {
    if (!selectedStaffDetail) return;
    if (window.confirm(`Delete document "${doc.title}" from Cloudflare R2?`)) {
      if (doc.fileKey) {
        await fileUploadService.deleteFile(doc.fileKey);
      }
      const updated = api.removeStaffDocument(selectedStaffDetail.id, doc.id);
      setSelectedStaffDetail(updated);
      setStaffList(api.getStaff());
    }
  };

  const handleStaffDocumentDownload = async (doc: AttachedDocument) => {
    try {
      const url = await fileUploadService.getDownloadUrl(doc.fileKey);
      window.open(url, '_blank');
    } catch (err: any) {
      alert(`Could not download file: ${err.message}`);
    }
  };

  const handleTogglePortalStatus = async (staffId: string, currentEnabled: boolean) => {
    const updated = await api.updateStaffPortalStatus(staffId, {
      loginEnabled: !currentEnabled,
    });
    setStaffList(api.getStaff());
    if (selectedStaffDetail && selectedStaffDetail.id === staffId && updated) {
      setSelectedStaffDetail(updated);
    }
  };

  const handleOpenResetPassword = (staff: TeacherStaff) => {
    setStaffForPasswordReset(staff);
    setNewStaffPasswordInput('');
    setStaffPasswordResetSuccess(null);
  };

  const handleResetStaffPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForPasswordReset || !newStaffPasswordInput.trim()) return;

    setIsResettingPassword(true);
    setStaffPasswordResetSuccess(null);
    try {
      const res = await api.resetStaffPassword(staffForPasswordReset.id, newStaffPasswordInput.trim());
      setStaffPasswordResetSuccess(res.message || 'Password reset successfully.');
      setStaffList(api.getStaff());
      setTimeout(() => {
        setStaffForPasswordReset(null);
        setStaffPasswordResetSuccess(null);
        setNewStaffPasswordInput('');
      }, 1500);
    } catch {
      alert('Failed to reset password.');
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleAddStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffForm.name || !newStaffForm.phone) {
      alert('Please fill in Staff Name and Phone Number.');
      return;
    }

    const salaryAmount = Number(newStaffForm.salary) || 50000;
    const created = api.addStaff({
      name: newStaffForm.name,
      designation: newStaffForm.designation,
      department: newStaffForm.department as any,
      qualification: newStaffForm.qualification,
      phone: newStaffForm.phone,
      email: newStaffForm.email || `${newStaffForm.name.toLowerCase().replace(/\s+/g, '.')}@pateldps.edu.in`,
      gender: 'MALE',
      dob: '1985-01-01',
      address: 'Sheohar, Bihar, India',
      experienceYears: 5,
      joiningDate: newStaffForm.joiningDate,
      assignedClasses: [],
      assignedSubjects: [],
      salary: {
        basic: Math.round(salaryAmount * 0.7),
        allowances: Math.round(salaryAmount * 0.3),
        deductions: 0,
        net: salaryAmount,
      },
      bankAccountNo: newStaffForm.bankAccountNo,
      ifscCode: newStaffForm.ifscCode,
      photo: newStaffForm.photo || undefined,
      photoFileKey: newStaffForm.photoFileKey || undefined,
      loginEnabled: newStaffForm.loginEnabled,
      systemRole: newStaffForm.systemRole,
      accountStatus: 'ACTIVE',
    });

    if (newStaffForm.initialPassword && newStaffForm.loginEnabled) {
      await api.resetStaffPassword(created.id, newStaffForm.initialPassword);
    }

    if (created.photoFileKey) {
      fileUploadService.confirmFileAssociation(created.photoFileKey, {
        type: 'STAFF',
        id: created.id,
      });
    }

    setStaffList(api.getStaff());
    setIsAddStaffOpen(false);
    setNewStaffForm({
      name: '',
      designation: 'Senior PGT Teacher',
      department: 'Science',
      qualification: 'M.Sc., B.Ed.',
      phone: '',
      email: '',
      joiningDate: new Date().toISOString().substring(0, 10),
      salary: 62000,
      bankAccountNo: '918237192837',
      ifscCode: 'SBIN0001234',
      photo: '',
      photoFileKey: '',
      loginEnabled: true,
      systemRole: 'TEACHER',
      initialPassword: 'admin123',
    });
  };

  const departments = Array.from(new Set(staffList.map((s) => s.department)));

  const formatSalary = (salary: any): string => {
    if (salary === null || salary === undefined) return '0';
    if (typeof salary === 'number') return salary.toLocaleString('en-IN');
    const val = salary.net ?? salary.basic ?? 0;
    return Number(val).toLocaleString('en-IN');
  };

  const filteredStaff = staffList.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.employeeId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.designation.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.department.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.phone.includes(searchTerm);

    const matchesDept = selectedDept === 'ALL' || s.department === selectedDept;

    return matchesSearch && matchesDept;
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Faculty & Staff Directory</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800">
              {staffList.length} Employees
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized staff database with PDS Employee IDs, qualification records, class teacher allocations, and biometric attendance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="text-xs text-slate-600 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 font-medium">
            Format: <strong className="font-mono text-blue-900">PDS + 4 Digits</strong>
          </div>
          <button
            type="button"
            onClick={() => setIsAddStaffOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add Staff / Faculty</span>
          </button>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 text-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by name, employee ID, designation..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
          />
        </div>

        <div className="w-full sm:w-64">
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
          >
            <option value="ALL">All Departments</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Staff Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredStaff.map((staff) => (
          <div
            key={staff.id}
            className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs hover:border-slate-300 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  {staff.photo ? (
                    <img
                      src={fileUploadService.getFileUrl(staff.photo)}
                      alt={staff.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 shadow-2xs"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-purple-900 text-white flex items-center justify-center font-bold text-lg">
                      {staff.name.charAt(0)}
                    </div>
                  )}
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{staff.name}</h3>
                    <span className="text-[11px] font-medium text-slate-500 block">
                      {staff.designation}
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="inline-block font-mono text-[11px] font-bold text-blue-900 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                        {staff.employeeId}
                      </span>
                      {staff.photoFileKey && (
                        <span className="text-[9px] font-semibold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200">
                          R2 Photo
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    {staff.status}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-semibold flex items-center gap-1 border ${
                      staff.loginEnabled !== false
                        ? 'bg-purple-50 text-purple-700 border-purple-200'
                        : 'bg-red-50 text-red-700 border-red-200'
                    }`}
                  >
                    <KeyRound className="w-2.5 h-2.5" />
                    <span>{staff.loginEnabled !== false ? 'Portal Active' : 'Portal Off'}</span>
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs text-slate-600 border-t border-slate-100 pt-3">
                <div className="flex justify-between">
                  <span className="text-slate-400">Department:</span>
                  <span className="font-semibold text-slate-800">{staff.department}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Qualification:</span>
                  <span className="font-semibold text-slate-800">{staff.qualification}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Class Teacher of:</span>
                  <span className="font-semibold text-blue-900">
                    {staff.classTeacherOf || 'Subject Faculty'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Phone:</span>
                  <span className="font-medium text-slate-800">{staff.phone}</span>
                </div>
              </div>

              {staff.specializationSubjects && staff.specializationSubjects.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1">
                  {staff.specializationSubjects.map((sub) => (
                    <span
                      key={sub}
                      className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 font-medium"
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-1.5">
              <button
                onClick={() => setSelectedStaffForId(staff)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                title="Print Faculty ID Card"
              >
                <QrCode className="w-3.5 h-3.5 text-blue-700" />
                <span className="hidden sm:inline">ID Card</span>
              </button>

              <button
                onClick={() => handleOpenResetPassword(staff)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-purple-200 hover:bg-purple-50 text-xs font-semibold text-purple-700 transition-colors"
                title="Manage Portal Credentials & Reset Password"
              >
                <KeyRound className="w-3.5 h-3.5 text-purple-600" />
                <span>Credentials</span>
              </button>

              <button
                onClick={() => setSelectedStaffDetail(staff)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white transition-colors"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Details</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Staff Detail Dialog */}
      {selectedStaffDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl my-6 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="relative group">
                  {selectedStaffDetail.photo ? (
                    <img
                      src={fileUploadService.getFileUrl(selectedStaffDetail.photo)}
                      alt={selectedStaffDetail.name}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 shadow-2xs"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-purple-900 text-white flex items-center justify-center font-bold text-xl shadow-inner">
                      {selectedStaffDetail.name.charAt(0)}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsUpdatingStaffPhoto(!isUpdatingStaffPhoto)}
                    className="absolute -bottom-1 -right-1 bg-blue-600 hover:bg-blue-500 text-white p-1 rounded-full shadow-md text-xs"
                    title="Change Photo (Cloudflare R2)"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{selectedStaffDetail.name}</h3>
                    {selectedStaffDetail.photoFileKey && (
                      <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                        R2 Synced
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 font-mono font-bold text-blue-900">
                    {selectedStaffDetail.employeeId} • {selectedStaffDetail.designation}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setSelectedStaffDetail(null);
                  setIsUpdatingStaffPhoto(false);
                }}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1"
              >
                ✕
              </button>
            </div>

            {/* Photo update drawer */}
            {isUpdatingStaffPhoto && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-800">
                    Update Faculty Photo (Direct Upload to Cloudflare R2)
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsUpdatingStaffPhoto(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Done
                  </button>
                </div>
                <FileUploadComponent
                  uploadType="teacher-photo"
                  currentValue={selectedStaffDetail.photo}
                  currentFileKey={selectedStaffDetail.photoFileKey}
                  onUploadComplete={handleStaffPhotoUpdated}
                  onRemove={async () => {
                    if (selectedStaffDetail.photoFileKey) {
                      await fileUploadService.deleteFile(selectedStaffDetail.photoFileKey);
                    }
                    const updated = api.updateStaff(selectedStaffDetail.id, {
                      photo: undefined,
                      photoFileKey: undefined,
                    });
                    setSelectedStaffDetail(updated);
                    setStaffList(api.getStaff());
                  }}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs p-4 bg-slate-50 rounded-lg border border-slate-200">
              <div>
                <span className="text-slate-400 block text-[11px]">Department</span>
                <span className="font-semibold text-slate-800">{selectedStaffDetail.department}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Qualification</span>
                <span className="font-semibold text-slate-800">{selectedStaffDetail.qualification}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Email Address</span>
                <span className="font-semibold text-slate-800">{selectedStaffDetail.email}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Phone</span>
                <span className="font-semibold text-slate-800">{selectedStaffDetail.phone}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Joining Date</span>
                <span className="font-semibold text-slate-800">{selectedStaffDetail.joiningDate}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Monthly Gross Salary</span>
                <span className="font-bold text-emerald-700">₹{formatSalary(selectedStaffDetail.salary)}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Bank Account</span>
                <span className="font-mono text-slate-800">{selectedStaffDetail.bankAccountNo}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">IFSC Code</span>
                <span className="font-mono text-slate-800">{selectedStaffDetail.ifscCode}</span>
              </div>
            </div>

            {/* Integrated Portal Authentication & Access */}
            <div className="p-4 bg-purple-50/60 rounded-xl border border-purple-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-purple-100 text-purple-700">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      Faculty & Staff Portal Credentials
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Integrated login credentials for this staff member (no separate directory needed).
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                      selectedStaffDetail.loginEnabled !== false
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-red-100 text-red-800 border-red-300'
                    }`}
                  >
                    {selectedStaffDetail.loginEnabled !== false ? 'Login Enabled' : 'Login Disabled'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleTogglePortalStatus(
                        selectedStaffDetail.id,
                        selectedStaffDetail.loginEnabled !== false
                      )
                    }
                    className="px-2.5 py-1 text-xs font-semibold rounded-md border border-purple-300 bg-white hover:bg-purple-50 text-purple-700 transition-colors"
                  >
                    {selectedStaffDetail.loginEnabled !== false ? 'Disable Access' : 'Enable Access'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="bg-white p-2.5 rounded-lg border border-purple-200/80">
                  <span className="text-slate-400 block text-[10px] font-semibold uppercase">Login User ID (Employee ID)</span>
                  <span className="font-mono font-bold text-blue-900 text-xs block mt-0.5">
                    {selectedStaffDetail.employeeId}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-lg border border-purple-200/80">
                  <span className="text-slate-400 block text-[10px] font-semibold uppercase">Portal Role</span>
                  <span className="font-semibold text-slate-800 text-xs block mt-0.5">
                    {selectedStaffDetail.systemRole || 'TEACHER'}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-lg border border-purple-200/80">
                  <span className="text-slate-400 block text-[10px] font-semibold uppercase">Account Status</span>
                  <span className="font-semibold text-slate-800 text-xs block mt-0.5">
                    {selectedStaffDetail.accountStatus || 'ACTIVE'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-purple-200/60">
                <div className="text-[11px] text-slate-600">
                  Staff can authenticate using their Employee ID (<strong>{selectedStaffDetail.employeeId}</strong>) or email.
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenResetPassword(selectedStaffDetail)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold shadow-xs transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Reset Portal Password</span>
                </button>
              </div>
            </div>

            {/* Cloudflare R2 Documents for Staff */}
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-800">
                    Faculty Documents & Certifications (Cloudflare R2)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Store appointment letters, degrees, and identity records securely in Cloudflare R2.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                  R2 Storage
                </span>
              </div>

              <FileUploadComponent
                uploadType="teacher-document"
                label="Attach Faculty Document"
                hint="PDF or Image up to 25MB. Uploads directly to Cloudflare R2."
                onUploadComplete={handleStaffDocumentUploaded}
              />

              {/* Document List */}
              <div className="space-y-2 mt-2">
                {selectedStaffDetail.documents && selectedStaffDetail.documents.length > 0 ? (
                  selectedStaffDetail.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded bg-blue-100 text-blue-700">
                          <File className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800">{doc.title}</div>
                          <div className="text-[10px] text-slate-500 font-mono flex items-center gap-1.5">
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
                          onClick={() => handleStaffDocumentDownload(doc)}
                          className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-[11px] flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStaffDocumentRemove(doc)}
                          className="p-1 rounded-md hover:bg-red-50 text-red-600"
                          title="Delete from R2"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-3 text-center text-slate-400 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-xs">
                    No documents attached to this faculty profile yet.
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setSelectedStaffForId(selectedStaffDetail);
                  setSelectedStaffDetail(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <QrCode className="w-3.5 h-3.5 text-blue-700" />
                <span>Print ID Card</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedStaffDetail(null);
                  setIsUpdatingStaffPhoto(false);
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Staff Modal */}
      {isAddStaffOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl my-6 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Add New Faculty / Staff Member</h3>
                <p className="text-xs text-slate-500">
                  Register staff record with direct Cloudflare R2 photo storage.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddStaffOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddStaffSubmit} className="space-y-4 text-xs">
              {/* Photo Upload to Cloudflare R2 */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Faculty Photo (Cloudflare R2 Direct Upload)</span>
                  <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    S3 Presigned PUT
                  </span>
                </div>
                <FileUploadComponent
                  uploadType="teacher-photo"
                  currentValue={newStaffForm.photo}
                  currentFileKey={newStaffForm.photoFileKey}
                  onUploadComplete={(res) => {
                    setNewStaffForm({
                      ...newStaffForm,
                      photo: res.fileKey,
                      photoFileKey: res.fileKey,
                    });
                  }}
                  onRemove={() => {
                    setNewStaffForm({
                      ...newStaffForm,
                      photo: '',
                      photoFileKey: '',
                    });
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-medium mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newStaffForm.name}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, name: e.target.value })}
                    placeholder="e.g. Dr. Rajesh Sharma"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">Designation</label>
                  <select
                    value={newStaffForm.designation}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, designation: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  >
                    <option value="Senior PGT Teacher">Senior PGT Teacher</option>
                    <option value="TGT Teacher">TGT Teacher</option>
                    <option value="PRT Teacher">PRT Teacher</option>
                    <option value="Head of Department">Head of Department</option>
                    <option value="Administrative Officer">Administrative Officer</option>
                    <option value="Librarian">Librarian</option>
                    <option value="Lab Assistant">Lab Assistant</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">Department</label>
                  <select
                    value={newStaffForm.department}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, department: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  >
                    <option value="Science">Science</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="English">English</option>
                    <option value="Social Studies">Social Studies</option>
                    <option value="Computer Science">Computer Science</option>
                    <option value="Physical Education">Physical Education</option>
                    <option value="Administration">Administration</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">Highest Qualification</label>
                  <input
                    type="text"
                    value={newStaffForm.qualification}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, qualification: e.target.value })}
                    placeholder="e.g. M.Sc. Physics, B.Ed."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    value={newStaffForm.phone}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">Email Address</label>
                  <input
                    type="email"
                    value={newStaffForm.email}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, email: e.target.value })}
                    placeholder="teacher@pateldps.edu.in"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">Joining Date</label>
                  <input
                    type="date"
                    value={newStaffForm.joiningDate}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, joiningDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">Monthly Salary (INR)</label>
                  <input
                    type="number"
                    value={newStaffForm.salary}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, salary: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">Bank Account Number</label>
                  <input
                    type="text"
                    value={newStaffForm.bankAccountNo}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, bankAccountNo: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">IFSC Code</label>
                  <input
                    type="text"
                    value={newStaffForm.ifscCode}
                    onChange={(e) => setNewStaffForm({ ...newStaffForm, ifscCode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-mono"
                  />
                </div>
              </div>

              {/* Portal Login Setup in Staff Creation */}
              <div className="p-4 bg-purple-50/70 border border-purple-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-purple-700" />
                    <div>
                      <span className="font-bold text-slate-900 block text-xs">Portal Access & Credentials</span>
                      <span className="text-[11px] text-slate-500">Configure single-school portal login directly for this employee.</span>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={newStaffForm.loginEnabled}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, loginEnabled: e.target.checked })}
                      className="w-4 h-4 text-purple-600 rounded border-slate-300"
                    />
                    <span>Enable Portal Login</span>
                  </label>
                </div>

                {newStaffForm.loginEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-purple-200/60">
                    <div>
                      <label className="block text-slate-700 font-medium mb-1">Assigned Portal Role</label>
                      <select
                        value={newStaffForm.systemRole}
                        onChange={(e) => setNewStaffForm({ ...newStaffForm, systemRole: e.target.value as UserRole })}
                        className="w-full px-3 py-2 border border-purple-200 rounded-lg bg-white focus:ring-1 focus:ring-purple-600 focus:outline-hidden"
                      >
                        <option value="TEACHER">Teacher / Faculty</option>
                        <option value="PRINCIPAL">Principal / Vice Principal</option>
                        <option value="ACCOUNTANT">Accountant / Cashier</option>
                        <option value="HOSTEL_WARDEN">Hostel Warden</option>
                        <option value="TRANSPORT_MANAGER">Transport Manager</option>
                        <option value="HR_STAFF">HR & Administrative Staff</option>
                        <option value="ACADEMIC_COORDINATOR">Academic Coordinator</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-700 font-medium mb-1">Initial Portal Password</label>
                      <input
                        type="text"
                        value={newStaffForm.initialPassword}
                        onChange={(e) => setNewStaffForm({ ...newStaffForm, initialPassword: e.target.value })}
                        placeholder="e.g. admin123"
                        className="w-full px-3 py-2 border border-purple-200 rounded-lg bg-white font-mono focus:ring-1 focus:ring-purple-600 focus:outline-hidden"
                      />
                      <span className="text-[10px] text-slate-500 mt-0.5 block">
                        Login User ID will be auto-generated PDS ID (e.g. PDS0106) and registered Phone.
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAddStaffOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold shadow-xs"
                >
                  Create Staff Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff Password Reset Modal */}
      {staffForPasswordReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-purple-100 text-purple-700">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Reset Portal Password</h3>
                  <p className="text-xs text-slate-500 font-mono">
                    {staffForPasswordReset.name} ({staffForPasswordReset.employeeId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStaffForPasswordReset(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {staffPasswordResetSuccess ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                <span>{staffPasswordResetSuccess}</span>
              </div>
            ) : (
              <form onSubmit={handleResetStaffPasswordSubmit} className="space-y-4 text-xs">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600 space-y-1">
                  <div><strong>Login User ID:</strong> <span className="font-mono text-blue-900">{staffForPasswordReset.employeeId}</span></div>
                  <div><strong>Registered Phone:</strong> {staffForPasswordReset.phone}</div>
                  <div><strong>Role:</strong> {staffForPasswordReset.systemRole || 'TEACHER'}</div>
                </div>

                <div>
                  <label className="block text-slate-700 font-medium mb-1">New Portal Password *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newStaffPasswordInput}
                    onChange={(e) => setNewStaffPasswordInput(e.target.value)}
                    placeholder="Enter at least 6 characters"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-purple-600 focus:outline-hidden"
                  />
                  <div className="flex items-center justify-between mt-1 text-[11px] text-slate-500">
                    <span>Must be at least 6 characters</span>
                    <button
                      type="button"
                      onClick={() => setNewStaffPasswordInput('admin123')}
                      className="text-purple-600 hover:text-purple-800 font-semibold"
                    >
                      Use "admin123"
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setStaffForPasswordReset(null)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isResettingPassword || !newStaffPasswordInput.trim()}
                    className="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-lg font-semibold shadow-xs disabled:opacity-50"
                  >
                    {isResettingPassword ? 'Updating Password...' : 'Save New Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {selectedStaffForId && (
        <PrintableIdCardModal
          staff={selectedStaffForId}
          isOpen={true}
          onClose={() => setSelectedStaffForId(null)}
          settings={settings}
        />
      )}
    </div>
  );
};
