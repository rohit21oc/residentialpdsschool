import React, { useState } from 'react';
import {
  AlertCircle,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Filter,
  Megaphone,
  Save,
  Send,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { AcademicClass, AttendanceRecord, StaffAttendanceRecord, Student } from '../../types';
import { api } from '../../services/api';
import { useRealtimeListener } from '../../hooks/useRealtime';

export const AttendanceView: React.FC = () => {
  const classes = api.getClasses();
  const staff = api.getStaff();
  const [activeTab, setActiveTab] = useState<'STUDENT' | 'STAFF'>('STUDENT');

  const [selectedClassId, setSelectedClassId] = useState<string>('c-10');
  const [selectedSection, setSelectedSection] = useState<string>('A');
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().substring(0, 10)
  );
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Live real-time sync for attendance records & students
  useRealtimeListener(['ATTENDANCE', 'STAFF_ATTENDANCE', 'STUDENT', 'SESSION'], () => {
    setRefreshTrigger((prev) => prev + 1);
  });

  // Student list for selected class
  const classStudents = api
    .getStudents()
    .filter((s) => s.classId === selectedClassId && s.section === selectedSection);

  // Local state for attendance register
  const [studentStatusMap, setStudentStatusMap] = useState<
    Record<string, 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'EXCUSED'>
  >(() => {
    const map: Record<string, 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'EXCUSED'> = {};
    classStudents.forEach((st, idx) => {
      // Seed default
      map[st.id] = idx === 1 ? 'ABSENT' : 'PRESENT';
    });
    return map;
  });

  const [staffStatusMap, setStaffStatusMap] = useState<
    Record<string, 'PRESENT' | 'ABSENT' | 'ON_LEAVE' | 'HALF_DAY'>
  >(() => {
    const map: Record<string, 'PRESENT' | 'ABSENT' | 'ON_LEAVE' | 'HALF_DAY'> = {};
    staff.forEach((st) => {
      map[st.id] = 'PRESENT';
    });
    return map;
  });

  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  const handleMarkAllPresent = () => {
    const nextMap = { ...studentStatusMap };
    classStudents.forEach((st) => {
      nextMap[st.id] = 'PRESENT';
    });
    setStudentStatusMap(nextMap);
  };

  const handleSaveStudentAttendance = () => {
    const records = classStudents.map((st) => ({
      studentId: st.id,
      studentName: st.name,
      classId: st.classId,
      section: st.section,
      date: selectedDate,
      status: studentStatusMap[st.id] || 'PRESENT',
      markedBy: 'Sunita Verma (Class Teacher)',
    }));

    api.saveAttendance(records);
    setSaveSuccessMsg(`Attendance register for ${selectedDate} committed successfully!`);
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  const handleSendAbsenteeSms = () => {
    const absentees = classStudents.filter((st) => studentStatusMap[st.id] === 'ABSENT');
    if (absentees.length === 0) {
      alert('No students marked absent today.');
      return;
    }
    alert(
      `SMS Notifications sent to parents of ${absentees.length} absent students: ${absentees.map((a) => a.name).join(', ')}`
    );
  };

  // Metrics
  const presentCount = classStudents.filter(
    (s) => studentStatusMap[s.id] === 'PRESENT' || studentStatusMap[s.id] === 'LATE'
  ).length;
  const absentCount = classStudents.filter((s) => studentStatusMap[s.id] === 'ABSENT').length;
  const percentage = classStudents.length > 0 ? ((presentCount / classStudents.length) * 100).toFixed(1) : '100';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Daily Attendance Registers</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">
              Session: {api.getActiveAcademicSession()?.name || api.getSettings().currentAcademicSession || 'Active'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Record student daily rosters, biometric logs, staff punches, and automated parent SMS notifications.
          </p>
        </div>

        {/* Tab Selector */}
        <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('STUDENT')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              activeTab === 'STUDENT'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Student Register
          </button>
          <button
            onClick={() => setActiveTab('STAFF')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              activeTab === 'STAFF'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Staff & Biometrics
          </button>
        </div>
      </div>

      {saveSuccessMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {activeTab === 'STUDENT' ? (
        <div className="space-y-4">
          {/* Controls Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-0.5">Date</label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-0.5">Class</label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-0.5">Section</label>
                <select
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  <option value="A">Section A</option>
                  <option value="B">Section B</option>
                  <option value="C">Section C</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleMarkAllPresent}
                className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg font-semibold text-slate-700"
              >
                Mark All Present
              </button>
              <button
                onClick={handleSendAbsenteeSms}
                className="px-3 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-lg font-semibold flex items-center gap-1.5"
                title="Broadcast SMS to Parents of Absent Students"
              >
                <Megaphone className="w-3.5 h-3.5 text-amber-700" />
                <span>Notify Absentees ({absentCount})</span>
              </button>
              <button
                onClick={handleSaveStudentAttendance}
                className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold shadow-xs flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Register</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <span className="text-slate-400 block text-[11px]">Enrolled in Section</span>
              <span className="text-lg font-bold text-slate-900">{classStudents.length} Students</span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <span className="text-slate-400 block text-[11px]">Present Today</span>
              <span className="text-lg font-bold text-emerald-700">
                {presentCount} ({percentage}%)
              </span>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <span className="text-slate-400 block text-[11px]">Absent Students</span>
              <span className="text-lg font-bold text-red-700">{absentCount} Absent</span>
            </div>
          </div>

          {/* Student Register Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3 w-16 text-center">Roll No</th>
                  <th className="p-3">Student Name</th>
                  <th className="p-3">Admission No</th>
                  <th className="p-3">Parent Phone</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-right">Toggle Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classStudents.map((st) => {
                  const currentStatus = studentStatusMap[st.id] || 'PRESENT';

                  return (
                    <tr key={st.id} className="hover:bg-slate-50">
                      <td className="p-3 text-center font-bold text-slate-900">
                        {st.rollNumber}
                      </td>
                      <td className="p-3 font-semibold text-slate-900">
                        {st.name}
                      </td>
                      <td className="p-3 font-mono text-slate-600">
                        {st.admissionNumber}
                      </td>
                      <td className="p-3 font-medium text-slate-600">
                        {st.parentPhone}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            currentStatus === 'PRESENT'
                              ? 'bg-emerald-100 text-emerald-800'
                              : currentStatus === 'ABSENT'
                              ? 'bg-red-100 text-red-800'
                              : currentStatus === 'LATE'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {currentStatus}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                          {(['PRESENT', 'ABSENT', 'LATE'] as const).map((stt) => (
                            <button
                              key={stt}
                              onClick={() =>
                                setStudentStatusMap({
                                  ...studentStatusMap,
                                  [st.id]: stt,
                                })
                              }
                              className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                                currentStatus === stt
                                  ? stt === 'PRESENT'
                                    ? 'bg-emerald-600 text-white'
                                    : stt === 'ABSENT'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-amber-600 text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {stt === 'PRESENT' ? 'P' : stt === 'ABSENT' ? 'A' : 'L'}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Staff Biometrics */
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Staff Biometric Attendance Register ({selectedDate})
                </h3>
                <p className="text-xs text-slate-500">
                  Real-time optical fingerprint and RFID punch log simulation.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 text-xs font-bold">
                {staff.length} Active Staff Checked-In
              </span>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3">Employee ID</th>
                  <th className="p-3">Staff Name</th>
                  <th className="p-3">Department</th>
                  <th className="p-3">In-Time</th>
                  <th className="p-3">Out-Time</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">{st.employeeId}</td>
                    <td className="p-3 font-bold text-slate-800">{st.name}</td>
                    <td className="p-3 text-slate-600">{st.department}</td>
                    <td className="p-3 font-mono text-slate-700">07:38 AM</td>
                    <td className="p-3 font-mono text-slate-500">--:-- PM</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        PUNCHED IN
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
