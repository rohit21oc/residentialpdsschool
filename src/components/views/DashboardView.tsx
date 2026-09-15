import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Building2,
  Bus,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck,
  GraduationCap,
  Megaphone,
  PlusCircle,
  Receipt,
  UserCheck,
  Users,
} from 'lucide-react';
import { SchoolSettings, User } from '../../types';
import { api } from '../../services/api';

interface DashboardViewProps {
  user: User;
  settings: SchoolSettings;
  onNavigate: (module: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  settings,
  onNavigate,
}) => {
  const metrics = api.getDashboardMetrics();
  const students = api.getStudents();
  const notices = api.getNotices();
  const timetable = api.getTimetable();

  const isParent = user.role === 'PARENT';
  const isStudent = user.role === 'STUDENT';
  const isTeacher = user.role === 'TEACHER';
  const isAccountant = user.role === 'ACCOUNTANT';

  const activeChildId = isStudent
    ? user.studentId
    : isParent
    ? user.activeStudentId || user.studentId
    : undefined;

  const resolvedStudent = activeChildId
    ? api.getStudentById(activeChildId) || students.find((s) => s.id === activeChildId)
    : null;

  const defaultStudent = resolvedStudent || students[0];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
              {user.role.replace('_', ' ')}
            </span>
            <span className="text-xs text-slate-500">
              Academic Session {settings.currentAcademicSession}
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1">
            Welcome back, {user.name}
          </h2>
          <p className="text-xs text-slate-600">
            {settings.schoolName} — Central School Management Portal
          </p>
        </div>

        {/* Quick actions for staff */}
        {!isParent && !isStudent && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="dash-quick-admission"
              onClick={() => onNavigate('students')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>New Admission</span>
            </button>
            <button
              id="dash-quick-attendance"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>Mark Attendance</span>
            </button>
            {(user.role === 'SUPER_ADMIN' || user.role === 'ACCOUNTANT') && (
              <button
                id="dash-quick-fee"
                onClick={() => onNavigate('fees')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                <span>Collect Fee</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Parent / Student Portal Specific View */}
      {(isParent || isStudent) && defaultStudent && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Student Profile Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs md:col-span-2">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-indigo-900 text-white flex items-center justify-center font-bold text-lg">
                  {defaultStudent.name.charAt(0)}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {defaultStudent.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    {defaultStudent.className} - Section {defaultStudent.section} • Roll No: {defaultStudent.rollNumber}
                  </p>
                </div>
              </div>
              <span className="px-2 py-1 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Active Student
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 text-xs">
              <div>
                <span className="text-slate-400 block text-[11px]">Admission No</span>
                <span className="font-semibold text-slate-800">{defaultStudent.admissionNumber}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Registration No</span>
                <span className="font-semibold text-slate-800">{defaultStudent.registrationNumber}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Blood Group</span>
                <span className="font-semibold text-slate-800">{defaultStudent.bloodGroup}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Attendance %</span>
                <span className="font-semibold text-emerald-600">96.4%</span>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
              <button
                onClick={() => onNavigate('documents')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                View ID Card & Report Card
              </button>
              <button
                onClick={() => onNavigate('timetable')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                Class Timetable
              </button>
              <button
                onClick={() => onNavigate('fees')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                Fee Receipt & Dues
              </button>
            </div>
          </div>

          {/* Quick Notice Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Upcoming Examination
              </h4>
              <span className="text-[11px] font-semibold text-blue-600 cursor-pointer" onClick={() => onNavigate('exams')}>View Date Sheet</span>
            </div>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs">
              <div className="flex items-center gap-1.5 text-amber-900 font-bold">
                <Calendar className="w-3.5 h-3.5 text-amber-700" />
                <span>Mid-Term Exams</span>
              </div>
              <p className="text-slate-700 text-xs mt-1">Starts Sept 22, 2026. Hall tickets available in Documents tab.</p>
            </div>

            <div className="mt-4">
              <h5 className="text-xs font-bold text-slate-800 mb-2">Today's Class Schedule</h5>
              <div className="space-y-1.5 text-xs">
                <div className="p-2 rounded bg-slate-50 border border-slate-100 flex justify-between">
                  <span className="font-semibold text-slate-800">Period 1: Mathematics</span>
                  <span className="text-slate-500">08:00 AM</span>
                </div>
                <div className="p-2 rounded bg-slate-50 border border-slate-100 flex justify-between">
                  <span className="font-semibold text-slate-800">Period 2: Science</span>
                  <span className="text-slate-500">08:45 AM</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main KPI Statistics Grid for Admin, Principal, Accountant, Teachers */}
      {!isParent && !isStudent && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {/* Total Students */}
          <div
            onClick={() => onNavigate('students')}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-blue-400 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Total Students</span>
              <GraduationCap className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900">{metrics.totalStudents}</div>
            <p className="text-[11px] text-emerald-600 font-medium mt-1">100% Active in 2026-27</p>
          </div>

          {/* Today's Attendance */}
          <div
            onClick={() => onNavigate('attendance')}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-emerald-400 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Today's Attendance</span>
              <UserCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900">{metrics.attendance.percentage}%</div>
            <p className="text-[11px] text-slate-500 mt-1">
              {metrics.attendance.present} Present • {metrics.attendance.absent} Absent
            </p>
          </div>

          {/* Today's Fee Collection */}
          <div
            onClick={() => onNavigate('fees')}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-emerald-400 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Fee Collection (MTD)</span>
              <CreditCard className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900">
              ₹{(metrics.fees?.monthlyCollection ?? 0).toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Pending: ₹{(metrics.fees?.pendingAmount ?? 0).toLocaleString('en-IN')}
            </p>
          </div>

          {/* Total Faculty & Staff */}
          <div
            onClick={() => onNavigate('teachers')}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-blue-400 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Faculty & Staff</span>
              <Users className="w-4 h-4 text-purple-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900">{metrics.totalStaff}</div>
            <p className="text-[11px] text-slate-500 mt-1">
              {metrics.totalTeachers} Academic Faculty
            </p>
          </div>
        </div>
      )}

      {/* Operational Overview: Hostel, Transport, Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Notices */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Official Notices & Circulars
              </h3>
            </div>
            <button
              onClick={() => onNavigate('communication')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800"
            >
              View all notices
            </button>
          </div>

          <div className="divide-y divide-slate-100 mt-2">
            {notices.map((n) => (
              <div key={n.id} className="py-3 first:pt-2 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-800 leading-snug">
                    {n.title}
                  </h4>
                  {n.isUrgent && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 flex-shrink-0">
                      URGENT
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                  {n.content}
                </p>
                <div className="flex items-center gap-3 mt-1.5 text-[11px] text-slate-400">
                  <span>Issued: {n.publishedDate}</span>
                  <span>•</span>
                  <span>By: {n.publishedBy}</span>
                  <span>•</span>
                  <span className="font-medium text-slate-600">{n.category}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Operational Modules Summary: Hostel & Transport */}
        <div className="space-y-4">
          {/* Hostel Summary Card */}
          <div
            onClick={() => onNavigate('hostel')}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-slate-300 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-stone-700" />
                <span className="text-xs font-bold text-slate-900">Hostel Facility</span>
              </div>
              <span className="text-xs font-semibold text-stone-700">
                {metrics.hostel.occupancyRate}% Occupied
              </span>
            </div>
            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mb-2">
              <div
                className="bg-stone-700 h-full rounded-full"
                style={{ width: `${metrics.hostel.occupancyRate}%` }}
              ></div>
            </div>
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>{metrics.hostel.occupiedBeds} Beds Occupied</span>
              <span>{metrics.hostel.totalBeds - metrics.hostel.occupiedBeds} Available</span>
            </div>
          </div>

          {/* Transport Summary Card */}
          <div
            onClick={() => onNavigate('transport')}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-slate-300 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Bus className="w-4 h-4 text-cyan-700" />
                <span className="text-xs font-bold text-slate-900">Transport Fleet</span>
              </div>
              <span className="text-xs font-semibold text-emerald-700">All Operational</span>
            </div>
            <div className="text-xs text-slate-600">
              {metrics.transport.activeBuses} School Buses active on {metrics.transport.totalRoutes} designated Rohini & Pitampura routes.
            </div>
          </div>

          {/* Quick Support / Board Affiliation Box */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
            <div className="font-bold text-slate-800 mb-1">Campus Information</div>
            <p className="text-[11px] leading-relaxed">
              Affiliation: {settings.affiliationNumber}
              <br />
              Principal: {settings.principalName}
              <br />
              Hours: {settings.schoolTiming.startTime} - {settings.schoolTiming.endTime}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
