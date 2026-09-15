import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Lock,
  LogIn,
  School,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { SchoolSettings, User } from '../../types';
import { authService } from '../../services/authService';
import { fileUploadService } from '../../services/fileUploadService';

interface LoginViewProps {
  settings: SchoolSettings;
  onLoginSuccess: (user: User) => void;
  onBackToWebsite?: () => void;
}

interface DemoAccount {
  id: string;
  roleName: string;
  label: string;
  identifier: string;
  password: string;
  icon: string;
  badgeColor: string;
  description: string;
  subDetail: string;
  features: string;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    id: 'student',
    roleName: 'Student',
    label: 'Student',
    icon: '👨‍🎓',
    identifier: 'student',
    password: 'student123',
    badgeColor: 'border-emerald-500/50 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50',
    description: 'Aarav Gupta (Class 10-A)',
    subDetail: 'ID: student or 20260401 | Pass: student123 or admin123',
    features: 'View timetable, attendance %, exam mark sheets, ID card & report cards',
  },
  {
    id: 'parent',
    roleName: 'Parent',
    label: 'Parent',
    icon: '👨‍👩‍👧',
    identifier: 'parent',
    password: 'parent123',
    badgeColor: 'border-amber-500/50 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50',
    description: 'Mr. Alok Gupta (Father of Aarav)',
    subDetail: 'ID: parent or 9876543210 | Pass: parent123 or admin123',
    features: "Track child's daily attendance, pay fees online, check date sheet & report cards",
  },
  {
    id: 'teacher',
    roleName: 'Teacher',
    label: 'Teacher',
    icon: '👩‍🏫',
    identifier: 'teacher',
    password: 'teacher123',
    badgeColor: 'border-purple-500/50 bg-purple-950/40 text-purple-300 hover:bg-purple-900/50',
    description: 'Mrs. Sunita Verma (Faculty)',
    subDetail: 'ID: teacher or PDS0002 | Pass: teacher123 or admin123',
    features: 'Mark class attendance, enter exam marks, assign homework & study materials',
  },
  {
    id: 'admin',
    roleName: 'Admin',
    label: 'Admin',
    icon: '🛡️',
    identifier: 'admin',
    password: 'admin123',
    badgeColor: 'border-blue-500/50 bg-blue-950/40 text-blue-300 hover:bg-blue-900/50',
    description: 'Shri Ramakant Saxena (Super Admin)',
    subDetail: 'ID: admin | Pass: admin123',
    features: 'Full ERP administration, staff admissions, student database & financial controls',
  },
  {
    id: 'principal',
    roleName: 'Principal',
    label: 'Principal',
    icon: '🎓',
    identifier: 'principal',
    password: 'admin123',
    badgeColor: 'border-indigo-500/50 bg-indigo-950/40 text-indigo-300 hover:bg-indigo-900/50',
    description: 'Dr. Rajeshwar Sharma (Head of School)',
    subDetail: 'ID: principal or PDS0001 | Pass: admin123',
    features: 'Academic oversight, teacher reviews, performance analytics & school approvals',
  },
  {
    id: 'accountant',
    roleName: 'Accountant',
    label: 'Accountant',
    icon: '💰',
    identifier: 'accountant',
    password: 'admin123',
    badgeColor: 'border-cyan-500/50 bg-cyan-950/40 text-cyan-300 hover:bg-cyan-900/50',
    description: 'Vikram Sethi (Accounts Manager)',
    subDetail: 'ID: accountant or PDS0004 | Pass: admin123',
    features: 'Fee structure management, collection receipts, salary disbursements & financial audits',
  },
];

export const LoginView: React.FC<LoginViewProps> = ({ settings, onLoginSuccess, onBackToWebsite }) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedDemoRole, setSelectedDemoRole] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Quick fill handler
  const handleSelectDemo = async (demo: DemoAccount, autoLogin = false) => {
    setIdentifier(demo.identifier);
    setPassword(demo.password);
    setSelectedDemoRole(demo.id);
    setErrorMessage(null);

    if (autoLogin) {
      setIsLoading(true);
      try {
        const result = await authService.login(demo.identifier, demo.password, rememberMe);
        if (result.success && result.user) {
          onLoginSuccess(result.user);
          return;
        } else {
          setErrorMessage(result.error || 'Login failed.');
        }
      } catch {
        setErrorMessage('Could not complete login. Please try again.');
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleCopyCredentials = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Forgot password workflow state
  const [isForgotMode, setIsForgotMode] = useState(false);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [debugOtp, setDebugOtp] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setErrorMessage('Please enter both User ID and Password.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const result = await authService.login(identifier, password, rememberMe);
      if (result.success && result.user) {
        onLoginSuccess(result.user);
      } else {
        setErrorMessage(result.error || 'Invalid User ID or password.');
      }
    } catch {
      setErrorMessage('An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotIdentifier.trim()) {
      setForgotError('Please enter your registered User ID or Email.');
      return;
    }

    setForgotLoading(true);
    setForgotError(null);
    setForgotSuccess(null);

    try {
      const res = await authService.forgotPassword(forgotIdentifier);
      if (res.success) {
        setForgotStep(2);
        setForgotSuccess(res.message);
        if (res.debugResetCode) {
          setDebugOtp(res.debugResetCode);
          setResetCode(res.debugResetCode);
        }
      } else {
        setForgotError(res.error || 'Failed to process password reset request.');
      }
    } catch {
      setForgotError('Connection error. Please try again later.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetCode.trim() || !newPassword || !confirmPassword) {
      setForgotError('All fields are required.');
      return;
    }

    if (newPassword.length < 6) {
      setForgotError('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setForgotError('Passwords do not match.');
      return;
    }

    setForgotLoading(true);
    setForgotError(null);

    try {
      const res = await authService.resetPassword(forgotIdentifier, resetCode, newPassword);
      if (res.success) {
        setIsForgotMode(false);
        setForgotStep(1);
        setIdentifier(forgotIdentifier);
        setPassword(newPassword);
        setErrorMessage(null);
        setForgotSuccess(null);
        setDebugOtp(null);
      } else {
        setForgotError(res.error || 'Failed to reset password.');
      }
    } catch {
      setForgotError('Connection error. Please try again later.');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 p-4 sm:p-6 text-slate-100 selection:bg-blue-600 selection:text-white">
      {/* Decorative ambient background glows */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl"></div>
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-indigo-600/15 rounded-full blur-3xl"></div>
      </div>

      <div className="relative z-10 w-full max-w-md">
        {/* School Branding Card Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-700 to-blue-500 text-white shadow-xl shadow-blue-500/20 mb-3.5 border border-blue-400/30">
            {settings.schoolLogo ? (
              <img
                src={fileUploadService.getFileUrl(settings.schoolLogo)}
                alt="Logo"
                className="w-11 h-11 object-contain rounded-xl"
                referrerPolicy="no-referrer"
              />
            ) : (
              <School className="w-8 h-8" />
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            {settings.schoolName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 font-medium mt-1">
            School Management & Administrative Portal
          </p>
          <div className="flex items-center justify-center gap-2 mt-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-950/70 text-blue-300 border border-blue-800/60">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Session {settings.currentAcademicSession}
            </span>
            <span className="text-[11px] text-slate-400 font-medium">
              Code: {settings.schoolCode}
            </span>
          </div>
        </div>

        {/* Main Authentication Box */}
        <div className="bg-slate-900/80 backdrop-blur-xl border border-slate-700/80 rounded-2xl p-6 sm:p-8 shadow-2xl shadow-black/40">
          {!isForgotMode ? (
            /* --- LOGIN FORM --- */
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <LogIn className="w-4 h-4 text-blue-400" />
                  Sign In to ERP Portal
                </h2>
                <span className="text-[11px] font-medium text-slate-400">
                  Select Role or Enter ID
                </span>
              </div>

              {/* Quick 1-Click Role Login Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-300 font-semibold">
                  <span className="flex items-center gap-1.5 text-blue-300">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    1-Click Fast Login / Demo Accounts:
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal">Tap to auto-fill</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {DEMO_ACCOUNTS.slice(0, 3).map((demo) => {
                    const isSelected = selectedDemoRole === demo.id || identifier === demo.identifier;
                    return (
                      <button
                        key={demo.id}
                        type="button"
                        onClick={() => handleSelectDemo(demo)}
                        className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all ${
                          isSelected
                            ? 'bg-blue-600/30 border-blue-400 text-white ring-2 ring-blue-500/50 shadow-md'
                            : demo.badgeColor
                        }`}
                      >
                        <span className="text-lg leading-none mb-1">{demo.icon}</span>
                        <span className="text-xs font-bold leading-tight">{demo.label}</span>
                        <span className="text-[10px] opacity-75 mt-0.5 font-mono">{demo.identifier}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Secondary Roles Row: Admin, Principal, Accountant */}
                <div className="grid grid-cols-3 gap-2 pt-0.5">
                  {DEMO_ACCOUNTS.slice(3, 6).map((demo) => {
                    const isSelected = selectedDemoRole === demo.id || identifier === demo.identifier;
                    return (
                      <button
                        key={demo.id}
                        type="button"
                        onClick={() => handleSelectDemo(demo)}
                        className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border text-center transition-all ${
                          isSelected
                            ? 'bg-blue-600/30 border-blue-400 text-white ring-1 ring-blue-500/50'
                            : 'bg-slate-800/60 border-slate-700/60 text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <span className="text-xs">{demo.icon}</span>
                        <span className="text-[11px] font-medium">{demo.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Error Banner with helpful quick-fix action */}
              {errorMessage && (
                <div
                  id="auth-error-banner"
                  className="p-3 rounded-xl bg-red-950/60 border border-red-800/80 text-red-200 text-xs leading-relaxed animate-in fade-in duration-200"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                    <div className="flex-1">{errorMessage}</div>
                  </div>
                  <div className="mt-2 pt-2 border-t border-red-900/50 flex flex-wrap gap-2 items-center">
                    <span className="text-[11px] text-red-300">Quick autofill:</span>
                    <button
                      type="button"
                      onClick={() => handleSelectDemo(DEMO_ACCOUNTS[0])}
                      className="px-2 py-0.5 bg-emerald-800/60 hover:bg-emerald-700/80 rounded text-[11px] text-emerald-200"
                    >
                      Fill Student
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectDemo(DEMO_ACCOUNTS[1])}
                      className="px-2 py-0.5 bg-amber-800/60 hover:bg-amber-700/80 rounded text-[11px] text-amber-200"
                    >
                      Fill Parent
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectDemo(DEMO_ACCOUNTS[2])}
                      className="px-2 py-0.5 bg-purple-800/60 hover:bg-purple-700/80 rounded text-[11px] text-purple-200"
                    >
                      Fill Teacher
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectDemo(DEMO_ACCOUNTS[3])}
                      className="px-2 py-0.5 bg-blue-800/60 hover:bg-blue-700/80 rounded text-[11px] text-blue-200"
                    >
                      Fill Admin
                    </button>
                  </div>
                </div>
              )}

              {/* User ID Field */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  User ID / Roll No / Phone / Keyword
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <input
                    id="login-identifier-input"
                    type="text"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      setSelectedDemoRole(null);
                    }}
                    placeholder="e.g. student, parent, teacher, admin, or 20260401"
                    autoComplete="username"
                    disabled={isLoading}
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-800/80 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>

              {/* Password Field */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotMode(true);
                      setForgotStep(1);
                      setForgotError(null);
                      setForgotSuccess(null);
                    }}
                    className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="login-password-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password (default: admin123)"
                    autoComplete="current-password"
                    disabled={isLoading}
                    className="w-full pl-9 pr-10 py-2.5 bg-slate-800/80 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="flex items-center justify-between pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 transition-colors"
                  />
                  <span>Remember my session on this device</span>
                </label>
              </div>

              {/* Submit Buttons */}
              <div className="pt-1 space-y-2">
                <button
                  id="login-submit-btn"
                  type="submit"
                  disabled={isLoading}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold text-sm shadow-lg shadow-blue-600/25 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                      <span>Authenticating...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>Sign In to Portal</span>
                    </>
                  )}
                </button>

                {/* Instant 1-Click login if role chosen */}
                {selectedDemoRole && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => {
                      const demo = DEMO_ACCOUNTS.find((d) => d.id === selectedDemoRole);
                      if (demo) handleSelectDemo(demo, true);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-blue-300 hover:text-white border border-slate-700 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>Instant 1-Click Login as {DEMO_ACCOUNTS.find((d) => d.id === selectedDemoRole)?.roleName}</span>
                  </button>
                )}
              </div>

              {/* Toggle Comprehensive How To Login Guide */}
              <div className="pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setShowGuide(!showGuide)}
                  className="w-full flex items-center justify-between p-2 rounded-lg bg-slate-800/40 hover:bg-slate-800/80 border border-slate-700/50 text-xs text-slate-300 transition-colors"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <BookOpen className="w-3.5 h-3.5 text-blue-400" />
                    How to Login to Student, Parent, or Teacher Portal
                  </span>
                  {showGuide ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {showGuide && (
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-800/70 border border-slate-700/80 space-y-3 text-xs text-slate-300 animate-in fade-in duration-150">
                    <div className="text-[11px] text-slate-400 pb-1 border-b border-slate-700/60">
                      Use any of the following credentials to access your respective portal:
                    </div>

                    {DEMO_ACCOUNTS.map((acc) => (
                      <div
                        key={acc.id}
                        className="p-2 rounded-lg bg-slate-900/60 border border-slate-700/50 space-y-1 hover:border-slate-600 transition-all"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white flex items-center gap-1.5">
                            <span>{acc.icon}</span> {acc.roleName} Portal
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSelectDemo(acc)}
                            className="text-[11px] px-2 py-0.5 rounded bg-blue-600/30 hover:bg-blue-600/50 text-blue-300 border border-blue-500/40 font-medium"
                          >
                            Fill in Form
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          <strong>User ID:</strong>{' '}
                          <code className="bg-slate-800 px-1.5 py-0.5 rounded text-blue-300 font-mono">
                            {acc.identifier}
                          </code>{' '}
                          <span className="text-slate-400">({acc.description})</span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          <strong>Password:</strong>{' '}
                          <code className="bg-slate-800 px-1.5 py-0.5 rounded text-amber-300 font-mono">
                            {acc.password}
                          </code>{' '}
                          <span className="text-slate-400">(or admin123)</span>
                        </div>
                        <div className="text-[10px] text-slate-400 pt-0.5">
                          ✨ <em>{acc.features}</em>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {onBackToWebsite && (
                <div className="pt-2 text-center">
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
          ) : (
            /* --- FORGOT PASSWORD WORKFLOW --- */
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotMode(false);
                    setForgotStep(1);
                  }}
                  className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Login
                </button>
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                  Password Recovery
                </span>
              </div>

              {forgotError && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-950/50 border border-red-800/80 text-red-200 text-xs leading-relaxed">
                  <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                  <div>{forgotError}</div>
                </div>
              )}

              {forgotSuccess && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-950/50 border border-emerald-800/80 text-emerald-200 text-xs leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div>{forgotSuccess}</div>
                </div>
              )}

              {forgotStep === 1 ? (
                /* Step 1: Identifier Input */
                <form onSubmit={handleRequestReset} className="space-y-3.5">
                  <p className="text-xs text-slate-400">
                    Enter your registered User ID or Email address. We will generate a secure 6-digit verification code.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      User ID or Email Address
                    </label>
                    <input
                      type="text"
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      placeholder="e.g. admin or admin@pradnyaschool.edu.in"
                      disabled={forgotLoading}
                      className="w-full px-3 py-2.5 bg-slate-800/80 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2"
                  >
                    {forgotLoading ? (
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                    ) : (
                      <span>Generate Reset Code</span>
                    )}
                  </button>
                </form>
              ) : (
                /* Step 2: Verification Code & New Password */
                <form onSubmit={handleCompleteReset} className="space-y-3.5">
                  {debugOtp && (
                    <div className="p-2.5 rounded-lg bg-blue-950/60 border border-blue-800/70 text-blue-200 text-[11px] flex items-center justify-between">
                      <span>Preview OTP: <strong>{debugOtp}</strong></span>
                      <span className="text-[10px] text-blue-400 font-mono">Expires in 15m</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      6-Digit Reset Code
                    </label>
                    <input
                      type="text"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="Enter 6-digit code"
                      maxLength={6}
                      className="w-full px-3 py-2 bg-slate-800/80 border border-slate-700 rounded-xl text-sm text-white font-mono tracking-widest text-center"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      New Password
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3 py-2 bg-slate-800/80 border border-slate-700 rounded-xl text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Confirm New Password
                    </label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full px-3 py-2 bg-slate-800/80 border border-slate-700 rounded-xl text-sm text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2"
                  >
                    {forgotLoading ? (
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                    ) : (
                      <span>Confirm & Reset Password</span>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Security & Access Notice */}
        <div className="text-center mt-6 text-xs text-slate-400 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Single-School Architecture • Role-Based Access Control • BCrypt Hashing</span>
        </div>
      </div>
    </div>
  );
};
