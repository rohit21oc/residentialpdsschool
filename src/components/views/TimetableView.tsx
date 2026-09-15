import React, { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Filter,
  PlusCircle,
  ShieldCheck,
} from 'lucide-react';
import { AcademicClass, TimetableSlot } from '../../types';
import { api } from '../../services/api';

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const;
const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];

const PERIOD_TIMES: Record<number, string> = {
  1: '08:00 - 08:45 AM',
  2: '08:45 - 09:30 AM',
  3: '09:30 - 10:15 AM',
  4: '10:15 - 11:00 AM',
  5: '11:30 - 12:15 PM',
  6: '12:15 - 01:00 PM',
  7: '01:00 - 01:45 PM',
  8: '01:45 - 02:15 PM',
};

export const TimetableView: React.FC = () => {
  const [timetable, setTimetable] = useState<TimetableSlot[]>(() => api.getTimetable());
  const classes = api.getClasses();
  const staff = api.getStaff();
  const subjects = api.getSubjects();

  const [selectedClassId, setSelectedClassId] = useState<string>('c-10');
  const [selectedSection, setSelectedSection] = useState<string>('A');

  // Conflict tester modal state
  const [isSlotModalOpen, setIsSlotModalOpen] = useState(false);
  const [slotDay, setSlotDay] = useState<typeof DAYS[number]>('MONDAY');
  const [slotPeriod, setSlotPeriod] = useState(1);
  const [slotTeacherId, setSlotTeacherId] = useState(staff[0]?.id || '');
  const [slotSubjectId, setSlotSubjectId] = useState(subjects[0]?.id || '');
  const [slotRoom, setSlotRoom] = useState('Room 204');
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);

  const selectedClass = classes.find((c) => c.id === selectedClassId) || classes[0];

  // Filter slots for active class & section
  const currentSlots = timetable.filter(
    (t) => t.classId === selectedClassId && t.section === selectedSection
  );

  const handleCheckAndSaveSlot = (e: React.FormEvent) => {
    e.preventDefault();
    const teacher = staff.find((st) => st.id === slotTeacherId);
    const subject = subjects.find((sb) => sb.id === slotSubjectId);

    // Run conflict prevention check via API
    const conflict = api.checkTimetableConflict(
      slotTeacherId,
      slotDay,
      slotPeriod,
      selectedClassId,
      selectedSection
    );

    if (conflict.hasConflict) {
      setConflictWarning(conflict.message || 'Timetable conflict detected!');
      return;
    }

    // Save slot
    api.addTimetableSlot({
      classId: selectedClassId,
      className: selectedClass.name,
      section: selectedSection,
      dayOfWeek: slotDay,
      periodNumber: slotPeriod,
      startTime: PERIOD_TIMES[slotPeriod].split(' - ')[0],
      endTime: PERIOD_TIMES[slotPeriod].split(' - ')[1],
      subjectId: slotSubjectId,
      subjectName: subject?.name || 'Subject',
      teacherId: slotTeacherId,
      teacherName: teacher?.name || 'Faculty',
      roomNumber: slotRoom,
    });

    setTimetable(api.getTimetable());
    setIsSlotModalOpen(false);
    setConflictWarning(null);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Weekly Master Timetable</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Conflict Guard Active</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Strict algorithmic conflict prevention prevents teachers or rooms from double-booking.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setConflictWarning(null);
              setIsSlotModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Schedule Slot</span>
          </button>
        </div>
      </div>

      {/* Class & Section Filter Selector */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-3">
          <span className="font-bold text-slate-700">Class:</span>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-semibold"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <span className="font-bold text-slate-700 ml-2">Section:</span>
          <div className="flex rounded-lg border border-slate-200 p-0.5 bg-slate-100">
            {selectedClass.sections.map((sec) => (
              <button
                key={sec}
                onClick={() => setSelectedSection(sec)}
                className={`px-3 py-1 rounded-md font-bold transition-colors ${
                  selectedSection === sec ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Sec {sec}
              </button>
            ))}
          </div>
        </div>

        <div className="text-slate-500 font-medium text-[11px]">
          Showing schedule for: <strong className="text-slate-900">{selectedClass.name} - Section {selectedSection}</strong>
        </div>
      </div>

      {/* Timetable Grid View */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white border-b border-slate-800">
                <th className="p-3 w-32 font-bold border-r border-slate-800">Day / Period</th>
                {PERIODS.map((p) => (
                  <th key={p} className="p-3 text-center border-r border-slate-800 last:border-r-0">
                    <div className="font-bold">Period {p}</div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      {PERIOD_TIMES[p]}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {DAYS.map((day) => (
                <tr key={day} className="hover:bg-slate-50/50">
                  <td className="p-3 font-bold text-slate-800 bg-slate-50 border-r border-slate-200">
                    {day}
                  </td>
                  {PERIODS.map((period) => {
                    const slot = currentSlots.find(
                      (s) => s.dayOfWeek === day && s.periodNumber === period
                    );
                    const isRecess = period === 4;

                    return (
                      <td
                        key={period}
                        className="p-2 border-r border-slate-200 align-top min-w-[120px] max-w-[140px]"
                      >
                        {slot ? (
                          <div className="p-2 bg-blue-50 border border-blue-200 rounded-lg shadow-2xs space-y-1">
                            <div className="font-bold text-blue-900 leading-tight">
                              {slot.subjectName}
                            </div>
                            <div className="text-[11px] text-slate-600 truncate">
                              {slot.teacherName}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {slot.roomNumber}
                            </div>
                          </div>
                        ) : (
                          <div className="h-16 flex items-center justify-center text-slate-300 text-[11px] border border-dashed border-slate-200 rounded-lg">
                            {isRecess ? 'Break / Recess' : 'Free Period'}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Schedule Slot Modal with Conflict Protection */}
      {isSlotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Schedule Timetable Period</h3>
                <p className="text-xs text-slate-500">
                  Target: {selectedClass.name} - Section {selectedSection}
                </p>
              </div>
              <button
                onClick={() => setIsSlotModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {conflictWarning && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold">Conflict Prevention Block:</strong>
                  <span>{conflictWarning}</span>
                </div>
              </div>
            )}

            <form onSubmit={handleCheckAndSaveSlot} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Day of Week</label>
                  <select
                    value={slotDay}
                    onChange={(e) => {
                      setSlotDay(e.target.value as any);
                      setConflictWarning(null);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Period Number</label>
                  <select
                    value={slotPeriod}
                    onChange={(e) => {
                      setSlotPeriod(Number(e.target.value));
                      setConflictWarning(null);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  >
                    {PERIODS.map((p) => (
                      <option key={p} value={p}>
                        Period {p} ({PERIOD_TIMES[p]})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Subject</label>
                <select
                  value={slotSubjectId}
                  onChange={(e) => setSlotSubjectId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.code} - {sub.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assigned Teacher</label>
                <select
                  value={slotTeacherId}
                  onChange={(e) => {
                    setSlotTeacherId(e.target.value);
                    setConflictWarning(null);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  {staff.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.employeeId} - {st.designation})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Classroom / Laboratory</label>
                <input
                  type="text"
                  value={slotRoom}
                  onChange={(e) => setSlotRoom(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsSlotModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold shadow-xs"
                >
                  Validate & Assign Slot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
