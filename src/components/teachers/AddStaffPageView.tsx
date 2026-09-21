import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  CheckCircle2,
  Copy,
  CreditCard,
  DollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck,
  FileText,
  GraduationCap,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Plus,
  School,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AcademicClass,
  AttachedDocument,
  Subject,
  TeacherStaff,
  UserRole,
} from '../../types';
import { api } from '../../services/api';
import { FileUploadComponent } from '../common/FileUploadComponent';
import { fileUploadService } from '../../services/fileUploadService';

interface AddStaffPageViewProps {
  onBack: () => void;
  onStaffAdded: (newStaff: TeacherStaff) => void;
  currentUserRole?: UserRole;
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

const DOCUMENT_TYPES = [
  { id: 'AADHAAR', label: 'Aadhaar / ID Proof' },
  { id: 'QUALIFICATION', label: 'Qualification Certificate' },
  { id: 'EXPERIENCE', label: 'Experience Certificate' },
  { id: 'APPOINTMENT', label: 'Joining / Appointment Letter' },
  { id: 'OTHER', label: 'Other Documents' },
];

export const AddStaffPageView: React.FC<AddStaffPageViewProps> = ({
  onBack,
  onStaffAdded,
  currentUserRole = 'SUPER_ADMIN',
}) => {
  const isPayrollAuthorized = [
    'SUPER_ADMIN',
    'SCHOOL_ADMIN',
    'PRINCIPAL',
    'ACCOUNTANT',
    'HR_STAFF',
  ].includes(currentUserRole);

  // Auto-generated Employee ID
  const [employeeId, setEmployeeId] = useState<string>('');

  // Registration Outcome Summary State
  const [registrationSummary, setRegistrationSummary] = useState<{
    staff: TeacherStaff;
    employeeId: string;
    portalUserId: string;
    email?: string | null;
    emailStatus: 'SENT' | 'FAILED' | 'SKIPPED_NO_EMAIL';
    emailError?: string;
    message: string;
  } | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [resendStatusMessage, setResendStatusMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Dynamic Academics Data
  const [academicClasses, setAcademicClasses] = useState<AcademicClass[]>([]);
  const [academicSubjects, setAcademicSubjects] = useState<Subject[]>([]);

  // Form State
  // 1. Personal Information
  const [fullName, setFullName] = useState('');
  const [photo, setPhoto] = useState('');
  const [photoFileKey, setPhotoFileKey] = useState('');
  const [fatherOrMotherName, setFatherOrMotherName] = useState('');
  const [dob, setDob] = useState('1990-01-01');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | 'OTHER'>('MALE');
  const [bloodGroup, setBloodGroup] = useState('B+');
  const [mobileNumber, setMobileNumber] = useState('');
  const [emailAddress, setEmailAddress] = useState('');
  const [alternateMobile, setAlternateMobile] = useState('');
  const [residentialAddress, setResidentialAddress] = useState('');
  const [city, setCity] = useState('Sheohar');
  const [state, setState] = useState('Bihar');
  const [pincode, setPincode] = useState('843329');
  const [emergencyContact, setEmergencyContact] = useState('');

  // 2. Professional Information
  const [designation, setDesignation] = useState('TGT Teacher');
  const [highestQualification, setHighestQualification] = useState('');
  const [dateOfJoining, setDateOfJoining] = useState(
    new Date().toISOString().substring(0, 10)
  );
  const [employmentType, setEmploymentType] = useState('Full Time');
  const [totalExperience, setTotalExperience] = useState('3 Years');
  const [selectedSubjectExpertise, setSelectedSubjectExpertise] = useState<string[]>([]);
  const [classesQualified, setClassesQualified] = useState<string[]>([]);
  const [certifications, setCertifications] = useState('');

  // 3. School Assignment
  const [assignedClassId, setAssignedClassId] = useState('');
  const [assignedSection, setAssignedSection] = useState('');
  const [assignedSubjectName, setAssignedSubjectName] = useState('');
  const [isClassTeacher, setIsClassTeacher] = useState(false);

  // 4. Payroll
  const [monthlySalary, setMonthlySalary] = useState<number>(45000);
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [uanNumber, setUanNumber] = useState('');

  // 5. Documents
  const [documents, setDocuments] = useState<AttachedDocument[]>([]);
  const [currentDocType, setCurrentDocType] = useState('AADHAAR');
  const [docCustomTitle, setDocCustomTitle] = useState('');

  // 6. Portal Access
  const [enableLogin, setEnableLogin] = useState(true);
  const [portalRole, setPortalRole] = useState<UserRole>('TEACHER');
  const [initialPassword, setInitialPassword] = useState('Pds@2026');
  const [showPassword, setShowPassword] = useState(false);
  const [accountStatus, setAccountStatus] = useState<'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'LEFT_SCHOOL'>('ACTIVE');

  // UI / Validation State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [formTouched, setFormTouched] = useState(false);

  // Load data on mount
  useEffect(() => {
    const nextId = api.getNextStaffEmployeeId();
    setEmployeeId(nextId);
    const classes = api.getClasses();
    const subs = api.getSubjects();
    setAcademicClasses(classes);
    setAcademicSubjects(subs);
  }, []);

  // Sync designation to portal role
  useEffect(() => {
    const des = designation.toLowerCase();
    if (des.includes('principal')) {
      setPortalRole('PRINCIPAL');
    } else if (des.includes('accountant') || des.includes('cashier')) {
      setPortalRole('ACCOUNTANT');
    } else if (des.includes('hostel') || des.includes('warden')) {
      setPortalRole('HOSTEL_WARDEN');
    } else if (des.includes('transport')) {
      setPortalRole('TRANSPORT_MANAGER');
    } else if (des.includes('hr') || des.includes('administrative officer')) {
      setPortalRole('HR_STAFF');
    } else {
      setPortalRole('TEACHER');
    }
  }, [designation]);

  const selectedClassObj = academicClasses.find(
    (c) => c.id === assignedClassId || c.name === assignedClassId
  );
  const availableSections = selectedClassObj?.sections || ['A'];

  useEffect(() => {
    if (selectedClassObj && availableSections.length > 0) {
      if (!availableSections.includes(assignedSection)) {
        setAssignedSection(availableSections[0]);
      }
    } else {
      setAssignedSection('');
    }
  }, [assignedClassId, selectedClassObj]);

  const toggleSubjectExpertise = (subName: string) => {
    if (selectedSubjectExpertise.includes(subName)) {
      setSelectedSubjectExpertise(selectedSubjectExpertise.filter((s) => s !== subName));
    } else {
      setSelectedSubjectExpertise([...selectedSubjectExpertise, subName]);
    }
  };

  const toggleQualifiedClass = (className: string) => {
    if (classesQualified.includes(className)) {
      setClassesQualified(classesQualified.filter((c) => c !== className));
    } else {
      setClassesQualified([...classesQualified, className]);
    }
  };

  const handleDocumentUploaded = (res: {
    fileKey: string;
    originalFileName: string;
    contentType?: string;
    fileSize?: number;
    uploadedAt: string;
  }) => {
    const docTypeObj = DOCUMENT_TYPES.find((d) => d.id === currentDocType);
    const title = docCustomTitle.trim() || docTypeObj?.label || res.originalFileName;

    const newDoc: AttachedDocument = {
      id: `doc-${Date.now()}`,
      title,
      fileKey: res.fileKey,
      originalFileName: res.originalFileName,
      contentType: res.contentType,
      fileSize: res.fileSize,
      uploadedAt: res.uploadedAt,
    };

    setDocuments([...documents, newDoc]);
    setDocCustomTitle('');
  };

  const handleRemoveDocument = async (docId: string, fileKey?: string) => {
    if (fileKey) {
      try {
        await fileUploadService.deleteFile(fileKey);
      } catch (err) {
        console.error('Failed to delete file from storage', err);
      }
    }
    setDocuments(documents.filter((d) => d.id !== docId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormTouched(true);
    setErrorMessage(null);

    if (!fullName.trim()) {
      setErrorMessage('Please provide the Full Name of the faculty/staff member.');
      return;
    }

    if (!mobileNumber.trim()) {
      setErrorMessage('Please provide a primary Mobile Number.');
      return;
    }

    if (!designation.trim()) {
      setErrorMessage('Please select a Designation.');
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
      } else if (
        desLower.includes('administrative') ||
        desLower.includes('officer') ||
        desLower.includes('hr')
      ) {
        dept = 'ADMINISTRATION';
      }

      const assignedClassesList: string[] = [];
      if (assignedClassId) {
        const clsName = selectedClassObj ? selectedClassObj.name : assignedClassId;
        const fullClassWithSection = assignedSection
          ? `${clsName}-${assignedSection}`
          : clsName;
        assignedClassesList.push(fullClassWithSection);
      }

      const assignedSubjectsList: string[] = [];
      if (assignedSubjectName) {
        assignedSubjectsList.push(assignedSubjectName);
      }

      const staffData: Partial<TeacherStaff> & { name: string; phone: string } = {
        name: fullName.trim(),
        employeeId: employeeId || api.getNextStaffEmployeeId(),
        photo: photo || undefined,
        photoFileKey: photoFileKey || undefined,
        documents: documents.length > 0 ? documents : undefined,
        fatherOrMotherName: fatherOrMotherName.trim() || undefined,
        fatherName: fatherOrMotherName.trim() || undefined,
        dob,
        gender,
        bloodGroup,
        phone: mobileNumber.trim(),
        email: emailAddress.trim() || undefined,
        alternatePhone: alternateMobile.trim() || undefined,
        address: residentialAddress.trim() || 'Staff Quarters, PDS Campus',
        city: city.trim() || 'Sheohar',
        state: state.trim() || 'Bihar',
        pincode: pincode.trim() || '843329',
        emergencyContact: emergencyContact.trim() || mobileNumber.trim(),
        designation,
        department: dept,
        qualification: highestQualification.trim() || 'Post Graduate / B.Ed',
        joiningDate: dateOfJoining,
        employmentType,
        totalExperience,
        subjectExpertise: selectedSubjectExpertise.length > 0 ? selectedSubjectExpertise : undefined,
        specializationSubjects: selectedSubjectExpertise.length > 0 ? selectedSubjectExpertise : undefined,
        classesQualifiedToTeach: classesQualified.length > 0 ? classesQualified.join(', ') : undefined,
        certifications: certifications.trim() || undefined,
        assignedClasses: assignedClassesList,
        assignedSubjects: assignedSubjectsList,
        classTeacherOf:
          isClassTeacher && assignedClassId
            ? assignedSection
              ? `${selectedClassObj?.name || assignedClassId}-${assignedSection}`
              : selectedClassObj?.name || assignedClassId
            : undefined,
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
        status: 'ACTIVE',
        loginEnabled: enableLogin,
        systemRole: portalRole,
        role: portalRole,
        accountStatus: accountStatus,
      };

      const result = await api.addStaffAsync(staffData);
      const newStaff = result.staff;

      // Confirm file association in Cloudflare R2
      if (photoFileKey) {
        await fileUploadService.confirmFileAssociation(photoFileKey, {
          type: 'STAFF',
          id: newStaff.id,
        });
      }

      for (const doc of documents) {
        if (doc.fileKey) {
          await fileUploadService.confirmFileAssociation(doc.fileKey, {
            type: 'STAFF',
            id: newStaff.id,
          });
        }
      }

      setRegistrationSummary(result);
      setIsSubmitting(false);
    } catch (err: any) {
      console.error('Failed to add staff member:', err);
      setErrorMessage(err.message || 'An unexpected error occurred while adding staff.');
      setIsSubmitting(false);
    }
  };

  const handleResendCredentials = async () => {
    if (!registrationSummary?.staff?.id) return;
    setIsResending(true);
    setResendStatusMessage(null);
    try {
      const res = await api.resendStaffCredentials(registrationSummary.staff.id);
      if (res.success && res.emailDispatched) {
        setResendStatusMessage(
          `Credentials successfully sent to ${res.email || registrationSummary.email || 'the registered email address'}!`
        );
        setRegistrationSummary((prev) =>
          prev ? { ...prev, emailStatus: 'SENT', message: 'Credentials email sent successfully.' } : null
        );
      } else {
        setResendStatusMessage(
          res.message || res.error || 'Failed to send credentials email. Please verify SMTP settings.'
        );
      }
    } catch (err: any) {
      setResendStatusMessage(err?.message || 'Error occurred while contacting server.');
    } finally {
      setIsResending(false);
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  if (registrationSummary) {
    const { staff, employeeId: empId, portalUserId, email, emailStatus } = registrationSummary;

    return (
      <div className="max-w-3xl mx-auto space-y-6 py-4 pb-16">
        {/* Navigation Breadcrumb */}
        <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Directory</span>
            </button>
            <div className="h-4 w-px bg-slate-200" />
            <span className="text-xs text-slate-500 font-medium">Faculty & Staff Registration</span>
          </div>
          <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 font-bold px-3 py-1 rounded-full flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Profile Saved</span>
          </div>
        </div>

        {/* Hero Card */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 p-6 sm:p-8 text-white relative">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  <span className="text-[11px] font-bold tracking-wider uppercase text-blue-300 block">
                    Residential PDS Public School, Sheohar
                  </span>
                  <h2 className="text-2xl font-black tracking-tight text-white">
                    Registration Completed
                  </h2>
                  <p className="text-xs text-slate-300 mt-0.5 font-medium">
                    {staff.name} has been successfully registered in faculty & staff records.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Status Message Alert */}
          <div className="p-6 sm:p-8 space-y-6">
            {emailStatus === 'SENT' && (
              <div className="p-4 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-emerald-950 flex items-start gap-3 shadow-2xs">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed font-semibold">
                  Staff registered successfully. Employee ID:{' '}
                  <strong className="font-mono text-emerald-900 font-black">{empId}</strong>.
                  Login credentials have been sent to the registered email address.
                </div>
              </div>
            )}

            {emailStatus === 'SKIPPED_NO_EMAIL' && (
              <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-950 flex items-start gap-3 shadow-2xs">
                <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed font-semibold">
                  Staff registered successfully. Employee ID:{' '}
                  <strong className="font-mono text-amber-900 font-black">{empId}</strong>.
                  No email was provided, so login credentials were not sent by email.
                </div>
              </div>
            )}

            {emailStatus === 'FAILED' && (
              <div className="p-4 rounded-2xl bg-rose-50/90 border border-rose-200 text-rose-950 flex items-start gap-3 shadow-2xs">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed font-semibold">
                  Staff registered successfully, but the credential email could not be sent. Please retry sending the credentials from the staff profile.
                </div>
              </div>
            )}

            {/* Resend Status Banner if triggered */}
            {resendStatusMessage && (
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold flex items-center gap-2">
                <Info className="w-4 h-4 text-blue-600 shrink-0" />
                <span>{resendStatusMessage}</span>
              </div>
            )}

            {/* Key Information Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Employee ID
                </span>
                <div className="flex items-center justify-between">
                  <span className="text-lg font-mono font-black text-slate-900 tracking-wide">
                    {empId}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(empId)}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition-colors text-xs flex items-center gap-1 font-semibold"
                    title="Copy Employee ID"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedId ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Portal User ID
                </span>
                <span className="text-lg font-mono font-black text-blue-950 tracking-wide block">
                  {portalUserId}
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Email Address
                </span>
                <div className="flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {email || <span className="text-slate-400 italic font-normal">Not Provided</span>}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Credential Email Status
                </span>
                <div>
                  {emailStatus === 'SENT' && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full text-xs font-bold border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Sent ✓</span>
                    </span>
                  )}
                  {emailStatus === 'SKIPPED_NO_EMAIL' && (
                    <span className="inline-flex items-center gap-1 text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full text-xs font-bold border border-slate-200">
                      <span>Not Sent (No email)</span>
                    </span>
                  )}
                  {emailStatus === 'FAILED' && (
                    <span className="inline-flex items-center gap-1 text-rose-700 bg-rose-50 px-2.5 py-1 rounded-full text-xs font-bold border border-rose-200">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                      <span>Failed to Send ⚠</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Staff Details Card */}
            <div className="p-4 rounded-2xl bg-slate-50/50 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-slate-900 text-sm">{staff.name}</div>
                <div className="text-slate-500 font-medium">
                  {staff.designation} • {staff.department} Department • {staff.systemRole || 'TEACHER'}
                </div>
              </div>
              <div className="text-slate-600 font-medium">
                Phone: <strong className="text-slate-900">{staff.phone}</strong>
              </div>
            </div>

            {/* Actions Toolbar */}
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={onBack}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors inline-flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Return to Staff Directory</span>
              </button>

              <div className="w-full sm:w-auto flex flex-col sm:flex-row items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleResendCredentials}
                  disabled={isResending}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  title="Resend welcome email with login credentials"
                >
                  {isResending ? (
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-700" />
                  ) : (
                    <Mail className="w-4 h-4 text-indigo-700" />
                  )}
                  <span>Resend Credentials</span>
                </button>

                <button
                  type="button"
                  onClick={() => onStaffAdded(staff)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold transition-colors shadow-xs inline-flex items-center justify-center gap-2"
                >
                  <span>View Staff Profile</span>
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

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
            <span>Back to Directory</span>
          </button>
          <div className="h-4 w-px bg-slate-200 hidden sm:block" />
          <div className="text-xs text-slate-500">
            <span>Faculty & Staff Directory</span> / <strong className="text-slate-900">Add New Member</strong>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-2"
          >
            {isSubmitting ? (
              <span>Registering...</span>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Faculty Record</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Page Title Banner */}
      <div className="p-6 sm:p-7 rounded-3xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white shadow-md border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold tracking-wider uppercase text-blue-400">Institutional Faculty Registry</span>
          <h1 className="text-2xl sm:text-3xl font-black mt-1">Register Faculty & Staff Member</h1>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Register new teaching and administrative staff into Patel Memorial Inter College, Sheohar. Complete with employee ID assignment, official photo, documents, and portal login credentials.
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-md text-right shrink-0">
          <span className="text-[11px] text-blue-200 block">Generated Employee ID</span>
          <span className="font-mono text-xl font-bold text-amber-300">{employeeId || 'PDS0001'}</span>
        </div>
      </div>

      {/* Error Message Alert */}
      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <strong className="block font-bold">Registration Incomplete:</strong>
            <span>{errorMessage}</span>
          </div>
        </div>
      )}

      {/* Form Content */}
      <form onSubmit={handleSubmit} className="space-y-8">
        {/* ======================================================== */}
        {/* SECTION 1: PERSONAL INFORMATION */}
        {/* ======================================================== */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-100 pb-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs">
              1
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Personal Information</h2>
              <p className="text-[11px] text-slate-500">Legal identification and residential contact details</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Photo Upload */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <User className="w-4 h-4 text-blue-600" />
                <span>Faculty Photo *</span>
              </span>
              <p className="text-[11px] text-slate-500">
                Upload official passport-size photograph for identity card and records.
              </p>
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

            {/* Core Personal Details */}
            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Full Name <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rajesh Kumar Sharma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Father's / Mother's Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Rameshwar Sharma"
                  value={fatherOrMotherName}
                  onChange={(e) => setFatherOrMotherName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Gender
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Blood Group
                </label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Primary Mobile Number <span className="text-rose-600">*</span>
                </label>
                <input
                  type="tel"
                  required
                  placeholder="e.g. 9876543210"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="e.g. rajesh@pateldps.edu.in"
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Alternate Mobile Number
                </label>
                <input
                  type="tel"
                  placeholder="e.g. 9123456780"
                  value={alternateMobile}
                  onChange={(e) => setAlternateMobile(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Emergency Contact
                </label>
                <input
                  type="tel"
                  placeholder="e.g. 9876543210"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>
            </div>
          </div>

          {/* Address Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Residential Address
              </label>
              <input
                type="text"
                placeholder="House No, Ward, Street or Campus Quarter..."
                value={residentialAddress}
                onChange={(e) => setResidentialAddress(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">State</label>
              <input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">PIN Code</label>
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* SECTION 2: PROFESSIONAL INFORMATION */}
        {/* ======================================================== */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-100 pb-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-xs">
              2
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Professional Information</h2>
              <p className="text-[11px] text-slate-500">Academic credentials, designation, and subject expertise</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Employee ID <span className="text-blue-600">(Auto-Generated)</span>
              </label>
              <input
                type="text"
                readOnly
                value={employeeId}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 font-mono font-bold text-blue-900 text-xs cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Designation <span className="text-rose-600">*</span>
              </label>
              <select
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden font-medium"
              >
                {DESIGNATION_OPTIONS.map((des) => (
                  <option key={des} value={des}>
                    {des}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Employment Type
              </label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
              >
                {EMPLOYMENT_TYPES.map((et) => (
                  <option key={et} value={et}>
                    {et}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Highest Academic Qualification
              </label>
              <input
                type="text"
                placeholder="e.g. M.Sc (Physics), B.Ed, CTET"
                value={highestQualification}
                onChange={(e) => setHighestQualification(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Date of Joining
              </label>
              <input
                type="date"
                value={dateOfJoining}
                onChange={(e) => setDateOfJoining(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Total Teaching Experience
              </label>
              <input
                type="text"
                placeholder="e.g. 5 Years in CBSE Institutions"
                value={totalExperience}
                onChange={(e) => setTotalExperience(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
              />
            </div>
          </div>

          {/* Subject Expertise Multi-select */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700">
              Subject Expertise <span className="text-[11px] text-slate-400 font-normal">(Select subjects teacher is certified to teach)</span>
            </label>
            <div className="flex flex-wrap gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl min-h-[48px]">
              {academicSubjects.length === 0 ? (
                <span className="text-xs text-slate-400">Loading academic subjects...</span>
              ) : (
                academicSubjects.map((sub) => {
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
                })
              )}
            </div>
          </div>

          {/* Classes Qualified to Teach */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700">
              Classes Qualified to Teach
            </label>
            <div className="flex flex-wrap gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl min-h-[48px]">
              {academicClasses.map((cls) => {
                const isSelected = classesQualified.includes(cls.name);
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => toggleQualifiedClass(cls.name)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      isSelected
                        ? 'bg-purple-700 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {cls.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* SECTION 3: SCHOOL ASSIGNMENT */}
        {/* ======================================================== */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-100 pb-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-xs">
              3
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Academic & Classroom Assignment</h2>
              <p className="text-[11px] text-slate-500">Initial class teaching allocations and subject load</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Assigned Class
              </label>
              <select
                value={assignedClassId}
                onChange={(e) => setAssignedClassId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="">-- No Initial Class --</option>
                {academicClasses.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Assigned Section
              </label>
              <select
                value={assignedSection}
                onChange={(e) => setAssignedSection(e.target.value)}
                disabled={!assignedClassId}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white disabled:bg-slate-100"
              >
                {availableSections.map((sec) => (
                  <option key={sec} value={sec}>
                    Section {sec}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Assigned Primary Subject
              </label>
              <select
                value={assignedSubjectName}
                onChange={(e) => setAssignedSubjectName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="">-- Select Subject --</option>
                {academicSubjects.map((sub) => (
                  <option key={sub.id} value={sub.name}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Class Teacher Responsibility Toggle */}
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between">
            <div>
              <span className="font-bold text-blue-950 text-xs block">
                Assign as Designated Class Teacher
              </span>
              <span className="text-[11px] text-blue-700">
                Grant daily student attendance, section diary, and report card verification permissions.
              </span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isClassTeacher}
                onChange={(e) => setIsClassTeacher(e.target.checked)}
                disabled={!assignedClassId}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
            </label>
          </div>
        </div>

        {/* ======================================================== */}
        {/* SECTION 4: PAYROLL & BANK DETAILS */}
        {/* ======================================================== */}
        {isPayrollAuthorized && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
            <div className="border-b border-slate-100 pb-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-xs">
                4
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Payroll & Bank Details</h2>
                <p className="text-[11px] text-slate-500">Compensation package and direct deposit banking configuration</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Monthly Gross Salary (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  value={monthlySalary}
                  onChange={(e) => setMonthlySalary(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Bank Account Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. 501004819201"
                  value={bankAccountNo}
                  onChange={(e) => setBankAccountNo(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  IFSC Code
                </label>
                <input
                  type="text"
                  placeholder="e.g. SBIN0001234"
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Bank Name</label>
                <input
                  type="text"
                  placeholder="e.g. State Bank of India"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Branch Name</label>
                <input
                  type="text"
                  placeholder="e.g. Sheohar Main Branch"
                  value={bankBranch}
                  onChange={(e) => setBankBranch(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">PAN Number</label>
                <input
                  type="text"
                  placeholder="e.g. ABCDE1234F"
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* SECTION 5: DOCUMENTS */}
        {/* ======================================================== */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-100 pb-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs">
              5
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Documents & Certificates</h2>
              <p className="text-[11px] text-slate-500">Official educational certificates, identification proofs, and joining letters</p>
            </div>
          </div>

          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Document Type</label>
                <select
                  value={currentDocType}
                  onChange={(e) => setCurrentDocType(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  {DOCUMENT_TYPES.map((dt) => (
                    <option key={dt.id} value={dt.id}>
                      {dt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Custom Title (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. B.Ed Degree Certificate (2022)"
                  value={docCustomTitle}
                  onChange={(e) => setDocCustomTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <FileUploadComponent
              uploadType="teacher-document"
              onUploadComplete={handleDocumentUploaded}
            />
          </div>

          {documents.length > 0 && (
            <div className="space-y-2 pt-2">
              <span className="text-xs font-bold text-slate-800">Attached Certificates ({documents.length})</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs shadow-2xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileCheck className="w-4 h-4 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900 block truncate">{doc.title}</span>
                        <span className="text-[10px] text-slate-500 truncate block">{doc.originalFileName}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDocument(doc.id, doc.fileKey)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* SECTION 6: ERP PORTAL ACCESS & CREDENTIALS */}
        {/* ======================================================== */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-100 pb-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold text-xs">
              6
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">ERP Portal Access & Login Credentials</h2>
              <p className="text-[11px] text-slate-500">Account creation for single school management system</p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-200 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-bold text-purple-950 text-xs block">Enable Portal Account</span>
                <span className="text-[11px] text-purple-800">
                  Allow staff member to sign in to attendance, timetable, and classroom portals.
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableLogin}
                  onChange={(e) => setEnableLogin(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
              </label>
            </div>

            {enableLogin && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-purple-200">
                <div>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Portal User ID</span>
                  <div className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-mono font-bold text-purple-900 text-xs">
                    {employeeId || 'PDS0001'}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Assigned Portal Role</span>
                  <select
                    value={portalRole}
                    onChange={(e) => setPortalRole(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white font-medium"
                  >
                    <option value="TEACHER">TEACHER</option>
                    <option value="PRINCIPAL">PRINCIPAL</option>
                    <option value="ACCOUNTANT">ACCOUNTANT</option>
                    <option value="HOSTEL_WARDEN">HOSTEL_WARDEN</option>
                    <option value="TRANSPORT_MANAGER">TRANSPORT_MANAGER</option>
                    <option value="HR_STAFF">HR_STAFF</option>
                  </select>
                </div>

                <div>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Initial Password</span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={initialPassword}
                      onChange={(e) => setInitialPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Submission Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <button
            type="button"
            onClick={onBack}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
          >
            Cancel & Return to Directory
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto px-7 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <span>Saving Staff Record...</span>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Complete Registration & Save Staff</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
