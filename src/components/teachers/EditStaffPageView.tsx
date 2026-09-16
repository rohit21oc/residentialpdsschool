import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Save,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react';
import {
  AcademicClass,
  Subject,
  TeacherStaff,
  UserRole,
} from '../../types';
import { api } from '../../services/api';
import { FileUploadComponent } from '../common/FileUploadComponent';
import { fileUploadService } from '../../services/fileUploadService';

interface EditStaffPageViewProps {
  staff: TeacherStaff;
  currentUserRole: UserRole;
  onBack: () => void;
  onStaffUpdated: (updated: TeacherStaff) => void;
}

const DESIGNATION_OPTIONS = [
  'Principal',
  'Vice Principal',
  'PGT Teacher',
  'TGT Teacher',
  'PRT Teacher',
  'Head of Department',
  'Academic Coordinator',
  'Librarian',
  'Lab Assistant',
  'Administrative Officer',
  'Accountant / Cashier',
  'Hostel Warden',
  'Transport Manager',
  'HR & Administrative Staff',
  'Other',
];

const EMPLOYMENT_TYPES = [
  'Full Time',
  'Part Time',
  'Contract',
  'Temporary',
];

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const EditStaffPageView: React.FC<EditStaffPageViewProps> = ({
  staff,
  currentUserRole,
  onBack,
  onStaffUpdated,
}) => {
  const isSuperAdmin = currentUserRole === 'SUPER_ADMIN';

  const [academicClasses, setAcademicClasses] = useState<AcademicClass[]>([]);
  const [academicSubjects, setAcademicSubjects] = useState<Subject[]>([]);

  // Form State initialized from staff
  const [fullName, setFullName] = useState(staff.name);
  const [photo, setPhoto] = useState(staff.photo || '');
  const [photoFileKey, setPhotoFileKey] = useState(staff.photoFileKey || '');
  const [fatherOrMotherName, setFatherOrMotherName] = useState(staff.fatherOrMotherName || staff.fatherName || '');
  const [dob, setDob] = useState(staff.dob || '1990-01-01');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | 'OTHER'>(staff.gender || 'MALE');
  const [bloodGroup, setBloodGroup] = useState(staff.bloodGroup || 'B+');
  const [mobileNumber, setMobileNumber] = useState(staff.phone || '');
  const [emailAddress, setEmailAddress] = useState(staff.email || '');
  const [alternateMobile, setAlternateMobile] = useState(staff.alternatePhone || '');
  const [residentialAddress, setResidentialAddress] = useState(staff.address || '');
  const [city, setCity] = useState(staff.city || 'Sheohar');
  const [state, setState] = useState(staff.state || 'Bihar');
  const [pincode, setPincode] = useState(staff.pincode || '843329');
  const [emergencyContact, setEmergencyContact] = useState(staff.emergencyContact || '');

  // Professional Information
  const [designation, setDesignation] = useState(staff.designation);
  const [highestQualification, setHighestQualification] = useState(staff.qualification || '');
  const [dateOfJoining, setDateOfJoining] = useState(staff.joiningDate || new Date().toISOString().substring(0, 10));
  const [employmentType, setEmploymentType] = useState(staff.employmentType || 'Full Time');
  const [totalExperience, setTotalExperience] = useState(staff.totalExperience || `${staff.experienceYears || 0} Years`);
  const [selectedSubjectExpertise, setSelectedSubjectExpertise] = useState<string[]>(
    staff.subjectExpertise || staff.specializationSubjects || []
  );
  const [classesQualified, setClassesQualified] = useState<string[]>(
    staff.classesQualifiedToTeach ? staff.classesQualifiedToTeach.split(',').map((s) => s.trim()) : []
  );
  const [certifications, setCertifications] = useState(staff.certifications || '');

  // School Assignment
  const [assignedClassTeacherOf, setAssignedClassTeacherOf] = useState(staff.classTeacherOf || '');

  // Payroll
  const initialMonthlySalary = typeof staff.salary === 'object' ? (staff.salary?.net || staff.salary?.basic || 50000) : (staff.salary || 50000);
  const [monthlySalary, setMonthlySalary] = useState<number>(Number(initialMonthlySalary));
  const [bankAccountNo, setBankAccountNo] = useState(staff.bankAccountNo || '');
  const [ifscCode, setIfscCode] = useState(staff.ifscCode || '');
  const [bankName, setBankName] = useState(staff.bankName || '');
  const [bankBranch, setBankBranch] = useState(staff.bankBranch || '');
  const [panNumber, setPanNumber] = useState(staff.panNumber || '');
  const [uanNumber, setUanNumber] = useState(staff.uanNumber || '');

  // Status & Portal
  const [status, setStatus] = useState(staff.status || 'ACTIVE');
  const [enableLogin, setEnableLogin] = useState(staff.loginEnabled !== false);
  const [portalRole, setPortalRole] = useState<UserRole>(staff.systemRole || staff.role || 'TEACHER');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setAcademicClasses(api.getClasses());
    setAcademicSubjects(api.getSubjects());
  }, []);

  if (!isSuperAdmin) {
    return (
      <div className="p-8 bg-white rounded-2xl border border-rose-200 text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600">
          Only Super Administrators have permission to edit faculty and staff profiles.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
        >
          Return to Profile
        </button>
      </div>
    );
  }

  const toggleSubjectExpertise = (subName: string) => {
    if (selectedSubjectExpertise.includes(subName)) {
      setSelectedSubjectExpertise(selectedSubjectExpertise.filter((s) => s !== subName));
    } else {
      setSelectedSubjectExpertise([...selectedSubjectExpertise, subName]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!fullName.trim()) {
      setErrorMessage('Full Name is required.');
      return;
    }
    if (!mobileNumber.trim()) {
      setErrorMessage('Mobile Number is required.');
      return;
    }

    setIsSubmitting(true);

    try {
      let dept: 'ACADEMICS' | 'ADMINISTRATION' | 'ACCOUNTS' | 'SPORTS' | 'HOSTEL' | 'TRANSPORT' = 'ACADEMICS';
      const desLower = designation.toLowerCase();
      if (desLower.includes('accountant') || desLower.includes('cashier')) {
        dept = 'ACCOUNTS';
      } else if (desLower.includes('hostel') || desLower.includes('warden')) {
        dept = 'HOSTEL';
      } else if (desLower.includes('transport')) {
        dept = 'TRANSPORT';
      } else if (desLower.includes('administrative') || desLower.includes('officer') || desLower.includes('hr')) {
        dept = 'ADMINISTRATION';
      }

      const updates: Partial<TeacherStaff> = {
        name: fullName.trim(),
        photo: photo || staff.photo,
        photoFileKey: photoFileKey || staff.photoFileKey,
        fatherOrMotherName: fatherOrMotherName.trim() || undefined,
        fatherName: fatherOrMotherName.trim() || undefined,
        dob,
        gender,
        bloodGroup,
        phone: mobileNumber.trim(),
        email: emailAddress.trim(),
        alternatePhone: alternateMobile.trim() || undefined,
        address: residentialAddress.trim(),
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        emergencyContact: emergencyContact.trim() || mobileNumber.trim(),
        designation,
        department: dept,
        qualification: highestQualification.trim(),
        joiningDate: dateOfJoining,
        employmentType,
        totalExperience,
        subjectExpertise: selectedSubjectExpertise,
        specializationSubjects: selectedSubjectExpertise,
        classesQualifiedToTeach: classesQualified.join(', '),
        certifications: certifications.trim() || undefined,
        classTeacherOf: assignedClassTeacherOf.trim() || undefined,
        monthlySalary: Number(monthlySalary) || 0,
        salary: {
          basic: Math.round(Number(monthlySalary || 0) * 0.6),
          allowances: Math.round(Number(monthlySalary || 0) * 0.4),
          deductions: 0,
          net: Number(monthlySalary || 0),
        },
        bankAccountNo: bankAccountNo.trim() || undefined,
        ifscCode: ifscCode.trim() || undefined,
        bankName: bankName.trim() || undefined,
        bankBranch: bankBranch.trim() || undefined,
        panNumber: panNumber.trim().toUpperCase() || undefined,
        uanNumber: uanNumber.trim() || undefined,
        status: status as any,
        loginEnabled: enableLogin,
        systemRole: portalRole,
        role: portalRole,
        accountStatus: status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
      };

      const updated = api.updateStaff(staff.id, updates);

      if (photoFileKey && photoFileKey !== staff.photoFileKey) {
        await fileUploadService.confirmFileAssociation(photoFileKey, {
          type: 'STAFF',
          id: staff.id,
        });
      }

      onStaffUpdated(updated);
    } catch (err: any) {
      console.error('Failed to update staff:', err);
      setErrorMessage(err.message || 'Failed to save changes.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Top Header & Breadcrumbs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Cancel & Back</span>
          </button>
          <div className="h-4 w-px bg-slate-200 hidden sm:block" />
          <div className="text-xs text-slate-500">
            <span>Faculty Profile</span> / <strong className="text-slate-900">Edit Profile ({staff.name})</strong>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Saving Changes...' : 'Save Profile Changes'}</span>
          </button>
        </div>
      </div>

      {/* Hero Banner */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white shadow-md border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold tracking-wider uppercase text-blue-400">Super Admin Mode</span>
          <h1 className="text-2xl font-black mt-1">Edit Faculty Record: {staff.name}</h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Modify personal records, academic qualifications, department designation, and banking parameters.
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-white/10 border border-white/20 text-right">
          <span className="text-[11px] text-blue-200 block">Employee ID</span>
          <span className="font-mono text-lg font-bold text-amber-300">{staff.employeeId}</span>
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Form Sections */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Personal Info */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
            <User className="w-4 h-4 text-blue-600" />
            <span>Personal Information</span>
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <span className="text-xs font-bold text-slate-800 block">Update Photo</span>
              <FileUploadComponent
                uploadType="teacher-photo"
                currentValue={photo}
                currentFileKey={photoFileKey}
                onUploadComplete={(res) => {
                  setPhoto(res.fileKey);
                  setPhotoFileKey(res.fileKey);
                }}
              />
            </div>

            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Legal Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Father's / Mother's Name</label>
                <input
                  type="text"
                  value={fatherOrMotherName}
                  onChange={(e) => setFatherOrMotherName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as any)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Blood Group</label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Phone *</label>
                <input
                  type="tel"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Alternate Mobile</label>
                <input
                  type="tel"
                  value={alternateMobile}
                  onChange={(e) => setAlternateMobile(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Emergency Contact</label>
                <input
                  type="tel"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">Residential Address</label>
              <input
                type="text"
                value={residentialAddress}
                onChange={(e) => setResidentialAddress(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">State</label>
              <input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">PIN Code</label>
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Professional Details */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
            <GraduationCap className="w-4 h-4 text-purple-600" />
            <span>Professional & Role Information</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Designation</label>
              <select
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white font-medium"
              >
                {DESIGNATION_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Employment Type</label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                {EMPLOYMENT_TYPES.map((et) => (
                  <option key={et} value={et}>
                    {et}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Date of Joining</label>
              <input
                type="date"
                value={dateOfJoining}
                onChange={(e) => setDateOfJoining(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Highest Qualification</label>
              <input
                type="text"
                value={highestQualification}
                onChange={(e) => setHighestQualification(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Total Experience</label>
              <input
                type="text"
                value={totalExperience}
                onChange={(e) => setTotalExperience(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white font-bold"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="ON_LEAVE">ON_LEAVE</option>
                <option value="RESIGNED">RESIGNED</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Class Teacher Assignment</label>
            <input
              type="text"
              placeholder="e.g. Class 10-A (Leave empty if not a Class Teacher)"
              value={assignedClassTeacherOf}
              onChange={(e) => setAssignedClassTeacherOf(e.target.value)}
              className="w-full sm:w-1/2 px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700">Subject Expertise</label>
            <div className="flex flex-wrap gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
              {academicSubjects.map((sub) => {
                const isSelected = selectedSubjectExpertise.includes(sub.name);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => toggleSubjectExpertise(sub.name)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      isSelected
                        ? 'bg-blue-700 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {sub.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Section 3: Payroll */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
            <span>Payroll & Bank Account Configuration</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Monthly Gross Salary (₹)</label>
              <input
                type="number"
                value={monthlySalary}
                onChange={(e) => setMonthlySalary(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Bank Account No</label>
              <input
                type="text"
                value={bankAccountNo}
                onChange={(e) => setBankAccountNo(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">IFSC Code</label>
              <input
                type="text"
                value={ifscCode}
                onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Bank Name</label>
              <input
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Branch</label>
              <input
                type="text"
                value={bankBranch}
                onChange={(e) => setBankBranch(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">PAN Number</label>
              <input
                type="text"
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <button
            type="button"
            onClick={onBack}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            Cancel & Return to Profile
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto px-7 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold shadow-md flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Saving Changes...' : 'Save Profile Changes'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
