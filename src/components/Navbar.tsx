import React, { useState } from 'react';
import {
  Bell,
  ChevronDown,
  Code2,
  ExternalLink,
  Globe,
  LogOut,
  Settings,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { SchoolSettings, User } from '../types';
import { fileUploadService } from '../services/fileUploadService';

interface NavbarProps {
  user: User;
  settings: SchoolSettings;
  onOpenApiDocs: () => void;
  onNavigate: (module: string) => void;
  onOpenProfile?: () => void;
  onOpenSettings?: () => void;
  onLogout?: () => void;
  onGoToWebsite?: () => void;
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
}) => {
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs print:hidden">
      <div className="flex items-center justify-between px-4 lg:px-6 h-16">
        {/* Left: School Crest & Details */}
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-blue-900 text-white font-bold text-lg tracking-wider shadow-xs overflow-hidden">
            {settings.schoolLogo ? (
              <img
                src={fileUploadService.getFileUrl(settings.schoolLogo)}
                alt="Logo"
                className="w-full h-full object-contain p-0.5 bg-white"
                referrerPolicy="no-referrer"
              />
            ) : (
              'PDS'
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
                  alt={user.name}
                  className="w-7 h-7 rounded-md object-cover border border-slate-300"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-7 h-7 rounded-md bg-blue-900 text-white flex items-center justify-center text-xs font-bold">
                  {user.name.charAt(0)}
                </div>
              )}
              <div className="text-left hidden lg:block">
                <div className="text-xs font-bold text-slate-900 leading-none">{user.name}</div>
                <div className="text-[10px] font-semibold text-blue-700 uppercase tracking-wider mt-0.5">
                  {user.role.replace('_', ' ')}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                {/* User Identity Header */}
                <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3 bg-slate-50/70">
                  {user.avatar ? (
                    <img
                      src={fileUploadService.getFileUrl(user.avatar)}
                      alt={user.name}
                      className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-blue-900 text-white flex items-center justify-center text-sm font-bold shadow-xs">
                      {user.name.charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{user.name}</p>
                    <p className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                      {user.role.replace('_', ' ')}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">{user.email || user.username}</p>
                  </div>
                </div>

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
