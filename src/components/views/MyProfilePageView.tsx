import React, { useState } from 'react';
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

  const handlePhotoUpload = (res: { fileKey: string }) => {
    const updatedUser: User = {
      ...user,
      avatar: res.fileKey,
    };
    if (onUpdateUser) {
      onUpdateUser(updatedUser);
    }
    setIsChangingPhoto(false);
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
            className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors shadow-2xs"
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
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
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
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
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
            {user.avatar ? (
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
              className="absolute -bottom-1 -right-1 p-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md transition-transform hover:scale-105"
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
            </p>
            <p className="text-xs text-slate-300 mt-1">
              {settings.schoolName} • Session {settings.currentAcademicSession}
            </p>
          </div>
        </div>

        <div className="px-4 py-3 rounded-xl bg-white/10 border border-white/15 backdrop-blur-xs text-left md:text-right shrink-0">
          <span className="text-[11px] text-blue-200 block font-medium">Institution Code</span>
          <span className="text-sm font-mono font-bold text-white">PATEL-MEMORIAL-PDS</span>
          <span className="text-[10px] text-slate-300 block mt-0.5">Sheohar, Bihar</span>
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
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>
          <FileUploadComponent
            uploadType="teacher-photo"
            currentValue={user.avatar}
            onUploadComplete={handlePhotoUpload}
            acceptedTypes="image/jpeg,image/png,image/webp"
            limitMB={5}
          />
        </div>
      )}

      {/* Tab 1: Profile Information */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Column: Personal Details */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Account Credentials & Contact</h3>
                <p className="text-xs text-slate-500">Official identification registered in the institutional ERP</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-medium text-slate-500 block">Full Name</span>
                  <span className="text-xs font-bold text-slate-900">{user.name}</span>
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
                  <span className="text-xs font-semibold text-slate-800">{user.email || 'Not configured'}</span>
                </div>

                <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-medium text-slate-500 block flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    Mobile Number
                  </span>
                  <span className="text-xs font-semibold text-slate-800">{user.phone || 'Not configured'}</span>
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

            {/* Institutional Information */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Institutional Affiliation</h3>
                <p className="text-xs text-slate-500">Campus and administrative details</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">Institution</span>
                  <span className="font-bold text-slate-900">{settings.schoolName}</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">Affiliated Board</span>
                  <span className="font-bold text-slate-900">{settings.affiliatedBoard} Board</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">Campus Location</span>
                  <span className="font-bold text-slate-900">{settings.city || 'Sheohar'}, {settings.state || 'Bihar'}</span>
                </div>
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block">Current Academic Session</span>
                  <span className="font-bold text-blue-700">{settings.currentAcademicSession}</span>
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
                className="w-full py-2 px-3 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-bold text-xs hover:bg-blue-100 transition-colors text-center"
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
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors shadow-xs disabled:opacity-60 flex items-center justify-center gap-2"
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
