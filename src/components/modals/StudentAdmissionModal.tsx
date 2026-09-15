import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  X,
  AlertCircle,
  FileText,
  CheckCircle2,
  KeyRound,
  Users,
  Lock,
  ChevronRight,
  ChevronLeft,
  UploadCloud,
  Check,
  Building2,
  Bus,
  ShieldCheck,
  User,
  GraduationCap,
  HeartPulse,
  Eye,
  Camera,
  Search,
  Link2,
} from 'lucide-react';
import { AcademicClass, Student, AttachedDocument } from '../../types';
import { api } from '../../services/api';
import { FileUploadComponent } from '../common/FileUploadComponent';
import { fileUploadService } from '../../services/fileUploadService';

interface StudentAdmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStudentAdmitted: (student: Student) => void;
  classes: AcademicClass[];
}

type AdmissionStep = 1 | 2 | 3 | 4 | 5 | 6;

const STEP_LABELS: { step: AdmissionStep; title: string; subtitle: string }[] = [
  { step: 1, title: 'Personal', subtitle: 'Vitals & Photo' },
  { step: 2, title: 'Parents', subtitle: 'Family & Link' },
  { step: 3, title: 'Academics', subtitle: 'Class & History' },
  { step: 4, title: 'Logistics', subtitle: 'Transport & Hostel' },
  { step: 5, title: 'Documents', subtitle: 'R2 Vault Upload' },
  { step: 6, title: 'Portal & Review', subtitle: 'Access & Submit' },
];

export const StudentAdmissionModal: React.FC<StudentAdmissionModalProps> = ({
  isOpen,
  onClose,
  onStudentAdmitted,
  classes,
}) => {
  const [currentStep, setCurrentStep] = useState<AdmissionStep>(1);

  const [formData, setFormData] = useState({
    // Step 1: Personal
    firstName: '',
    middleName: '',
    lastName: '',
    name: '',
    photo: '',
    photoFileKey: '',
    dob: '2012-05-15',
    gender: 'MALE' as 'MALE' | 'FEMALE' | 'OTHER',
    bloodGroup: 'B+',
    aadhaarNumber: '',
    category: 'GENERAL' as 'GENERAL' | 'OBC' | 'SC' | 'ST' | 'EWS',
    religion: 'Hindu',
    identificationMark: '',
    mobile: '',
    email: '',

    // Step 2: Parent / Guardian
    fatherName: '',
    fatherMobile: '',
    fatherOccupation: '',
    fatherEmail: '',
    motherName: '',
    motherMobile: '',
    motherOccupation: '',
    motherEmail: '',
    guardianName: '',
    guardianMobile: '',
    guardianRelationship: 'Guardian',
    parentName: '',
    parentPhone: '',
    parentEmail: '',
    parentOccupation: '',
    address: '',
    city: 'Sheohar',
    state: 'Bihar',
    pincode: '843329',
    emergencyContactName: '',
    emergencyContact: '',
    emergencyRelationship: 'Father',

    // Step 3: Academic
    classId: classes[0]?.id || 'c-10',
    className: classes[0]?.name || 'Class 10',
    section: 'A',
    academicSession: '2026-2027',
    admissionDate: new Date().toISOString().substring(0, 10),
    previousSchool: '',
    previousClass: '',
    previousMarks: '',

    // Step 4: Logistics
    transportRequired: false,
    transportRouteId: 'TR-1',
    transportStopName: 'Shahpur Road Crossing',
    hostelRequired: false,
    hostelName: 'Vivekananda Boys Hostel',
    hostelRoomId: 'HR-101',
    hostelBedNumber: 'Bed-1',

    // Step 5: Documents
    documents: [] as AttachedDocument[],
  });

  // Step 6: Portal Access
  const [enableStudentPortal, setEnableStudentPortal] = useState(true);
  const [studentInitialPassword, setStudentInitialPassword] = useState('admin123');
  const [enableParentPortal, setEnableParentPortal] = useState(true);
  const [parentInitialPassword, setParentInitialPassword] = useState('admin123');

  // Existing Parent Search & Linking
  const [parentSearchQuery, setParentSearchQuery] = useState('');
  const [existingParentMatch, setExistingParentMatch] = useState<{
    found: boolean;
    parentName: string;
    parentPhone: string;
    parentEmail?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    childrenCount: number;
    children: Student[];
  } | null>(null);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState({
    admissionNumber: '64010009',
    registrationNumber: 'PDS2026100009',
    rollNumber: '1',
  });

  // Dynamic preview of auto-generated identifiers
  useEffect(() => {
    if (isOpen) {
      const numbers = api.getNextStudentNumbers(formData.classId, formData.section);
      setPreviewData(numbers);
    }
  }, [isOpen, formData.classId, formData.section]);

  // Real-time parent lookup when father or mother phone is entered
  const handleParentLookup = (phone: string) => {
    const cleanPhone = phone.trim();
    if (cleanPhone.length >= 10) {
      const match = api.findExistingParent(cleanPhone);
      setExistingParentMatch(match);
    } else {
      setExistingParentMatch(null);
    }
  };

  const applyExistingParentDetails = () => {
    if (!existingParentMatch || !existingParentMatch.found) return;
    setFormData((prev) => ({
      ...prev,
      fatherName: prev.fatherName || existingParentMatch.parentName,
      parentName: existingParentMatch.parentName,
      fatherMobile: prev.fatherMobile || existingParentMatch.parentPhone,
      parentPhone: existingParentMatch.parentPhone,
      parentEmail: existingParentMatch.parentEmail || prev.parentEmail,
      fatherEmail: existingParentMatch.parentEmail || prev.fatherEmail,
      address: existingParentMatch.address || prev.address,
      city: existingParentMatch.city || prev.city,
      state: existingParentMatch.state || prev.state,
      pincode: existingParentMatch.pincode || prev.pincode,
    }));
  };

  const calculateAge = (dobString: string): string => {
    if (!dobString) return 'N/A';
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return 'N/A';
    const diffMs = Date.now() - dob.getTime();
    const ageDt = new Date(diffMs);
    const years = Math.abs(ageDt.getUTCFullYear() - 1970);
    return `${years} Years`;
  };

  if (!isOpen) return null;

  const handleNameChange = (field: 'firstName' | 'middleName' | 'lastName', value: string) => {
    setFormData((prev) => {
      const updated = { ...prev, [field]: value };
      updated.name = [updated.firstName, updated.middleName, updated.lastName].filter(Boolean).join(' ');
      return updated;
    });
  };

  const validateCurrentStep = (): boolean => {
    setValidationError(null);

    if (currentStep === 1) {
      const effectiveName = formData.name || [formData.firstName, formData.lastName].filter(Boolean).join(' ');
      if (!effectiveName.trim()) {
        setValidationError('Student First Name and Last Name are required.');
        return false;
      }
      if (!formData.dob) {
        setValidationError('Student Date of Birth is required.');
        return false;
      }
    }

    if (currentStep === 2) {
      const effectiveParentName = formData.parentName || formData.fatherName || formData.motherName || formData.guardianName;
      if (!effectiveParentName.trim()) {
        setValidationError('Please enter Father Name, Mother Name, or Guardian Name.');
        return false;
      }
      const effectivePhone = formData.parentPhone || formData.fatherMobile || formData.motherMobile;
      if (!effectivePhone.trim()) {
        setValidationError('Primary Parent Contact Phone Number is required.');
        return false;
      }
      if (!formData.address.trim()) {
        setValidationError('Residential Street Address is required.');
        return false;
      }
    }

    if (currentStep === 3) {
      if (!formData.classId) {
        setValidationError('Enrolled Class is required.');
        return false;
      }
    }

    return true;
  };

  const goToNextStep = () => {
    if (validateCurrentStep()) {
      setCurrentStep((prev) => Math.min(6, prev + 1) as AdmissionStep);
    }
  };

  const goToPrevStep = () => {
    setValidationError(null);
    setCurrentStep((prev) => Math.max(1, prev - 1) as AdmissionStep);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCurrentStep()) return;

    const effectiveName = formData.name || [formData.firstName, formData.lastName].filter(Boolean).join(' ');
    const effectiveParentName = formData.parentName || formData.fatherName || formData.motherName || formData.guardianName;
    const effectivePhone = formData.parentPhone || formData.fatherMobile || formData.motherMobile || formData.mobile;
    const currentClass = classes.find((c) => c.id === formData.classId);

    const student = api.admitStudent({
      ...formData,
      name: effectiveName,
      parentName: effectiveParentName,
      parentPhone: effectivePhone,
      className: currentClass ? currentClass.name : formData.className,
      loginEnabled: enableStudentPortal,
      accountStatus: 'ACTIVE',
    });

    if (enableStudentPortal && studentInitialPassword) {
      await api.resetStudentPassword(student.id, studentInitialPassword);
    }

    if (enableParentPortal && parentInitialPassword && effectivePhone) {
      await api.resetParentPassword(effectivePhone, parentInitialPassword);
    }

    if (student.photoFileKey) {
      fileUploadService.confirmFileAssociation(student.photoFileKey, {
        type: 'STUDENT',
        id: student.id,
      });
    }

    onStudentAdmitted(student);
    onClose();
  };

  const selectedClass = classes.find((c) => c.id === formData.classId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl my-4 overflow-hidden flex flex-col max-h-[94vh] animate-fadeIn">
        {/* Header with School Branding */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded tracking-wider uppercase">
                Central Onboarding
              </span>
              <h3 className="text-base font-bold tracking-tight">Student Admission & Enrollment Master</h3>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR • Single-School Unified System
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            title="Close form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auto-Generated Institutional Identifiers Banner */}
        <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-blue-950 text-white px-6 py-3 shrink-0 border-b border-slate-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1 bg-blue-500/20 text-blue-400 rounded">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-blue-300 uppercase tracking-wider block">
                  Auto-Generated Institutional Identifiers (Immutable)
                </span>
                <span className="text-[11px] text-slate-400">
                  Fixed 6401 series format. Generated deterministically by backend system logic.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 font-mono text-xs">
              <div className="bg-slate-800/90 px-3 py-1 rounded-md border border-slate-700">
                <span className="text-[10px] text-slate-400 font-sans block">Admission No.</span>
                <strong className="text-blue-400 text-sm font-bold">{previewData.admissionNumber}</strong>
              </div>
              <div className="bg-slate-800/90 px-3 py-1 rounded-md border border-slate-700">
                <span className="text-[10px] text-slate-400 font-sans block">Registration Code</span>
                <strong className="text-slate-200 text-xs font-bold">{previewData.registrationNumber}</strong>
              </div>
              <div className="bg-slate-800/90 px-3 py-1 rounded-md border border-slate-700">
                <span className="text-[10px] text-slate-400 font-sans block">Class Roll</span>
                <strong className="text-white text-xs font-bold">#{previewData.rollNumber}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Multi-Step Stepper Bar */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 overflow-x-auto scrollbar-none shrink-0">
          <div className="flex items-center justify-between min-w-[620px] gap-2">
            {STEP_LABELS.map((s, idx) => {
              const isDone = currentStep > s.step;
              const isActive = currentStep === s.step;
              return (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => {
                    if (s.step < currentStep || validateCurrentStep()) {
                      setCurrentStep(s.step);
                    }
                  }}
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : isDone
                      ? 'bg-slate-200/80 text-slate-800 hover:bg-slate-300'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                      isActive
                        ? 'bg-white text-blue-700'
                        : isDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-300 text-slate-600'
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : s.step}
                  </div>
                  <div className="leading-tight">
                    <span className="text-xs font-bold block">{s.title}</span>
                    <span className={`text-[10px] block ${isActive ? 'text-blue-100' : 'text-slate-500'}`}>
                      {s.subtitle}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Validation Error Notification */}
        {validationError && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2.5 text-xs text-red-800 shrink-0 animate-shake">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span className="font-semibold">{validationError}</span>
          </div>
        )}

        {/* Form Body - Step Sections */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
          {/* STEP 1: PERSONAL PARTICULARS & PHOTO */}
          {currentStep === 1 && (
            <div className="space-y-5 animate-fadeIn">
              <div className="border-b border-slate-200 pb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Step 1: Student Particulars & Cloud Photo
                  </h4>
                  <p className="text-slate-500 mt-0.5">Enter legal name and basic identification credentials</p>
                </div>
                <span className="text-slate-400">* Required fields</span>
              </div>

              {/* Photo Upload Card (Cloudflare R2) */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <FileUploadComponent
                  uploadType="student-photo"
                  label="Student Passport Photograph *"
                  hint="JPG, PNG, or WEBP up to 5MB. Directly uploads to Cloudflare R2 bucket."
                  currentValue={formData.photo}
                  currentFileKey={formData.photoFileKey}
                  onUploadComplete={(res) => {
                    setFormData((prev) => ({
                      ...prev,
                      photo: res.fileKey,
                      photoFileKey: res.fileKey,
                    }));
                  }}
                  onRemove={() => {
                    setFormData((prev) => ({
                      ...prev,
                      photo: '',
                      photoFileKey: '',
                    }));
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Siddharth"
                    value={formData.firstName}
                    onChange={(e) => handleNameChange('firstName', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Middle Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Kumar"
                    value={formData.middleName}
                    onChange={(e) => handleNameChange('middleName', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Verma"
                    value={formData.lastName}
                    onChange={(e) => handleNameChange('lastName', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="font-bold text-slate-700">Date of Birth *</label>
                    <span className="text-[11px] text-blue-700 font-bold">Age: {calculateAge(formData.dob)}</span>
                  </div>
                  <input
                    type="date"
                    required
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Gender *</label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Blood Group</label>
                  <select
                    value={formData.bloodGroup}
                    onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="A+">A+</option>
                    <option value="A-">A-</option>
                    <option value="B+">B+</option>
                    <option value="B-">B-</option>
                    <option value="O+">O+</option>
                    <option value="O-">O-</option>
                    <option value="AB+">AB+</option>
                    <option value="AB-">AB-</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Aadhaar (UIDAI National ID)</label>
                  <input
                    type="text"
                    maxLength={14}
                    placeholder="12-digit Aadhaar number"
                    value={formData.aadhaarNumber}
                    onChange={(e) => setFormData({ ...formData, aadhaarNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Social Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="GENERAL">General</option>
                    <option value="OBC">OBC</option>
                    <option value="SC">SC</option>
                    <option value="ST">ST</option>
                    <option value="EWS">EWS (Economically Weaker Section)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Religion</label>
                  <input
                    type="text"
                    placeholder="e.g. Hindu / Muslim / Sikh / Christian"
                    value={formData.religion}
                    onChange={(e) => setFormData({ ...formData, religion: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-bold text-slate-700 mb-1">Visible Identification Mark</label>
                  <input
                    type="text"
                    placeholder="e.g. Small mole on right collarbone"
                    value={formData.identificationMark}
                    onChange={(e) => setFormData({ ...formData, identificationMark: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: PARENTS & EXISTING FAMILY LINKING */}
          {currentStep === 2 && (
            <div className="space-y-5 animate-fadeIn">
              <div className="border-b border-slate-200 pb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Step 2: Parents, Guardian & Family Account Linking
                  </h4>
                  <p className="text-slate-500 mt-0.5">
                    Parent phone number automatically links sibling students under a unified family portal
                  </p>
                </div>
              </div>

              {/* Existing Parent Smart Lookup Notice */}
              {existingParentMatch && existingParentMatch.found && (
                <div className="p-4 bg-emerald-50 border-2 border-emerald-300 rounded-xl space-y-2 animate-fadeIn">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-emerald-900 font-bold">
                      <Link2 className="w-5 h-5 text-emerald-700" />
                      <span>Existing Family Record Found! ({existingParentMatch.parentName})</span>
                    </div>
                    <span className="text-[11px] bg-emerald-200 text-emerald-900 font-bold px-2 py-0.5 rounded">
                      {existingParentMatch.childrenCount} Existing Child(ren) Enrolled
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-800">
                    Parent phone <strong>{existingParentMatch.parentPhone}</strong> is already registered to:{' '}
                    {existingParentMatch.children.map((c) => `${c.name} (${c.className}-${c.section})`).join(', ')}.
                    This new student will be automatically linked to the same parent account.
                  </p>
                  <button
                    type="button"
                    onClick={applyExistingParentDetails}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Auto-Fill Address & Family Information
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Father's Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Rajesh Verma"
                    value={formData.fatherName}
                    onChange={(e) => {
                      setFormData({
                        ...formData,
                        fatherName: e.target.value,
                        parentName: e.target.value || formData.parentName,
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Father's Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    placeholder="10-digit mobile phone"
                    value={formData.fatherMobile}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({
                        ...formData,
                        fatherMobile: val,
                        parentPhone: val || formData.parentPhone,
                      });
                      handleParentLookup(val);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Father's Occupation</label>
                  <input
                    type="text"
                    placeholder="e.g. Advocate / Businessman"
                    value={formData.fatherOccupation}
                    onChange={(e) => setFormData({ ...formData, fatherOccupation: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mother's Full Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Sunita Verma"
                    value={formData.motherName}
                    onChange={(e) => setFormData({ ...formData, motherName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mother's Mobile Number</label>
                  <input
                    type="tel"
                    placeholder="10-digit mobile phone"
                    value={formData.motherMobile}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({ ...formData, motherMobile: val });
                      if (!formData.fatherMobile) handleParentLookup(val);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Parent Email</label>
                  <input
                    type="email"
                    placeholder="parent@example.com"
                    value={formData.parentEmail}
                    onChange={(e) => setFormData({ ...formData, parentEmail: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Residential Street Address *</label>
                  <input
                    type="text"
                    required
                    placeholder="Plot / Ward / Mohalla / Village / Road"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">City / District</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">State</label>
                  <input
                    type="text"
                    value={formData.state}
                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">PIN Code</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={formData.pincode}
                    onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Emergency Contact Number</label>
                  <input
                    type="tel"
                    placeholder="Emergency phone"
                    value={formData.emergencyContact || formData.fatherMobile}
                    onChange={(e) => setFormData({ ...formData, emergencyContact: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: ACADEMIC ALLOCATION & HISTORY */}
          {currentStep === 3 && (
            <div className="space-y-5 animate-fadeIn">
              <div className="border-b border-slate-200 pb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Step 3: Academic Allocation & Prior Education
                  </h4>
                  <p className="text-slate-500 mt-0.5">Assign class, section, session, and previous school record</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Enrolled Class *</label>
                  <select
                    value={formData.classId}
                    onChange={(e) => {
                      const sel = classes.find((c) => c.id === e.target.value);
                      setFormData({
                        ...formData,
                        classId: e.target.value,
                        className: sel ? sel.name : 'Class 10',
                        section: sel?.sections[0] || 'A',
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-bold"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Section *</label>
                  <select
                    value={formData.section}
                    onChange={(e) => setFormData({ ...formData, section: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-bold"
                  >
                    {(selectedClass?.sections || ['A', 'B', 'C']).map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Academic Session</label>
                  <select
                    value={formData.academicSession}
                    onChange={(e) => setFormData({ ...formData, academicSession: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    <option value="2026-2027">2026-2027 (Current)</option>
                    <option value="2025-2026">2025-2026</option>
                    <option value="2027-2028">2027-2028</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Admission Date</label>
                  <input
                    type="date"
                    value={formData.admissionDate}
                    onChange={(e) => setFormData({ ...formData, admissionDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Previous School Name</label>
                  <input
                    type="text"
                    placeholder="e.g. St. Xavier's High School / Direct Entry"
                    value={formData.previousSchool}
                    onChange={(e) => setFormData({ ...formData, previousSchool: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Previous Class Passed</label>
                  <input
                    type="text"
                    placeholder="e.g. Class 9"
                    value={formData.previousClass}
                    onChange={(e) => setFormData({ ...formData, previousClass: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Marks / Percentage / Division</label>
                  <input
                    type="text"
                    placeholder="e.g. 89.2% First Div"
                    value={formData.previousMarks}
                    onChange={(e) => setFormData({ ...formData, previousMarks: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: LOGISTICS (TRANSPORT & HOSTEL) */}
          {currentStep === 4 && (
            <div className="space-y-5 animate-fadeIn">
              <div className="border-b border-slate-200 pb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Step 4: School Transport & Hostel Residency
                  </h4>
                  <p className="text-slate-500 mt-0.5">Opt-in institutional transport and boarding facilities</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* School Transport Card */}
                <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <Bus className="w-5 h-5 text-amber-600" />
                      <span className="font-bold text-slate-900 text-sm">School Bus Facility</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.transportRequired}
                        onChange={(e) => setFormData({ ...formData, transportRequired: e.target.checked })}
                        className="w-4 h-4 text-blue-600 rounded border-slate-300 cursor-pointer"
                      />
                      <span className="ml-2 text-xs font-bold text-slate-700">Opt In</span>
                    </label>
                  </div>

                  {formData.transportRequired ? (
                    <div className="space-y-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Select Route</label>
                        <select
                          value={formData.transportRouteId}
                          onChange={(e) => setFormData({ ...formData, transportRouteId: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-semibold"
                        >
                          <option value="TR-1">Route 1: Sheohar Town — Shahpur Road</option>
                          <option value="TR-2">Route 2: Piprahi — BRC Sheohar</option>
                          <option value="TR-3">Route 3: Tariyani — Zero Mile</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Designated Bus Stop</label>
                        <input
                          type="text"
                          value={formData.transportStopName}
                          onChange={(e) => setFormData({ ...formData, transportStopName: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                          placeholder="e.g. Shahpur Road Crossing"
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-500 italic py-3 text-xs">
                      Student is designated as a Day Scholar travelling via parent conveyance.
                    </p>
                  )}
                </div>

                {/* Hostel Boarding Card */}
                <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-5 h-5 text-indigo-600" />
                      <span className="font-bold text-slate-900 text-sm">Campus Hostel Boarding</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.hostelRequired}
                        onChange={(e) => setFormData({ ...formData, hostelRequired: e.target.checked })}
                        className="w-4 h-4 text-blue-600 rounded border-slate-300 cursor-pointer"
                      />
                      <span className="ml-2 text-xs font-bold text-slate-700">Opt In</span>
                    </label>
                  </div>

                  {formData.hostelRequired ? (
                    <div className="space-y-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Hostel Wing</label>
                        <select
                          value={formData.hostelName}
                          onChange={(e) => setFormData({ ...formData, hostelName: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-semibold"
                        >
                          <option value="Vivekananda Boys Hostel">Vivekananda Boys Hostel (Senior Wing)</option>
                          <option value="Kasturba Girls Hostel">Kasturba Girls Hostel</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Room No.</label>
                          <input
                            type="text"
                            value={formData.hostelRoomId}
                            onChange={(e) => setFormData({ ...formData, hostelRoomId: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Bed No.</label>
                          <input
                            type="text"
                            value={formData.hostelBedNumber}
                            onChange={(e) => setFormData({ ...formData, hostelBedNumber: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-500 italic py-3 text-xs">
                      Student resides with family in Sheohar area.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: DOCUMENTS (CLOUDFLARE R2 VAULT) */}
          {currentStep === 5 && (
            <div className="space-y-5 animate-fadeIn">
              <div className="border-b border-slate-200 pb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Step 5: Cloudflare R2 Document Vault
                  </h4>
                  <p className="text-slate-500 mt-0.5">
                    Attach Birth Certificate, Transfer Certificate (TC), Marksheets, or Aadhaar scans
                  </p>
                </div>
              </div>

              <FileUploadComponent
                bucketName="student-documents"
                label="Attach Verification Document (PDF, JPG, PNG)"
                hint="Direct Cloudflare R2 bucket upload up to 25MB."
                onUploadComplete={(res) => {
                  const newDoc: AttachedDocument = {
                    id: `doc-${Date.now()}`,
                    title: res.originalFileName || 'Admission Document',
                    fileKey: res.fileKey,
                    originalFileName: res.originalFileName,
                    contentType: res.contentType,
                    fileSize: res.fileSize,
                    uploadedAt: res.uploadedAt,
                    verificationStatus: 'PENDING',
                  };
                  setFormData((prev) => ({
                    ...prev,
                    documents: [...prev.documents, newDoc],
                  }));
                }}
              />

              <div className="space-y-2 pt-2">
                <span className="text-xs font-bold text-slate-800 block">
                  Attached Documents ({formData.documents.length}):
                </span>
                {formData.documents.length > 0 ? (
                  formData.documents.map((doc, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <FileText className="w-4 h-4 text-blue-600" />
                        <div>
                          <strong className="text-slate-900 block">{doc.originalFileName}</strong>
                          <span className="text-[10px] text-slate-500">{(doc.fileSize / 1024).toFixed(1)} KB • Pending Admin Verification</span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        Pending Verification
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 text-center text-slate-400">
                    No documents attached yet. Documents can also be added anytime later via the Student 360° Profile.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 6: PORTAL ACCESS & FINAL REVIEW */}
          {currentStep === 6 && (
            <div className="space-y-5 animate-fadeIn">
              <div className="border-b border-slate-200 pb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Step 6: Portal Access Credentials & Final Review
                  </h4>
                  <p className="text-slate-500 mt-0.5">
                    Integrated Single-School authentication. No detached external user directory.
                  </p>
                </div>
              </div>

              {/* Portal Configuration Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Student Credentials */}
                <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enableStudentPortal}
                        onChange={(e) => setEnableStudentPortal(e.target.checked)}
                        className="w-4 h-4 text-blue-600 rounded border-slate-300"
                      />
                      <span className="font-bold text-xs text-blue-950">Enable Student Portal Access</span>
                    </label>
                    <span className="text-[10px] font-mono bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-bold">
                      ID: {previewData.admissionNumber}
                    </span>
                  </div>
                  {enableStudentPortal && (
                    <div>
                      <label className="block text-slate-600 text-[11px] font-semibold mb-1">
                        Initial Student Password
                      </label>
                      <input
                        type="text"
                        value={studentInitialPassword}
                        onChange={(e) => setStudentInitialPassword(e.target.value)}
                        className="w-full px-3 py-1.5 border border-blue-200 rounded-lg text-xs font-mono bg-white"
                      />
                    </div>
                  )}
                </div>

                {/* Parent Credentials */}
                <div className="p-4 bg-purple-50/50 rounded-xl border border-purple-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enableParentPortal}
                        onChange={(e) => setEnableParentPortal(e.target.checked)}
                        className="w-4 h-4 text-purple-600 rounded border-slate-300"
                      />
                      <span className="font-bold text-xs text-purple-950">Enable Parent Portal Access</span>
                    </label>
                    <span className="text-[10px] font-mono bg-purple-100 text-purple-800 px-2 py-0.5 rounded font-bold">
                      ID: {formData.parentPhone || formData.fatherMobile || 'Phone'}
                    </span>
                  </div>
                  {enableParentPortal && (
                    <div>
                      <label className="block text-slate-600 text-[11px] font-semibold mb-1">
                        Initial Parent Password
                      </label>
                      <input
                        type="text"
                        value={parentInitialPassword}
                        onChange={(e) => setParentInitialPassword(e.target.value)}
                        className="w-full px-3 py-1.5 border border-purple-200 rounded-lg text-xs font-mono bg-white"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Comprehensive Review Summary Box */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <h5 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                  Admission Dossier Summary
                </h5>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Student Name</span>
                    <strong className="text-slate-900">{formData.name || `${formData.firstName} ${formData.lastName}`}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Class & Section</span>
                    <strong className="text-slate-900">{formData.className}-{formData.section}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Admission Number</span>
                    <strong className="text-blue-700 font-mono font-bold">{previewData.admissionNumber}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Academic Session</span>
                    <strong className="text-slate-900">{formData.academicSession}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Father / Parent</span>
                    <strong className="text-slate-900">{formData.parentName || formData.fatherName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Contact Mobile</span>
                    <strong className="text-slate-900 font-mono">{formData.parentPhone || formData.fatherMobile}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Transport Facility</span>
                    <strong className="text-slate-900">{formData.transportRequired ? 'Bus Route Allocated' : 'Day Scholar'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Hostel Facility</span>
                    <strong className="text-slate-900">{formData.hostelRequired ? 'Hostel Resident' : 'Day Scholar'}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Stepper Footer Controls */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-200 shrink-0">
            {currentStep > 1 ? (
              <button
                type="button"
                onClick={goToPrevStep}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous Step</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            )}

            {currentStep < 6 ? (
              <button
                type="button"
                onClick={goToNextStep}
                className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <span>Continue to {STEP_LABELS[currentStep]?.title || 'Next Step'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                className="px-6 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold shadow-xs flex items-center gap-2 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Complete Admission & Generate Record</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
