import React, { useState } from 'react';
import {
  Bell,
  ChevronDown,
  Code2,
  ExternalLink,
  Globe,
  GraduationCap,
  LogOut,
  Settings,
  ShieldCheck,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { SchoolSettings, User } from '../types';
import { fileUploadService } from '../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../constants/schoolLogo';
import { api } from '../services/api';
import { authService } from '../services/authService';

interface NavbarProps {
  user: User;
  settings: SchoolSettings;
  onOpenApiDocs: () => void;
  onNavigate: (module: string) => void;
  onOpenProfile?: () => void;
  onOpenSettings?: () => void;
  onLogout?: () => void;
  onGoToWebsite?: () => void;
  onUpdateUser?: (updated: User) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  settings,
  onOpenApiDocs,
  onNavigate,
  onOpenProfile,
  onOpenSettings,
  onLogout,
  onGoToWebsite,
  onUpdateUser,
}) => {
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [isSwitchingChild, setIsSwitchingChild] = useState(false);

  // Compute role-specific identity details
  let identityPrimary = user.name;
  let identitySubtitle = user.role.replace('_', ' ');
  let linkedChildren: any[] = [];
  let activeChild: any = null;

  if (user.role === 'STUDENT') {
    const student = (user.studentId && api.getStudentById(user.studentId)) ||
      api.getStudents().find((s) => s.id === user.studentId || s.admissionNumber === user.username);
    if (student) {
      identityPrimary = student.name;
      identitySubtitle = `Adm: ${student.admissionNumber} • Class ${student.className}-${student.section}`;
    } else {
      identitySubtitle = `Adm: ${user.username}`;
    }
  } else if (user.role === 'PARENT') {
    const allStudents = api.getStudents();
    const childIds = user.linkedStudentIds || (user.studentId ? [user.studentId] : []);
    linkedChildren = allStudents.filter((s) => childIds.includes(s.id));
    const currentActiveId = user.activeStudentId || user.studentId || childIds[0];
    activeChild = linkedChildren.find((s) => s.id === currentActiveId) ||
      (currentActiveId ? api.getStudentById(currentActiveId) : null);

    identityPrimary = user.name;
    identitySubtitle = activeChild
      ? `Child: ${activeChild.name} (${activeChild.admissionNumber})`
      : 'Parent Portal';
  } else if (user.role === 'TEACHER') {
    const staff = user.employeeId
      ? api.getStaff().find((s) => s.employeeId === user.employeeId)
      : null;
    identityPrimary = user.name;
    identitySubtitle = `${user.employeeId || 'Faculty'}${staff?.designation ? ` • ${staff.designation}` : ''}`;
  } else {
    // Admin / Management roles
    identityPrimary = user.name;
    identitySubtitle = user.role === 'SUPER_ADMIN' ? 'Super Administrator' : user.role.replace('_', ' ');
  }

  const handleSwitchChild = async (studentId: string) => {
    if (isSwitchingChild || studentId === (user.activeStudentId || user.studentId)) return;
    setIsSwitchingChild(true);
    try {
      const res = await authService.switchChild(studentId);
      if (res.success && res.user && onUpdateUser) {
        onUpdateUser(res.user);
      }
    } finally {
      setIsSwitchingChild(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs print:hidden">
      <div className="flex items-center justify-between px-4 lg:px-6 min-h-[5.25rem] py-2">
        {/* Left: School Crest & Details */}
        <div className="flex items-center gap-3.5">
          <div className="flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-white text-white font-bold text-lg tracking-wider shadow-sm border border-slate-200 overflow-hidden shrink-0 p-0">
            {settings.schoolLogo ? (
              <img
                src={getSchoolLogoSrc(settings.schoolLogo)}
                alt="Logo"
                className="w-full h-full object-contain p-0 bg-white"
                referrerPolicy="no-referrer"
                onError={handleLogoError}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-blue-900 text-amber-300 font-bold text-xs text-center p-1">
                <GraduationCap className="w-6 h-6 text-amber-400 mb-0.5" />
                <span>PDS</span>
              </div>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-slate-900 leading-tight truncate max-w-[280px] sm:max-w-md">
                {settings.schoolName}
              </h1>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                {settings.affiliatedBoard} Affiliated
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium">
              Affiliation No: {settings.affiliationNumber || '10030206405'} • Centralized Campus ERP
            </p>
          </div>
        </div>

        {/* Center/Right Actions */}
        <div className="flex items-center gap-2 md:gap-3">
          {/* Public Website Link */}
          {onGoToWebsite && (
            <button
              id="nav-view-website-btn"
              onClick={onGoToWebsite}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors"
              title="View Public School Website"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-600" />
              <span>School Website</span>
            </button>
          )}

          {/* Active Session Badge */}
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Session {settings.currentAcademicSession}
          </div>

          {/* REST API & Swagger Mobile Integration Button */}
          <button
            id="nav-api-docs-btn"
            onClick={onOpenApiDocs}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors"
            title="Interactive Swagger REST APIs for Mobile Apps"
          >
            <Code2 className="w-3.5 h-3.5 text-blue-600" />
            <span>Mobile APIs</span>
          </button>

          {/* Quick Notifications */}
          <div className="relative">
            <button
              id="nav-notifications-btn"
              onClick={() => setShowNotifMenu(!showNotifMenu)}
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors relative"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full"></span>
            </button>

            {showNotifMenu && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-lg border border-slate-200 py-2 z-50">
                <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">Recent School Notices</span>
                  <span className="text-[11px] text-blue-600 font-medium cursor-pointer" onClick={() => { setShowNotifMenu(false); onNavigate('communication'); }}>View all</span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  <div className="p-3 hover:bg-slate-50 cursor-pointer">
                    <p className="font-semibold text-slate-800">Mid-Term Date Sheet Released</p>
                    <p className="text-slate-500 text-[11px] mt-0.5">Exams start Sept 22, 2026. Review timetable.</p>
                  </div>
                  <div className="p-3 hover:bg-slate-50 cursor-pointer">
                    <p className="font-semibold text-slate-800">Quarter 2 Fee Due Reminder</p>
                    <p className="text-slate-500 text-[11px] mt-0.5">Clear outstanding dues before Sept 30.</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Parent Child Quick Switcher (If multiple children linked) */}
          {user.role === 'PARENT' && linkedChildren.length > 1 && (
            <div className="hidden md:flex items-center gap-1.5 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1 text-xs">
              <GraduationCap className="w-3.5 h-3.5 text-blue-700" />
              <span className="font-semibold text-[11px] text-blue-900">Child:</span>
              <select
                id="navbar-child-switcher"
                value={activeChild?.id || ''}
                onChange={(e) => handleSwitchChild(e.target.value)}
                disabled={isSwitchingChild}
                className="bg-transparent font-bold text-xs text-blue-950 focus:outline-none cursor-pointer"
              >
                {linkedChildren.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.admissionNumber})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Redesigned Authenticated User Profile Dropdown (Strict Single User Session) */}
          <div className="relative">
            <button
              id="nav-profile-dropdown-btn"
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2.5 p-1.5 pr-3 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              {user.avatar ? (
                <img
                  src={fileUploadService.getFileUrl(user.avatar)}
                  alt={identityPrimary}
                  className="w-7 h-7 rounded-md object-cover border border-slate-300"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-7 h-7 rounded-md bg-blue-900 text-white flex items-center justify-center text-xs font-bold">
                  {identityPrimary.charAt(0)}
                </div>
              )}
              <div className="text-left hidden lg:block max-w-[200px]">
                <div className="text-xs font-bold text-slate-900 leading-none truncate">{identityPrimary}</div>
                <div className="text-[10px] font-medium text-slate-600 truncate mt-0.5">
                  {identitySubtitle}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                {/* User Identity Header */}
                <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3 bg-slate-50/70">
                  {user.avatar ? (
                    <img
                      src={fileUploadService.getFileUrl(user.avatar)}
                      alt={identityPrimary}
                      className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-blue-900 text-white flex items-center justify-center text-sm font-bold shadow-xs">
                      {identityPrimary.charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{identityPrimary}</p>
                    <p className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                      {user.role.replace('_', ' ')}
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">{identitySubtitle}</p>
                  </div>
                </div>

                {/* Parent Linked Children Switcher in Dropdown */}
                {user.role === 'PARENT' && linkedChildren.length > 1 && (
                  <div className="p-2 border-b border-slate-100 bg-blue-50/50">
                    <div className="text-[10px] font-bold text-blue-900 uppercase tracking-wider px-2 mb-1.5 flex items-center gap-1.5">
                      <Users className="w-3 h-3 text-blue-700" />
                      Switch Linked Child:
                    </div>
                    <div className="space-y-1">
                      {linkedChildren.map((c) => {
                        const isCurrent = c.id === (activeChild?.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={isSwitchingChild}
                            onClick={() => handleSwitchChild(c.id)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                              isCurrent
                                ? 'bg-blue-900 text-white font-semibold'
                                : 'text-slate-700 hover:bg-slate-200/70 font-medium'
                            }`}
                          >
                            <span className="truncate">{c.name}</span>
                            <span className={`text-[10px] font-mono ${isCurrent ? 'text-blue-200' : 'text-slate-400'}`}>
                              Adm: {c.admissionNumber}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Profile Navigation Menu */}
                <div className="py-1">
                  <button
                    id="dropdown-my-profile-btn"
                    onClick={() => {
                      setShowProfileMenu(false);
                      if (onOpenProfile) onOpenProfile();
                      else onNavigate('profile');
                    }}
                    className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-blue-900 transition-colors font-medium"
                  >
                    <UserIcon className="w-4 h-4 text-blue-600" />
                    <span>My Profile</span>
                  </button>

                  <button
                    id="dropdown-settings-btn"
                    onClick={() => {
                      setShowProfileMenu(false);
                      if (onOpenSettings) onOpenSettings();
                      else onNavigate('settings');
                    }}
                    className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-blue-900 transition-colors font-medium"
                  >
                    <Settings className="w-4 h-4 text-slate-500" />
                    <span>Account Settings</span>
                  </button>

                  {onGoToWebsite && (
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        onGoToWebsite();
                      }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-emerald-700 transition-colors font-medium"
                    >
                      <ExternalLink className="w-4 h-4 text-emerald-600" />
                      <span>School Website</span>
                    </button>
                  )}
                </div>

                {/* Secure Sign Out */}
                {onLogout && (
                  <div className="p-2 border-t border-slate-100">
                    <button
                      id="dropdown-logout-btn"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Direct Sign Out Action */}
          {onLogout && (
            <button
              id="nav-logout-btn"
              onClick={onLogout}
              className="p-2 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-600 transition-colors"
              title="Sign Out of Portal"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
