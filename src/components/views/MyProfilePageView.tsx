import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Key,
  Lock,
  Mail,
  Phone,
  Shield,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
  Camera,
  AlertCircle,
  Edit2,
  Save,
  X,
  MapPin,
  GraduationCap,
  HeartPulse,
  PhoneCall,
  Loader2,
} from 'lucide-react';
import { SchoolSettings, User } from '../../types';
import { authService } from '../../services/authService';
import { fileUploadService } from '../../services/fileUploadService';
import { FileUploadComponent } from '../common/FileUploadComponent';

interface MyProfilePageViewProps {
  user: User;
  settings: SchoolSettings;
  onUpdateUser?: (user: User) => void;
  onBackToDashboard: () => void;
}

export const MyProfilePageView: React.FC<MyProfilePageViewProps> = ({
  user,
  settings,
  onUpdateUser,
  onBackToDashboard,
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'security'>('profile');
  const [isChangingPhoto, setIsChangingPhoto] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [profileData, setProfileData] = useState<any>(null);

  // Form Fields for permitted personal info
  const [formData, setFormData] = useState({
    name: user.name || '',
    email: user.email || '',
    phone: user.phone || '',
    mobile: user.phone || '',
    address: (user as any).address || '',
    emergencyContact: '',
    bloodGroup: '',
    qualification: '',
  });

  const isStaffRole = [
    'TEACHER',
    'PRINCIPAL',
    'ACCOUNTANT',
    'HOSTEL_WARDEN',
    'TRANSPORT_MANAGER',
    'HR_STAFF',
    'ACADEMIC_COORDINATOR',
    'VICE_PRINCIPAL',
  ].includes(user.role) || !!user.employeeId;

  const isAdminRole = user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN';

  useEffect(() => {
    let isMounted = true;
    const loadProfile = async () => {
      try {
        const res = await authService.getProfile();
        if (isMounted && res.success && res.profile) {
          setProfileData(res.profile);
          setFormData({
            name: res.user?.name || res.profile.name || user.name || '',
            email: res.user?.email || res.profile.email || user.email || '',
            phone: res.user?.phone || res.profile.phone || res.profile.mobile || user.phone || '',
            mobile: res.profile.mobile || res.user?.phone || res.profile.phone || user.phone || '',
            address: res.profile.address || (res.user as any)?.address || (user as any).address || '',
            emergencyContact: res.profile.emergencyContact || '',
            bloodGroup: res.profile.bloodGroup || '',
            qualification: res.profile.qualification || '',
          });
        }
      } catch (e) {
        console.warn('Could not fetch server profile, using current user session', e);
      }
    };
    loadProfile();
    return () => {
      isMounted = false;
    };
  }, [user]);

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordStatus({ type: 'error', message: 'All password fields are required.' });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordStatus({ type: 'error', message: 'New password must be at least 6 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'error', message: 'New password and confirmation do not match.' });
      return;
    }

    setIsUpdatingPassword(true);
    setPasswordStatus(null);

    try {
      const res = await authService.changePassword(currentPassword, newPassword);
      if (res.success) {
        setPasswordStatus({ type: 'success', message: 'Password has been updated successfully.' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setPasswordStatus({ type: 'error', message: res.error || 'Failed to update password.' });
      }
    } catch {
      setPasswordStatus({ type: 'error', message: 'Network or system error. Please try again.' });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handlePhotoUpload = async (res: { fileKey: string }) => {
    const updatedUser: User = {
      ...user,
      avatar: res.fileKey,
    };
    if (onUpdateUser) {
      onUpdateUser(updatedUser);
    }
    try {
      await authService.updateProfile({ photo: res.fileKey, avatar: res.fileKey });
    } catch (e) {
      console.warn('Could not update avatar in profile backend:', e);
    }
    setIsChangingPhoto(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setProfileStatus(null);
    try {
      const payload: any = {};
      if (isAdminRole) {
        payload.name = formData.name.trim();
        payload.email = formData.email.trim();
        payload.phone = formData.phone.trim();
        payload.address = formData.address.trim();
      } else if (isStaffRole) {
        payload.email = formData.email.trim();
        payload.phone = formData.phone.trim();
        payload.mobile = formData.phone.trim();
        payload.address = formData.address.trim();
        payload.emergencyContact = formData.emergencyContact.trim();
        payload.bloodGroup = formData.bloodGroup;
        payload.qualification = formData.qualification.trim();
      } else if (user.role === 'STUDENT') {
        payload.email = formData.email.trim();
        payload.phone = formData.phone.trim();
        payload.mobile = formData.mobile || formData.phone;
        payload.address = formData.address.trim();
        payload.emergencyContact = formData.emergencyContact.trim();
        payload.bloodGroup = formData.bloodGroup;
      } else {
        payload.email = formData.email.trim();
        payload.phone = formData.phone.trim();
        payload.address = formData.address.trim();
      }

      const res = await authService.updateProfile(payload);
      if (res.success) {
        setProfileStatus({ type: 'success', message: res.message || 'Profile updated successfully!' });
        if (res.user && onUpdateUser) {
          onUpdateUser(res.user);
        }
        if (res.profile) {
          setProfileData(res.profile);
        }
        setIsEditingProfile(false);
      } else {
        setProfileStatus({ type: 'error', message: res.error || 'Failed to update profile.' });
      }
    } catch (err: any) {
      setProfileStatus({ type: 'error', message: err.message || 'Error updating profile' });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const roleBadgeStyle =
    user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN'
      ? 'bg-rose-100 text-rose-800 border-rose-200'
      : user.role === 'PRINCIPAL'
      ? 'bg-purple-100 text-purple-800 border-purple-200'
      : user.role === 'TEACHER'
      ? 'bg-blue-100 text-blue-800 border-blue-200'
      : user.role === 'ACCOUNTANT'
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : 'bg-emerald-100 text-emerald-800 border-emerald-200';

  const roleNameFormatted = user.role.replace(/_/g, ' ');

  return (
    <div className="space-y-6 pb-12 w-full min-w-0">
      {/* Header & Back Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors shadow-2xs cursor-pointer"
            title="Return to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">Account Portal</span>
              <span className="text-slate-300">•</span>
              <span className="text-xs text-slate-500 font-medium">Personal Profile</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">My Profile</h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'profile'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Profile Information
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'security'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Security & Password
          </button>
        </div>
      </div>

      {/* Hero Profile Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 rounded-2xl p-6 sm:p-8 text-white shadow-md border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div className="relative group shrink-0">
            {user.avatar && fileUploadService.getFileUrl(user.avatar) ? (
              <img
                src={fileUploadService.getFileUrl(user.avatar)}
                alt={user.name}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-white/20 shadow-lg ring-2 ring-blue-500/40"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-blue-600 text-white flex items-center justify-center text-3xl font-black shadow-lg border-2 border-white/20">
                {user.name.charAt(0)}
              </div>
            )}
            <button
              type="button"
              onClick={() => setIsChangingPhoto(!isChangingPhoto)}
              className="absolute -bottom-1 -right-1 p-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md transition-transform hover:scale-105 cursor-pointer"
              title="Change Profile Photo"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-xl sm:text-2xl font-black text-white">{user.name}</h2>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${roleBadgeStyle}`}>
                {roleNameFormatted}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {user.status || 'ACTIVE'}
              </span>
            </div>
            <p className="text-xs text-blue-200 mt-1">
              Username: <span className="font-mono font-bold text-amber-300">{user.username}</span>
              {user.employeeId && (
                <>
                  {' '}• Employee ID: <span className="font-mono font-bold text-amber-300">{user.employeeId}</span>
                </>
              )}
              {profileData?.admissionNumber && (
                <>
                  {' '}• Admission No: <span className="font-mono font-bold text-amber-300">{profileData.admissionNumber}</span>
                </>
              )}
            </p>
            <p className="text-xs text-slate-300 mt-1">
              {settings.schoolName} • Session {settings.currentAcademicSession}
            </p>
          </div>
        </div>

        <div className="px-4 py-3 rounded-xl bg-white/10 border border-white/15 backdrop-blur-xs text-left md:text-right shrink-0">
          <span className="text-[11px] text-blue-200 block font-medium">Affiliation / School Code</span>
          <span className="text-sm font-mono font-bold text-white">
            {settings.affiliationCode || settings.affiliationNumber || '10030206405'}
          </span>
          <span className="text-[10px] text-slate-300 block mt-0.5">
            {settings.affiliatedBoard || 'CBSE'} Board • {settings.city || 'Sheohar'}, {settings.state || 'Bihar'}
          </span>
        </div>
      </div>

      {/* Photo Upload Section if toggled */}
      {isChangingPhoto && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Upload New Profile Photo</h3>
              <p className="text-xs text-slate-500">Attach a passport-size photograph (JPEG or PNG, max 5MB)</p>
            </div>
            <button
              type="button"
              onClick={() => setIsChangingPhoto(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <FileUploadComponent
            uploadType={user.role === 'STUDENT' ? 'student-photo' : 'teacher-photo'}
            currentValue={user.avatar}
            onUploadComplete={handlePhotoUpload}
            acceptedTypes="image/jpeg,image/png,image/webp"
            limitMB={5}
          />
        </div>
      )}

      {/* Status Alert */}
      {profileStatus && (
        <div
          className={`p-4 rounded-xl text-xs flex items-start gap-3 border ${
            profileStatus.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}
        >
          {profileStatus.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 font-semibold">{profileStatus.message}</div>
          <button
            type="button"
            onClick={() => setProfileStatus(null)}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tab 1: Profile Information */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Column: Personal Details */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Personal & Contact Details</h3>
                  <p className="text-xs text-slate-500">
                    {isEditingProfile
                      ? 'Update permitted personal fields below. Protected records remain authoritative.'
                      : 'Official personal identification and contact information'}
                  </p>
                </div>
                <div>
                  {!isEditingProfile ? (
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(true)}
                      className="px-3.5 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold flex items-center gap-1.5 transition-colors border border-blue-200 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Edit Details
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(false)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              {!isEditingProfile ? (
                /* View Mode */
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Full Name</span>
                      <span className="text-xs font-bold text-slate-900">{profileData?.name || formData.name || user.name}</span>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">System Username</span>
                      <span className="text-xs font-mono font-bold text-blue-900">{user.username}</span>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-blue-600" />
                        Official Email
                      </span>
                      <span className="text-xs font-semibold text-slate-800">{profileData?.email || formData.email || user.email || 'Not configured'}</span>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-emerald-600" />
                        Mobile / Contact Phone
                      </span>
                      <span className="text-xs font-semibold text-slate-800">{profileData?.phone || profileData?.mobile || formData.phone || formData.mobile || user.phone || 'Not configured'}</span>
                    </div>

                    {/* Staff Directory Details */}
                    {isStaffRole && (
                      <>
                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                            Official Employee ID
                          </span>
                          <span className="text-xs font-mono font-bold text-slate-900">{profileData?.employeeId || user.employeeId || 'Assigned'}</span>
                        </div>

                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <UserIcon className="w-3.5 h-3.5 text-indigo-600" />
                            Designation
                          </span>
                          <span className="text-xs font-bold text-slate-900">{profileData?.designation || (user.role === 'PRINCIPAL' ? 'Principal' : user.role === 'ACCOUNTANT' ? 'Accounts Officer' : 'Faculty Member')}</span>
                        </div>

                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <GraduationCap className="w-3.5 h-3.5 text-purple-600" />
                            Department & Subject
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            {profileData?.department || 'ACADEMICS'} {profileData?.assignedSubjects?.length ? `• ${profileData.assignedSubjects.join(', ')}` : ''}
                          </span>
                        </div>

                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <GraduationCap className="w-3.5 h-3.5 text-indigo-500" />
                            Highest Qualification
                          </span>
                          <span className="text-xs font-bold text-slate-800">{formData.qualification || profileData?.qualification || 'Recorded'}</span>
                        </div>

                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-amber-600" />
                            Joining Date
                          </span>
                          <span className="text-xs font-semibold text-slate-800">{profileData?.joiningDate || 'Recorded'}</span>
                        </div>

                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                            Blood Group
                          </span>
                          <span className="text-xs font-bold text-slate-800">{formData.bloodGroup || profileData?.bloodGroup || 'Not provided'}</span>
                        </div>

                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <PhoneCall className="w-3.5 h-3.5 text-amber-500" />
                            Emergency Contact
                          </span>
                          <span className="text-xs font-semibold text-slate-800">{formData.emergencyContact || profileData?.emergencyContact || 'Not provided'}</span>
                        </div>

                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Employment Status
                          </span>
                          <span className="text-xs font-bold text-emerald-700">{profileData?.accountStatus || profileData?.status || user.status || 'ACTIVE'}</span>
                        </div>
                      </>
                    )}

                    {/* Student Directory Details */}
                    {user.role === 'STUDENT' && (
                      <>
                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                            Blood Group
                          </span>
                          <span className="text-xs font-bold text-slate-800">{formData.bloodGroup || profileData?.bloodGroup || 'Not provided'}</span>
                        </div>

                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                            <PhoneCall className="w-3.5 h-3.5 text-amber-500" />
                            Emergency Contact
                          </span>
                          <span className="text-xs font-semibold text-slate-800">{formData.emergencyContact || profileData?.emergencyContact || 'Not provided'}</span>
                        </div>
                      </>
                    )}

                    {/* Address for all users */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 sm:col-span-2">
                      <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-blue-500" />
                        {isAdminRole ? 'Official / Residential Address' : 'Residential Address'}
                      </span>
                      <span className="text-xs font-semibold text-slate-800">
                        {formData.address || profileData?.address || (user as any).address || 'Not provided'}
                      </span>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                        System Role
                      </span>
                      <span className="text-xs font-bold text-slate-900">{roleNameFormatted}</span>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-amber-600" />
                        Account Status
                      </span>
                      <span className="text-xs font-bold text-emerald-700 flex items-center gap-1 mt-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Active & Verified
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* Edit Mode */
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      {isAdminRole
                        ? 'You can update your personal contact, display name, and address. System credentials, administrative roles, and institutional configurations are protected.'
                        : 'You can update your personal contact, background, and address details. Academic identifiers (employee IDs, salary, class assignments) remain authoritative and managed by school administration.'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Admin can edit display name */}
                    {isAdminRole && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Full Name *
                        </label>
                        <input
                          type="text"
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-hidden"
                          required
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Official Email Address
                      </label>
                      <input
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="e.g. user@residentialpdspublicschool.edu.in"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-hidden"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Contact / Mobile Phone
                      </label>
                      <input
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value, mobile: e.target.value })}
                        placeholder="10-digit mobile number"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-hidden"
                      />
                    </div>

                    {(isStaffRole || user.role === 'STUDENT') && (
                      <>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Blood Group
                          </label>
                          <select
                            value={formData.bloodGroup}
                            onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-hidden"
                          >
                            <option value="">Select Blood Group</option>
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
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Emergency Contact Number
                          </label>
                          <input
                            type="tel"
                            value={formData.emergencyContact}
                            onChange={(e) => setFormData({ ...formData, emergencyContact: e.target.value })}
                            placeholder="Emergency contact mobile"
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-hidden"
                          />
                        </div>
                      </>
                    )}

                    {isStaffRole && (
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Educational Qualification
                        </label>
                        <input
                          type="text"
                          value={formData.qualification}
                          onChange={(e) => setFormData({ ...formData, qualification: e.target.value })}
                          placeholder="e.g. M.Sc. Mathematics, B.Ed."
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-hidden"
                        />
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {isAdminRole ? 'Official / Residential Address' : 'Residential Address'}
                      </label>
                      <textarea
                        rows={2}
                        value={formData.address}
                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                        placeholder="Complete residential or office address"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-hidden"
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(false)}
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingProfile}
                      className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-60 cursor-pointer"
                    >
                      {isSavingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      Save Personal Details
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Protected Records & Institutional Information */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Protected Academic & Institutional Records</h3>
                  <p className="text-xs text-slate-500">Authoritative school identifiers maintained by administration</p>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center gap-1 border border-slate-200">
                  <Lock className="w-3 h-3 text-slate-500" /> Read-Only
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {user.role === 'STUDENT' && (
                  <>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Admission Number</span>
                      <span className="font-mono font-bold text-slate-900">{profileData?.admissionNumber || 'Assigned'}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Class & Section</span>
                      <span className="font-bold text-slate-900">{profileData?.className || 'Assigned'} ({profileData?.section || 'A'})</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Class Roll Number</span>
                      <span className="font-mono font-bold text-slate-900">{profileData?.rollNumber || 'Assigned'}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Academic Session</span>
                      <span className="font-bold text-blue-700">{profileData?.academicSession || settings.currentAcademicSession}</span>
                    </div>
                  </>
                )}

                {isStaffRole && (
                  <>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Employee ID</span>
                      <span className="font-mono font-bold text-slate-900">{profileData?.employeeId || user.employeeId || 'Assigned'}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Designation</span>
                      <span className="font-bold text-slate-900">{profileData?.designation || (user.role === 'PRINCIPAL' ? 'Principal' : user.role === 'ACCOUNTANT' ? 'Accounts Officer' : 'Staff Member')}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Department</span>
                      <span className="font-bold text-slate-900">{profileData?.department || 'Academic'}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Joining Date</span>
                      <span className="font-bold text-slate-900">{profileData?.joiningDate || 'Recorded'}</span>
                    </div>
                  </>
                )}

                {isAdminRole && (
                  <>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Administrative Role</span>
                      <span className="font-bold text-slate-900">{roleNameFormatted}</span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-medium text-slate-500 block">Administrator Username</span>
                      <span className="font-mono font-bold text-blue-900">{user.username}</span>
                    </div>
                  </>
                )}

                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">School</span>
                  <span className="font-bold text-slate-900">{settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR'}</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">Affiliated Board</span>
                  <span className="font-bold text-slate-900">{settings.affiliatedBoard || 'CBSE'} Board</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">Affiliation Code</span>
                  <span className="font-mono font-bold text-slate-900">{settings.affiliationCode || settings.affiliationNumber || '10030206405'}</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">Campus Address</span>
                  <span className="font-bold text-slate-900">{settings.schoolAddress || 'BRC Near Shahpur Road, Sheohar, Bihar - 843329'}</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">School Email</span>
                  <span className="font-bold text-slate-900">{settings.email || 'residentialpdspublicschool@gmail.com'}</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">School Phone / Contact</span>
                  <span className="font-bold text-slate-900">{(settings.headerContacts && settings.headerContacts.join(', ')) || settings.contactNumber || '9507595491, 8271676713'}</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">Current Academic Session</span>
                  <span className="font-bold text-blue-700">{settings.currentAcademicSession || '2026-2027'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Role Permissions & Quick Security Overview */}
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Assigned System Permissions</h3>
                <p className="text-xs text-slate-500">Module authorizations granted to your role</p>
              </div>

              <div className="space-y-2">
                {[
                  'Dashboard Overview & Analytics',
                  'Faculty & Staff Directory View',
                  'Timetable & Academic Calendar',
                  'Official Circulars & Notices',
                  'Personal Profile & Password Management',
                  ...(user.role === 'SUPER_ADMIN' || user.role === 'PRINCIPAL'
                    ? [
                        'Student Admissions & Profiles',
                        'Faculty Management & Add Staff',
                        'Fee Records & Collections',
                        'Exams & Marks Grading',
                        'School Settings & Configuration',
                      ]
                    : []),
                ].map((perm, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{perm}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Security Recommendation</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                For administrative safety, do not share your login credentials. Regularly update your password and sign out whenever you leave your computer unattended.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className="w-full py-2 px-3 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-bold text-xs hover:bg-blue-100 transition-colors text-center cursor-pointer"
              >
                Change Account Password
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Security & Password */}
      {activeTab === 'security' && (
        <div className="max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-base font-bold text-slate-900">Change Account Password</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ensure your new password contains at least 6 characters for optimal account protection.
            </p>
          </div>

          {passwordStatus && (
            <div
              className={`p-4 rounded-xl text-xs flex items-start gap-3 border ${
                passwordStatus.type === 'success'
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  : 'bg-rose-50 text-rose-900 border-rose-200'
              }`}
            >
              {passwordStatus.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 font-semibold">{passwordStatus.message}</div>
            </div>
          )}

          <form onSubmit={handlePasswordChange} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Current Password *
              </label>
              <div className="relative">
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:outline-hidden"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                New Password *
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password (min. 6 characters)"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:outline-hidden"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Confirm New Password *
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-type new password"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:outline-hidden"
                required
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isUpdatingPassword}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors shadow-xs disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isUpdatingPassword ? 'Updating Password...' : 'Save New Password'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

