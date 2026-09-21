import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  Phone,
  School,
  ShieldCheck,
  User as UserIcon,
  Users,
  Server,
  X,
} from 'lucide-react';
import { SchoolSettings, User } from '../../types';
import { authService } from '../../services/authService';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { BackendStatusModal } from '../common/BackendStatusModal';
import { api } from '../../services/api';

interface LoginViewProps {
  settings: SchoolSettings;
  onLoginSuccess: (user: User) => void;
  onBackToWebsite?: () => void;
  initialForgotMode?: boolean;
  onOpenResetToken?: (token: string) => void;
}

type LoginTab = 'student' | 'parent' | 'teacher' | 'admin';

export const LoginView: React.FC<LoginViewProps> = ({
  settings,
  onLoginSuccess,
  onBackToWebsite,
  initialForgotMode = false,
  onOpenResetToken,
}) => {
  const [activeTab, setActiveTab] = useState<LoginTab>('student');

  // Form states
  // 1. Student
  const [studentId, setStudentId] = useState('');
  const [studentDob, setStudentDob] = useState('');

  // 2. Parent
  const [parentMobile, setParentMobile] = useState('');
  const [parentChildDob, setParentChildDob] = useState('');

  // 3. Teacher / Staff
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);

  // 4. Admin
  const [adminIdentifier, setAdminIdentifier] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  // Common form states
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showBackendModal, setShowBackendModal] = useState(false);

  // Forgot password workflow state (Email reset link - NO OTP)
  const [isForgotMode, setIsForgotMode] = useState(initialForgotMode);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<{
    message: string;
    targetEmail?: string;
    resetUrl?: string;
    resetToken?: string;
    emailSent?: boolean;
    warning?: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Toast notification state
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
    subtext?: string;
  } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success', subtext?: string) => {
    setToast({ type, message, subtext });
    setTimeout(() => {
      setToast((current) => (current?.message === message ? null : current));
    }, 6000);
  };

  useEffect(() => {
    // Dynamically fetch latest school settings and Cloudflare R2 logo upon opening login
    api.syncWithServer().catch(() => {});
  }, []);

  const handleTabChange = (tab: LoginTab) => {
    setActiveTab(tab);
    setErrorMessage(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    let identifierParam = '';
    let passwordParam = '';
    let dobParam = '';
    const roleParam = activeTab;

    if (activeTab === 'student') {
      const cleanStudentId = studentId.trim();
      const cleanDob = studentDob.trim();

      if (!cleanStudentId) {
        setErrorMessage('Please enter your Admission Number or Registration Number.');
        return;
      }
      if (!cleanDob) {
        setErrorMessage('Please enter your Date of Birth in DD-MM-YYYY format (e.g. 20-04-2015).');
        return;
      }

      // Accept DOB (DD-MM-YYYY / YYYY-MM-DD) OR custom portal password
      const dobRegex = /^(\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})$/;
      if (!dobRegex.test(cleanDob) && cleanDob.length < 3) {
        setErrorMessage('Please enter your Date of Birth (DD-MM-YYYY) or your portal password.');
        return;
      }

      identifierParam = cleanStudentId;
      dobParam = cleanDob;
    } else if (activeTab === 'parent') {
      const cleanMobile = parentMobile.trim();
      const cleanDob = parentChildDob.trim();

      if (!cleanMobile) {
        setErrorMessage('Please enter your registered 10-digit mobile number.');
        return;
      }
      const digitsOnly = cleanMobile.replace(/\D/g, '');
      if (digitsOnly.length < 10) {
        setErrorMessage('Please enter a valid 10-digit mobile number.');
        return;
      }
      if (!cleanDob) {
        setErrorMessage("Please enter your password or your child's Date of Birth (DD-MM-YYYY).");
        return;
      }

      const isPdsPassword = cleanDob.toUpperCase() === 'PDS123';
      const dobRegex = /^(\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})$/;
      if (!dobRegex.test(cleanDob) && !isPdsPassword && cleanDob.length < 3) {
        setErrorMessage("Invalid format. Please enter password or child's Date of Birth as DD-MM-YYYY.");
        return;
      }

      identifierParam = cleanMobile;
      dobParam = cleanDob;
    } else if (activeTab === 'teacher') {
      const cleanId = staffIdentifier.trim();
      if (!cleanId) {
        setErrorMessage('Please enter your Teacher ID, mobile number, or email.');
        return;
      }
      if (!staffPassword) {
        setErrorMessage('Please enter your password.');
        return;
      }

      identifierParam = cleanId;
      passwordParam = staffPassword;
    } else if (activeTab === 'admin') {
      const cleanId = adminIdentifier.trim();
      if (!cleanId) {
        setErrorMessage('Please enter your Admin username or registered email.');
        return;
      }
      if (!adminPassword) {
        setErrorMessage('Please enter your password.');
        return;
      }

      identifierParam = cleanId;
      passwordParam = adminPassword;
    }

    setIsLoading(true);

    try {
      const result = await authService.login(
        identifierParam,
        passwordParam,
        rememberMe,
        roleParam,
        dobParam
      );

      if (result.success && result.user) {
        onLoginSuccess(result.user);
      } else {
        setErrorMessage(result.error || 'Authentication failed. Please verify your credentials.');
      }
    } catch {
      setErrorMessage('Could not connect to authentication service. Please check your network and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendResetLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanInput = forgotEmail.trim();
    if (!cleanInput) {
      const msg = 'Please enter your registered email address, username, or ID.';
      setForgotError(msg);
      showToast(msg, 'error');
      return;
    }

    setForgotLoading(true);
    setForgotError(null);
    setForgotSuccess(null);

    try {
      const res = await authService.forgotPassword(cleanInput);
      if (res.success) {
        setForgotSuccess({
          message: res.message,
          targetEmail: res.targetEmail,
          resetUrl: res.resetUrl,
          resetToken: res.resetToken,
          emailSent: res.emailSent,
          warning: res.warning,
        });

        if (res.emailSent !== false) {
          showToast(
            `Password reset link sent to ${res.targetEmail || 'your email'}.`,
            'success',
            'Please check your inbox and spam folder.'
          );
        } else {
          showToast(
            'Reset link generated successfully.',
            'info',
            'You can proceed directly to reset your password.'
          );
        }
      } else {
        const errorMsg = res.error || 'Unable to process your password reset request. Please try again.';
        setForgotError(errorMsg);
        showToast(errorMsg, 'error');
      }
    } catch (err: any) {
      const errorMsg = err?.message || 'Unable to connect to the authentication server. Please check your network and try again.';
      setForgotError(errorMsg);
      showToast(errorMsg, 'error');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 p-4 sm:p-6 text-slate-100 selection:bg-blue-600 selection:text-white">
      {/* Floating Toast Notification */}
      {toast && (
        <div
          id="login-toast-notification"
          className="fixed top-6 right-6 z-50 max-w-md w-[calc(100vw-3rem)] sm:w-auto animate-in fade-in slide-in-from-top-4 duration-200"
        >
          <div
            className={`flex items-start gap-3 p-4 rounded-xl shadow-2xl border backdrop-blur-md transition-all ${
              toast.type === 'success'
                ? 'bg-slate-900/95 border-emerald-500/60 text-white shadow-emerald-950/40 ring-1 ring-emerald-500/20'
                : toast.type === 'error'
                ? 'bg-slate-900/95 border-rose-500/60 text-white shadow-rose-950/40 ring-1 ring-rose-500/20'
                : 'bg-slate-900/95 border-slate-700 text-white'
            }`}
          >
            {toast.type === 'success' ? (
              <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <AlertCircle className="w-4 h-4 text-rose-400" />
              </div>
            )}
            <div className="flex-1 min-w-[200px] pr-1">
              <div className="text-sm font-bold text-white">{toast.message}</div>
              {toast.subtext && <div className="text-xs text-slate-300 mt-0.5 leading-snug">{toast.subtext}</div>}
            </div>
            <button
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800 transition-colors ml-2"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Decorative ambient background glows */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl"></div>
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-indigo-600/15 rounded-full blur-3xl"></div>
      </div>

      <div className="relative z-10 w-full max-w-lg">
        {/* School Branding Card Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-36 h-36 sm:w-44 sm:h-44 md:w-48 md:h-48 rounded-2xl bg-white shadow-2xl shadow-blue-500/20 mb-4 border border-slate-200/80 p-0 overflow-hidden relative">
            {settings.schoolLogo ? (
              <img
                src={getSchoolLogoSrc(settings.schoolLogo)}
                alt={settings.schoolName}
                className="w-full h-full object-contain p-0 bg-white"
                referrerPolicy="no-referrer"
                onError={handleLogoError}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-blue-950 to-indigo-950 text-white p-4 text-center">
                <GraduationCap className="w-16 h-16 text-amber-400 mb-2" />
                <span className="text-sm font-black tracking-wider text-amber-300 uppercase">PDS PUBLIC SCHOOL</span>
                <span className="text-[10px] text-blue-200 mt-0.5">ESTD 2012 • SHEOHAR</span>
              </div>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            {settings.schoolName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 font-medium mt-1">
            Official School ERP & Centralized Management Portal
          </p>
          <div className="flex items-center justify-center gap-2 mt-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-950/70 text-blue-300 border border-blue-800/60">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Session {settings.currentAcademicSession}
            </span>
            <span className="text-[11px] text-slate-400 font-medium">
              School Code: {settings.schoolCode}
            </span>
          </div>
        </div>

        {/* Main Authentication Box */}
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-700/80 rounded-2xl p-6 sm:p-8 shadow-2xl shadow-black/50">
          {!isForgotMode ? (
            /* --- ROLE SELECTION TABS & FORMS --- */
            <div>
              {/* 4 Distinct Role Tabs */}
              <div className="grid grid-cols-4 gap-1.5 p-1.5 bg-slate-800/80 rounded-xl border border-slate-700 mb-6">
                <button
                  type="button"
                  id="tab-student-login"
                  onClick={() => handleTabChange('student')}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                    activeTab === 'student'
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                  }`}
                >
                  <GraduationCap className="w-4 h-4" />
                  <span>Student</span>
                </button>

                <button
                  type="button"
                  id="tab-parent-login"
                  onClick={() => handleTabChange('parent')}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                    activeTab === 'parent'
                      ? 'bg-amber-600 text-white shadow-md shadow-amber-600/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Parent</span>
                </button>

                <button
                  type="button"
                  id="tab-teacher-login"
                  onClick={() => handleTabChange('teacher')}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                    activeTab === 'teacher'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Teacher</span>
                </button>

                <button
                  type="button"
                  id="tab-admin-login"
                  onClick={() => handleTabChange('admin')}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                    activeTab === 'admin'
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Admin</span>
                </button>
              </div>

              {/* Error Banner */}
              {errorMessage && (
                <div
                  id="auth-error-banner"
                  className="mb-5 p-3.5 rounded-xl bg-red-950/70 border border-red-800/80 text-red-200 text-xs leading-relaxed animate-in fade-in duration-200 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                  <div className="flex-1 font-medium">{errorMessage}</div>
                </div>
              )}

              {/* Active Form */}
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {/* 1. STUDENT FORM */}
                {activeTab === 'student' && (
                  <>
                    <div className="pb-1 border-b border-slate-800 text-xs text-slate-300">
                      <span className="font-semibold text-white">Student Portal Sign In:</span>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Enter your 8-digit Admission Number or Registration Number and Date of Birth (DD-MM-YYYY).
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Admission No or Registration No <span className="text-red-400">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <GraduationCap className="w-4 h-4" />
                        </div>
                        <input
                          id="student-id-input"
                          type="text"
                          value={studentId}
                          onChange={(e) => setStudentId(e.target.value)}
                          placeholder="e.g. 20260401 or PDS2026040001"
                          autoComplete="username"
                          disabled={isLoading}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                        />
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1">
                        Case-insensitive. Both 8-digit admission number and registration number are accepted.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Date of Birth (DD-MM-YYYY) <span className="text-red-400">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <input
                          id="student-dob-input"
                          type="text"
                          value={studentDob}
                          onChange={(e) => setStudentDob(e.target.value)}
                          placeholder="DD-MM-YYYY (e.g. 20-04-2015)"
                          disabled={isLoading}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all font-mono"
                        />
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1">
                        No password required. Date of Birth is securely verified against your student record.
                      </p>
                    </div>
                  </>
                )}

                {/* 2. PARENT FORM */}
                {activeTab === 'parent' && (
                  <>
                    <div className="pb-1 border-b border-slate-800 text-xs text-slate-300">
                      <span className="font-semibold text-white">Parent Portal Sign In:</span>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Enter your registered mobile number and your child's Date of Birth (DD-MM-YYYY).
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Registered Mobile Number <span className="text-red-400">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Phone className="w-4 h-4" />
                        </div>
                        <input
                          id="parent-mobile-input"
                          type="tel"
                          value={parentMobile}
                          onChange={(e) => setParentMobile(e.target.value)}
                          placeholder="10-digit mobile number (e.g. 9876543210)"
                          autoComplete="tel"
                          disabled={isLoading}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
                        />
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1">
                        Must match Father, Mother, or Guardian contact registered with the school.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Child's Date of Birth (DD-MM-YYYY) <span className="text-red-400">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <input
                          id="parent-dob-input"
                          type="text"
                          value={parentChildDob}
                          onChange={(e) => setParentChildDob(e.target.value)}
                          placeholder="DD-MM-YYYY (e.g. 20-04-2015)"
                          disabled={isLoading}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all font-mono"
                        />
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1">
                        If you have multiple children, entering any child's DOB links all your children to your session.
                      </p>
                    </div>
                  </>
                )}

                {/* 3. TEACHER / STAFF FORM */}
                {activeTab === 'teacher' && (
                  <>
                    <div className="pb-1 border-b border-slate-800 text-xs text-slate-300">
                      <span className="font-semibold text-white">Teacher & Staff Sign In:</span>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Enter your Teacher ID, registered mobile number, or email and password.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Teacher ID / Mobile / Email <span className="text-red-400">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <UserIcon className="w-4 h-4" />
                        </div>
                        <input
                          id="teacher-id-input"
                          type="text"
                          value={staffIdentifier}
                          onChange={(e) => setStaffIdentifier(e.target.value)}
                          placeholder="e.g. PDS0002 or faculty email"
                          autoComplete="username"
                          disabled={isLoading}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold text-slate-300">
                          Password <span className="text-red-400">*</span>
                        </label>
                        <button
                          type="button"
                          id="teacher-forgot-password-btn"
                          onClick={() => {
                            setIsForgotMode(true);
                            setForgotEmail(staffIdentifier.includes('@') ? staffIdentifier : '');
                            setForgotError(null);
                          }}
                          className="text-xs font-medium text-purple-400 hover:text-purple-300 transition-colors"
                        >
                          Forgot Password?
                        </button>
                      </div>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Lock className="w-4 h-4" />
                        </div>
                        <input
                          id="teacher-password-input"
                          type={showStaffPassword ? 'text' : 'password'}
                          value={staffPassword}
                          onChange={(e) => setStaffPassword(e.target.value)}
                          placeholder="Enter your staff password"
                          autoComplete="current-password"
                          disabled={isLoading}
                          className="w-full pl-9 pr-10 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowStaffPassword(!showStaffPassword)}
                          tabIndex={-1}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200 transition-colors"
                        >
                          {showStaffPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {/* 4. ADMIN FORM */}
                {activeTab === 'admin' && (
                  <>
                    <div className="pb-1 border-b border-slate-800 text-xs text-slate-300">
                      <span className="font-semibold text-white">Administrator Portal Sign In:</span>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Enter your Admin username or registered email and secure password.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Admin Username / Email <span className="text-red-400">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <UserIcon className="w-4 h-4" />
                        </div>
                        <input
                          id="admin-id-input"
                          type="text"
                          value={adminIdentifier}
                          onChange={(e) => setAdminIdentifier(e.target.value)}
                          placeholder="e.g. admin or admin@pradnyaschool.edu.in"
                          autoComplete="username"
                          disabled={isLoading}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold text-slate-300">
                          Password <span className="text-red-400">*</span>
                        </label>
                        <button
                          type="button"
                          id="admin-forgot-password-btn"
                          onClick={() => {
                            setIsForgotMode(true);
                            setForgotEmail(adminIdentifier.includes('@') ? adminIdentifier : '');
                            setForgotError(null);
                          }}
                          className="text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors"
                        >
                          Forgot Password?
                        </button>
                      </div>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Lock className="w-4 h-4" />
                        </div>
                        <input
                          id="admin-password-input"
                          type={showAdminPassword ? 'text' : 'password'}
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          placeholder="Enter admin password"
                          autoComplete="current-password"
                          disabled={isLoading}
                          className="w-full pl-9 pr-10 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPassword(!showAdminPassword)}
                          tabIndex={-1}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200 transition-colors"
                        >
                          {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {/* Remember Me */}
                <div className="flex items-center pt-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-300">
                    <input
                      id="remember-me-checkbox"
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 transition-colors"
                    />
                    <span>Remember my session</span>
                  </label>
                </div>

                {/* Submit Button */}
                <div className="pt-2">
                  <button
                    id="login-submit-btn"
                    type="submit"
                    disabled={isLoading}
                    className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-white font-semibold text-sm shadow-lg transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:opacity-60 disabled:cursor-not-allowed ${
                      activeTab === 'student'
                        ? 'bg-blue-600 hover:bg-blue-500 shadow-blue-600/25 focus:ring-blue-500'
                        : activeTab === 'parent'
                        ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/25 focus:ring-amber-500'
                        : activeTab === 'teacher'
                        ? 'bg-purple-600 hover:bg-purple-500 shadow-purple-600/25 focus:ring-purple-500'
                        : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/25 focus:ring-emerald-500'
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                        <span>Verifying Credentials...</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="w-4 h-4" />
                        <span>
                          {activeTab === 'student'
                            ? 'Sign In to Student Portal'
                            : activeTab === 'parent'
                            ? 'Sign In to Parent Portal'
                            : activeTab === 'teacher'
                            ? 'Sign In to Staff Portal'
                            : 'Sign In to Admin Portal'}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {/* Return to Website */}
                {onBackToWebsite && (
                  <div className="pt-3 text-center border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={onBackToWebsite}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Return to Public School Website</span>
                    </button>
                  </div>
                )}
              </form>
            </div>
          ) : (
            /* --- FORGOT PASSWORD WORKFLOW (Email Reset Link - NO OTP) --- */
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotMode(false);
                    setForgotError(null);
                    setForgotSuccess(null);
                  }}
                  className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Login
                </button>
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                  Forgot Password
                </span>
              </div>

              {forgotSuccess ? (
                /* --- SUCCESS STATE WITH DIRECT ACTION --- */
                <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200">
                  <div className="p-4 rounded-xl bg-emerald-950/50 border border-emerald-800/80 text-center space-y-2">
                    <div className="w-12 h-12 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto shadow-inner">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <h4 className="text-sm font-bold text-white">Reset Link Ready</h4>
                    <p className="text-xs text-emerald-200 leading-relaxed">
                      {forgotSuccess.emailSent !== false
                        ? `A secure password reset link has been dispatched to ${forgotSuccess.targetEmail || 'your registered email address'}.`
                        : `Password reset link generated for ${forgotSuccess.targetEmail || 'your account'}.`}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      The link is cryptographically signed and expires in 15 minutes.
                    </p>
                  </div>

                  {/* Immediate Action: Proceed to Reset Password directly if token available */}
                  {forgotSuccess.resetToken && onOpenResetToken && (
                    <button
                      type="button"
                      onClick={() => onOpenResetToken(forgotSuccess.resetToken!)}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-emerald-900/40 flex items-center justify-center gap-2 transition-all"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>Proceed to Reset Password Now</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}

                  {/* Copy Link fallback */}
                  {forgotSuccess.resetUrl && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (forgotSuccess.resetUrl) {
                            navigator.clipboard.writeText(forgotSuccess.resetUrl);
                            setCopiedLink(true);
                            setTimeout(() => setCopiedLink(false), 3000);
                          }
                        }}
                        className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700/90 border border-slate-700 text-xs text-slate-300 hover:text-white flex items-center justify-center gap-2 transition-colors"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-400 font-semibold">Reset Link Copied to Clipboard!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-slate-400" />
                            <span>Copy Direct Reset Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {forgotSuccess.warning && (
                    <p className="text-[11px] text-amber-300/90 bg-amber-950/40 border border-amber-800/50 p-2.5 rounded-lg text-center leading-relaxed">
                      {forgotSuccess.warning}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotMode(false);
                      setForgotSuccess(null);
                      setForgotError(null);
                      setForgotEmail('');
                    }}
                    className="w-full py-2 px-4 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white font-medium text-xs transition-colors"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : (
                /* --- INPUT FORM --- */
                <>
                  {forgotError && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-950/70 border border-rose-800/80 text-rose-200 text-xs leading-relaxed">
                      <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                      <div>{forgotError}</div>
                    </div>
                  )}

                  <form onSubmit={handleSendResetLink} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Enter your registered email, mobile number, or username
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <Mail className="w-4 h-4" />
                        </div>
                        <input
                          type="text"
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="e.g. webwraptechnology@gmail.com, admin, or mobile"
                          disabled={forgotLoading}
                          autoFocus
                          required
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/80 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                        We will find your account and send an instant password reset link. The link remains valid for 15 minutes.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-75 disabled:cursor-not-allowed text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-600/30"
                    >
                      {forgotLoading ? (
                        <>
                          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                          <span>Generating Reset Link...</span>
                        </>
                      ) : (
                        <>
                          <Mail className="w-4 h-4" />
                          <span>Send Reset Link</span>
                        </>
                      )}
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </div>

        {/* Security & Access Notice */}
        <div className="text-center mt-6 text-xs text-slate-400 flex flex-col sm:flex-row items-center justify-center gap-3">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Role-Based Authentication • Strict Data Isolation • BCrypt Protection</span>
          </div>
          <button
            type="button"
            onClick={() => setShowBackendModal(true)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] transition-colors"
            title="Configure Backend API Server URL for Static Deployments"
          >
            <Server className="w-3 h-3 text-blue-400" />
            <span>Server Connection</span>
          </button>
        </div>

        {/* Backend Configuration Modal */}
        <BackendStatusModal
          isOpen={showBackendModal}
          onClose={() => setShowBackendModal(false)}
        />
      </div>
    </div>
  );
};
