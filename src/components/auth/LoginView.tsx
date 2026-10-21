import { formatDobAsTyped, dobSecretForSubmit } from '../../utils/dobInput';
import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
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
  X,
} from 'lucide-react';
import { SchoolSettings, User } from '../../types';
import { authService } from '../../services/authService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { api } from '../../services/api';

interface LoginViewProps {
  settings?: SchoolSettings;
  onLoginSuccess: (user: User) => void;
  onBackToWebsite?: () => void;
  initialForgotMode?: boolean;
  onOpenResetToken?: (token: string) => void;
  initialTab?: 'staff' | 'student' | 'parent';
}

export type LoginTab = 'staff' | 'student' | 'parent';

export const LoginView: React.FC<LoginViewProps> = ({
  settings: initialSettingsProp,
  onLoginSuccess,
  onBackToWebsite,
  initialForgotMode = false,
  onOpenResetToken,
  initialTab = 'staff',
}) => {
  // Exactly THREE login experiences: Staff/Admin, Student, Parent
  const [activeTab, setActiveTab] = useState<LoginTab>(initialTab);

  // Dynamic School Settings state loaded from the existing School Settings API/database source of truth
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(() => {
    if (initialSettingsProp?.schoolName) {
      return initialSettingsProp;
    }
    try {
      const cached = api.getSettings();
      if (cached?.schoolName) {
        return cached;
      }
    } catch {}
    return null;
  });
  const [isSettingsLoading, setIsSettingsLoading] = useState<boolean>(() => {
    return !initialSettingsProp?.schoolName && !api?.getSettings()?.schoolName;
  });

  // Form states
  // 1. Staff / Admin (Unified common login for all 10 staff/admin roles)
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);

  // 2. Student (Admission Number + Date of Birth)
  const [studentId, setStudentId] = useState('');
  const [studentDob, setStudentDob] = useState('');

  // 3. Parent (Registered Mobile + Child's Date of Birth or Password)
  const [parentMobile, setParentMobile] = useState('');
  const [parentChildDob, setParentChildDob] = useState('');

  // Common form states
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Forgot password workflow state (Email reset link - single use secure token)
  const [isForgotMode, setIsForgotMode] = useState(initialForgotMode);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<{
    message: string;
  } | null>(null);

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
    let isMounted = true;

    // Dynamically load the authoritative school settings from the existing API/database source of truth
    const loadDynamicSettings = async () => {
      try {
        const synced = await api.syncSettings();
        if (isMounted && synced && synced.schoolName) {
          setSchoolSettings(synced);
          setIsSettingsLoading(false);
        }
      } catch {
        // Fallback cleanly to cached settings or initial prop without crashing
        if (isMounted) {
          const fallback = initialSettingsProp || api.getSettings();
          if (fallback && fallback.schoolName) {
            setSchoolSettings(fallback);
          }
          setIsSettingsLoading(false);
        }
      }
    };

    loadDynamicSettings();

    // Dynamically update when School Settings is modified in the system
    const handleSettingsUpdated = () => {
      if (isMounted) {
        const latest = api.getSettings();
        if (latest && latest.schoolName) {
          setSchoolSettings(latest);
          setIsSettingsLoading(false);
        }
      }
    };

    window.addEventListener('pradnya_entity_settings', handleSettingsUpdated);
    window.addEventListener('academic-session-changed', handleSettingsUpdated);
    window.addEventListener('pradnya_data_updated', handleSettingsUpdated);
    window.addEventListener('storage', handleSettingsUpdated);

    return () => {
      isMounted = false;
      window.removeEventListener('pradnya_entity_settings', handleSettingsUpdated);
      window.removeEventListener('academic-session-changed', handleSettingsUpdated);
      window.removeEventListener('pradnya_data_updated', handleSettingsUpdated);
      window.removeEventListener('storage', handleSettingsUpdated);
    };
  }, []);

  // Synchronize when parent passes updated settings prop
  useEffect(() => {
    if (initialSettingsProp && initialSettingsProp.schoolName) {
      setSchoolSettings(initialSettingsProp);
      setIsSettingsLoading(false);
    }
  }, [initialSettingsProp]);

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

    if (activeTab === 'staff') {
      const cleanId = staffIdentifier.trim();
      if (!cleanId) {
        setErrorMessage('Please enter your User ID, Employee ID, username, email, or mobile number.');
        return;
      }
      if (!staffPassword) {
        setErrorMessage('Please enter your password.');
        return;
      }

      identifierParam = cleanId;
      passwordParam = staffPassword;
    } else if (activeTab === 'student') {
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
    }

    // A half-typed date that is really a numeric password is sent without the display dashes.
    let dobAlternate: string | undefined;
    if (activeTab === 'student' || activeTab === 'parent') {
      const secret = dobSecretForSubmit(dobParam);
      dobParam = secret.primary;
      dobAlternate = secret.alternate;
    }

    setIsLoading(true);

    try {
      // Role is determined securely by the backend after authentication.
      // Frontend passes activeTab ('staff' maps to 'STAFF_ADMIN', 'student', 'parent')
      let result = await authService.login(
        identifierParam,
        passwordParam,
        rememberMe,
        activeTab,
        dobParam
      );
      // An 8-digit numeric password looks like a date once the dashes are added; try it as typed.
      if (!(result.success && result.user) && dobAlternate) {
        const retry = await authService.login(identifierParam, passwordParam, rememberMe, activeTab, dobAlternate);
        if (retry.success && retry.user) result = retry;
      }

      if (result.success && result.user) {
        onLoginSuccess(result.user);
      } else {
        const rawErr = (result.error || '').toLowerCase();
        const isTechnicalOrNetwork =
          !rawErr ||
          rawErr.includes('connect') ||
          rawErr.includes('network') ||
          rawErr.includes('server') ||
          rawErr.includes('service') ||
          rawErr.includes('database') ||
          rawErr.includes('mongo') ||
          rawErr.includes('internal') ||
          rawErr.includes('jwt') ||
          rawErr.includes('token') ||
          rawErr.includes('bcrypt') ||
          rawErr.includes('500') ||
          rawErr.includes('503') ||
          rawErr.includes('timeout') ||
          rawErr.includes('response') ||
          rawErr.includes('fetch');

        if (isTechnicalOrNetwork) {
          setErrorMessage('Unable to sign in right now. Please try again.');
        } else {
          setErrorMessage(result.error || 'Unable to sign in right now. Please try again.');
        }
      }
    } catch {
      setErrorMessage('Unable to sign in right now. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendResetLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (forgotLoading) return;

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
          message: 'Password reset link sent to your registered email address.',
        });
        showToast(
          'Password reset link sent to your registered email address.',
          'success'
        );
      } else {
        const rawErr = (res.error || '').toLowerCase();
        const errorMsg =
          rawErr.includes('server') ||
          rawErr.includes('smtp') ||
          rawErr.includes('connect') ||
          rawErr.includes('database')
            ? 'Unable to send the email right now. Please try again.'
            : res.error || 'Unable to send the email right now. Please try again.';
        setForgotError(errorMsg);
        showToast(errorMsg, 'error');
      }
    } catch {
      const errorMsg = 'Unable to send the email right now. Please try again.';
      setForgotError(errorMsg);
      showToast(errorMsg, 'error');
    } finally {
      setForgotLoading(false);
    }
  };

  const activeSettings = schoolSettings || initialSettingsProp || api.getSettings();
  const schoolFullName = (activeSettings?.schoolName || '').trim();
  const schoolLogoSrc = getSchoolLogoSrc(activeSettings);
  const affiliationInfo = activeSettings?.affiliatedBoard
    ? `Affiliated with ${activeSettings.affiliatedBoard}${
        activeSettings.affiliationNumber ? ` • Code: ${activeSettings.affiliationNumber}` : ''
      }`
    : '';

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

      <div className="relative z-10 w-full max-w-md mx-auto">
        {/* School Branding Header */}
        <div className="text-center mb-6">
          <div className="inline-block p-1 bg-white/10 rounded-2xl backdrop-blur-md mb-3 shadow-xl border border-white/15">
            <img
              src={schoolLogoSrc}
              alt={schoolFullName ? `${schoolFullName} Crest` : 'School Crest'}
              onError={handleLogoError}
              className="w-16 h-16 rounded-xl object-contain bg-white p-1"
            />
          </div>
          {isSettingsLoading && !schoolFullName ? (
            <div className="h-8 w-64 max-w-full bg-slate-700/60 rounded-lg animate-pulse mx-auto mb-1" />
          ) : (
            <h1 className="text-2xl font-bold tracking-tight text-white mb-1">
              {schoolFullName || 'School ERP Portal'}
            </h1>
          )}
          <p className="text-xs text-slate-300 max-w-xs mx-auto">
            {(activeSettings as any)?.tagline ||
              affiliationInfo ||
              'Institutional ERP & Campus Management System'}
          </p>
          <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300">
            <School className="w-3.5 h-3.5 text-blue-400" />
            <span>School ERP & Portal Access</span>
          </div>
        </div>

        {/* Main Authentication Box */}
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-700/80 rounded-2xl p-6 sm:p-8 shadow-2xl shadow-black/50">
          {!isForgotMode ? (
            /* --- EXACTLY THREE LOGIN EXPERIENCES --- */
            <div>
              {/* 3 Distinct Role Tabs */}
              <div className="grid grid-cols-3 gap-1.5 p-1.5 bg-slate-800/80 rounded-xl border border-slate-700 mb-6">
                <button
                  type="button"
                  id="tab-staff-login"
                  onClick={() => handleTabChange('staff')}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                    activeTab === 'staff'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Staff / Admin</span>
                </button>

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
                {/* 1. STAFF / ADMIN LOGIN — ONE COMMON LOGIN FOR ALL 10 ROLES */}
                {activeTab === 'staff' && (
                  <>
                    <div className="pb-1 border-b border-slate-800 text-xs text-slate-300">
                      <span className="font-semibold text-white">Staff & Administrator Sign In:</span>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        User ID / Employee ID / Email / Mobile <span className="text-red-400">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <UserIcon className="w-4 h-4" />
                        </div>
                        <input
                          id="staff-id-input"
                          type="text"
                          value={staffIdentifier}
                          onChange={(e) => setStaffIdentifier(e.target.value)}
                          placeholder="e.g. residentialpdsschool, PDS0002, or registered email"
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
                          id="staff-forgot-password-btn"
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
                          id="staff-password-input"
                          type={showStaffPassword ? 'text' : 'password'}
                          value={staffPassword}
                          onChange={(e) => setStaffPassword(e.target.value)}
                          placeholder="Enter your password"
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

                {/* 2. STUDENT FORM */}
                {activeTab === 'student' && (
                  <>
                    <div className="pb-1 border-b border-slate-800 text-xs text-slate-300">
                      <span className="font-semibold text-white">Student Portal Sign In:</span>
                      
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
                          onChange={(e) => setStudentDob((prev) => formatDobAsTyped(e.target.value, prev))}
                          autoComplete="off"
                          maxLength={40}
                          placeholder="DD-MM-YYYY (e.g. 20-04-2015)"
                          disabled={isLoading}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all font-mono"
                        />
                      </div>
                      
                    </div>
                  </>
                )}

                {/* 3. PARENT FORM */}
                {activeTab === 'parent' && (
                  <>
                    <div className="pb-1 border-b border-slate-800 text-xs text-slate-300">
                      <span className="font-semibold text-white">Parent Portal Sign In:</span>
                      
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
                          onChange={(e) => setParentChildDob((prev) => formatDobAsTyped(e.target.value, prev))}
                          autoComplete="off"
                          maxLength={40}
                          placeholder="DD-MM-YYYY (e.g. 20-04-2015)"
                          disabled={isLoading}
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-800/90 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all font-mono"
                        />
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
                        : 'bg-purple-600 hover:bg-purple-500 shadow-purple-600/25 focus:ring-purple-500'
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
                            : 'Sign In to Portal'}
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
                /* --- CLEAN CONFIRMATION CARD (NO EXPOSED LINKS OR TOKENS) --- */
                <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200">
                  <div className="p-5 rounded-xl bg-emerald-950/50 border border-emerald-800/80 text-center space-y-2.5">
                    <div className="w-12 h-12 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto shadow-inner">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <h4 className="text-sm font-bold text-white">Password reset link sent to your registered email address.</h4>
                    <p className="text-xs text-emerald-200 leading-relaxed">
                      Please check your inbox and spam folder. The link is secure and valid for 15 minutes.
                    </p>
                    <p className="text-[11px] text-slate-400">
                      The link is secure and valid for 15 minutes.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotMode(false);
                      setForgotSuccess(null);
                      setForgotError(null);
                      setForgotEmail('');
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-medium text-xs transition-colors cursor-pointer"
                  >
                    Back to Sign In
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
                          placeholder="e.g. example@gmail.com, residentialpdsschool, or mobile"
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
                          <span>Sending Reset Email...</span>
                        </>
                      ) : (
                        <>
                          <Mail className="w-4 h-4" />
                          <span>Send Reset Email</span>
                        </>
                      )}
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </div>

        {/* Clean Institutional Footer */}
        <div className="text-center mt-6 text-xs text-slate-500">
          <span>© {new Date().getFullYear()} {schoolFullName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR'}. All rights reserved.</span>
        </div>
      </div>
    </div>
  );
};
