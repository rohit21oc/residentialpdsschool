import React, { useState, useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  DoorOpen,
  Edit2,
  Eye,
  Filter,
  GraduationCap,
  Layers,
  MoreVertical,
  Plus,
  PlusCircle,
  Printer,
  Search,
  Settings2,
  Trash2,
  UserCheck,
  Users,
  Download,
} from 'lucide-react';
import {
  AcademicClass,
  AcademicSection,
  Subject,
  TeacherStaff,
  TimetableSlot,
  TimetablePeriodConfig,
} from '../../types';
import { api } from '../../services/api';
import {
  ClassModal,
  SectionModal,
  SubjectModal,
  TimetableSlotModal,
  PeriodConfigModal,
  DeleteClassModal,
  DeleteSectionModal,
  DeleteSubjectModal,
} from '../academics/ClassSectionModals';
import { GradingSystemModal } from '../academics/GradingSystemModal';

export const AcademicsView: React.FC = () => {
  // Session State
  const schoolSettings = api.getSettings();
  const [selectedSession, setSelectedSession] = useState<string>(
    schoolSettings.currentAcademicSession || '2026-2027'
  );

  // Active View Tab
  const [activeTab, setActiveTab] = useState<'CLASSES' | 'SUBJECTS' | 'TIMETABLE' | 'GRADING'>(
    'CLASSES'
  );

  // Live Collections
  const [classes, setClasses] = useState<AcademicClass[]>(() => api.getClasses());
  const [subjects, setSubjects] = useState<Subject[]>(() => api.getSubjects());
  const [staff, setStaff] = useState<TeacherStaff[]>(() => api.getStaff());
  const [students, setStudents] = useState(() => api.getStudents());
  const [timetableSlots, setTimetableSlots] = useState<TimetableSlot[]>(() => api.getTimetable());
  const [timetableConfig, setTimetableConfig] = useState(() => api.getTimetableConfig());

  // Class Selection in Classes Tab
  const [selectedClassId, setSelectedClassId] = useState<string>(() => classes[0]?.id || '');
  const selectedClass = classes.find((c) => c.id === selectedClassId) || classes[0];

  // Subject Filtering & Search
  const [subjectSearch, setSubjectSearch] = useState('');
  const [subjectTypeFilter, setSubjectTypeFilter] = useState('ALL');

  // Timetable View Mode & Filters
  const [timetableMode, setTimetableMode] = useState<'CLASS' | 'TEACHER'>('CLASS');
  const [ttClassId, setTtClassId] = useState<string>(() => classes[0]?.id || '');
  const [ttSection, setTtSection] = useState<string>('A');
  const [ttTeacherId, setTtTeacherId] = useState<string>(() => staff[0]?.id || '');

  // Modals Visibility & State
  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<AcademicClass | null>(null);

  const [isSectionModalOpen, setIsSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<AcademicSection | null>(null);

  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);

  const [isSlotModalOpen, setIsSlotModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);
  const [slotInitials, setSlotInitials] = useState<{
    day?: string;
    period?: number;
    classId?: string;
    section?: string;
  }>({});

  const [isPeriodConfigOpen, setIsPeriodConfigOpen] = useState(false);
  const [isGradingModalOpen, setIsGradingModalOpen] = useState(false);

  // Safe In-App Delete Modals
  const [isDeleteClassModalOpen, setIsDeleteClassModalOpen] = useState(false);
  const [classToDelete, setClassToDelete] = useState<AcademicClass | null>(null);

  const [isDeleteSectionModalOpen, setIsDeleteSectionModalOpen] = useState(false);
  const [sectionToDelete, setSectionToDelete] = useState<AcademicSection | null>(null);

  const [isDeleteSubjectModalOpen, setIsDeleteSubjectModalOpen] = useState(false);
  const [subjectToDelete, setSubjectToDelete] = useState<Subject | null>(null);

  // Drag and Drop & Alerts for Timetable
  const [draggedSlotId, setDraggedSlotId] = useState<string | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const [timetableFeedback, setTimetableFeedback] = useState<{ type: 'SUCCESS' | 'ERROR'; message: string } | null>(null);

  // Refresh all state from API
  const refreshData = () => {
    setClasses(api.getClasses());
    setSubjects(api.getSubjects());
    setStaff(api.getStaff());
    setStudents(api.getStudents());
    setTimetableSlots(api.getTimetable());
    setTimetableConfig(api.getTimetableConfig());
  };

  // ----------------------------------------------------
  // Class CRUD Handlers
  // ----------------------------------------------------
  const handleOpenAddClass = () => {
    setEditingClass(null);
    setIsClassModalOpen(true);
  };

  const handleOpenEditClass = (cls: AcademicClass) => {
    setEditingClass(cls);
    setIsClassModalOpen(true);
  };

  const handleInitiateDeleteClass = (cls: AcademicClass) => {
    setClassToDelete(cls);
    setIsDeleteClassModalOpen(true);
  };

  const handleClassDeleted = () => {
    refreshData();
    const updated = api.getClasses();
    if (selectedClassId === classToDelete?.id) {
      if (updated.length > 0) {
        setSelectedClassId(updated[0].id);
      } else {
        setSelectedClassId('');
      }
    }
    setClassToDelete(null);
  };

  const handleToggleClassStatus = (cls: AcademicClass) => {
    api.toggleClassStatus(cls.id);
    refreshData();
  };

  // ----------------------------------------------------
  // Section CRUD Handlers
  // ----------------------------------------------------
  const handleOpenAddSection = () => {
    if (!selectedClass) return;
    setEditingSection(null);
    setIsSectionModalOpen(true);
  };

  const handleOpenEditSection = (sec: AcademicSection) => {
    setEditingSection(sec);
    setIsSectionModalOpen(true);
  };

  const handleInitiateDeleteSection = (sec: AcademicSection) => {
    setSectionToDelete(sec);
    setIsDeleteSectionModalOpen(true);
  };

  const handleSectionDeleted = () => {
    refreshData();
    setSectionToDelete(null);
  };

  // ----------------------------------------------------
  // Subject CRUD Handlers
  // ----------------------------------------------------
  const handleOpenAddSubject = () => {
    setEditingSubject(null);
    setIsSubjectModalOpen(true);
  };

  const handleOpenEditSubject = (sub: Subject) => {
    setEditingSubject(sub);
    setIsSubjectModalOpen(true);
  };

  const handleInitiateDeleteSubject = (sub: Subject) => {
    setSubjectToDelete(sub);
    setIsDeleteSubjectModalOpen(true);
  };

  const handleSubjectDeleted = () => {
    refreshData();
    setSubjectToDelete(null);
  };

  // ----------------------------------------------------
  // Timetable Slot Handlers
  // ----------------------------------------------------
  const handleAddSlotAt = (day: string, periodNumber: number) => {
    setEditingSlot(null);
    setSlotInitials({
      day,
      period: periodNumber,
      classId: timetableMode === 'CLASS' ? ttClassId : classes[0]?.id,
      section: timetableMode === 'CLASS' ? ttSection : 'A',
    });
    setIsSlotModalOpen(true);
  };

  const handleEditSlot = (slot: TimetableSlot) => {
    setEditingSlot(slot);
    setSlotInitials({});
    setIsSlotModalOpen(true);
  };

  // Print Timetable Helper
  const handlePrintTimetable = () => {
    window.print();
  };

  // Export Timetable to CSV
  const handleExportTimetableCSV = () => {
    const slotsToExport = activeTimetableGrid;
    if (slotsToExport.length === 0) {
      alert('No timetable slots available to export for the selected filter.');
      return;
    }

    const headers = ['Day', 'Period', 'Start Time', 'End Time', 'Subject', 'Teacher', 'Room', 'Class', 'Section', 'Session'];
    const rows = slotsToExport.map((slot) => [
      `"${slot.dayOfWeek}"`,
      `"${slot.periodNumber}"`,
      `"${slot.startTime}"`,
      `"${slot.endTime}"`,
      `"${slot.subjectName}"`,
      `"${slot.teacherName}"`,
      `"${slot.roomNumber || ''}"`,
      `"${slot.className}"`,
      `"${slot.section}"`,
      `"${slot.academicSession || selectedSession}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const filename =
      timetableMode === 'CLASS'
        ? `Timetable_Grade_${classes.find((c) => c.id === ttClassId)?.name || 'Class'}_Sec_${ttSection}_${selectedSession}.csv`
        : `Timetable_Faculty_${staff.find((s) => s.id === ttTeacherId)?.name || 'Teacher'}_${selectedSession}.csv`;
    link.setAttribute('download', filename.replace(/\s+/g, '_'));
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Drag and drop timetable slot swap/move
  const handleSlotDrop = (targetDay: string, targetPeriod: number, existingSlotInCell?: TimetableSlot) => {
    if (!draggedSlotId) return;

    // Dropping on identical slot
    if (existingSlotInCell && existingSlotInCell.id === draggedSlotId) {
      setDraggedSlotId(null);
      setDragOverCell(null);
      return;
    }

    const draggedSlot = timetableSlots.find((s) => s.id === draggedSlotId);
    if (!draggedSlot) {
      setDraggedSlotId(null);
      setDragOverCell(null);
      return;
    }

    if (existingSlotInCell) {
      // SWAP SLOTS
      const res = api.swapTimetableSlots(draggedSlotId, existingSlotInCell.id);
      if (res.success) {
        refreshData();
        setTimetableFeedback({
          type: 'SUCCESS',
          message: `Swapped "${draggedSlot.subjectName}" with "${existingSlotInCell.subjectName}" successfully.`,
        });
        setTimeout(() => setTimetableFeedback(null), 4000);
      } else {
        setTimetableFeedback({
          type: 'ERROR',
          message: res.error || 'Failed to swap timetable slots due to a clash.',
        });
      }
    } else {
      // MOVE TO EMPTY CELL
      const res = api.moveTimetableSlot(draggedSlotId, targetDay, targetPeriod);
      if (res.success) {
        refreshData();
        setTimetableFeedback({
          type: 'SUCCESS',
          message: `Moved "${draggedSlot.subjectName}" to ${targetDay} (Period ${targetPeriod}) successfully.`,
        });
        setTimeout(() => setTimetableFeedback(null), 4000);
      } else {
        setTimetableFeedback({
          type: 'ERROR',
          message: res.error || 'Cannot move slot: clash detected.',
        });
      }
    }

    setDraggedSlotId(null);
    setDragOverCell(null);
  };

  // Calculate enrolled metrics for current class
  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return students.filter((s) => s.classId === selectedClass.id);
  }, [students, selectedClass]);

  // Filtered Subjects List
  const filteredSubjects = useMemo(() => {
    return subjects.filter((s) => {
      const matchSearch =
        s.name.toLowerCase().includes(subjectSearch.toLowerCase()) ||
        s.code.toLowerCase().includes(subjectSearch.toLowerCase());
      const matchType = subjectTypeFilter === 'ALL' || s.type === subjectTypeFilter;
      return matchSearch && matchType;
    });
  }, [subjects, subjectSearch, subjectTypeFilter]);

  // Timetable Slots Filtered
  const activeTimetableGrid = useMemo(() => {
    return timetableSlots.filter((slot) => {
      if (timetableMode === 'CLASS') {
        return slot.classId === ttClassId && slot.section === ttSection;
      } else {
        return slot.teacherId === ttTeacherId;
      }
    });
  }, [timetableSlots, timetableMode, ttClassId, ttSection, ttTeacherId]);

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Top Banner & Session Filter Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-100 text-blue-700 rounded-xl">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">Academic Structure & Curriculum</h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  Single-School Architecture
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Dynamic management for Classes 1–12, Sections, Subject syllabi, Weekly Timetables, and CBSE grading.
              </p>
            </div>
          </div>
        </div>

        {/* Controls: Session selector & Main Tabs */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Academic Session Filter */}
          <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-[11px] font-bold text-slate-600">Session:</span>
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="bg-transparent text-xs font-bold text-blue-900 focus:outline-none cursor-pointer"
            >
              <option value="2026-2027">2026-2027 (Active)</option>
              <option value="2025-2026">2025-2026 (Archived)</option>
              <option value="2027-2028">2027-2028 (Upcoming)</option>
            </select>
          </div>

          {/* Module Nav Pills */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold">
            <button
              onClick={() => setActiveTab('CLASSES')}
              className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'CLASSES'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Classes & Sections</span>
            </button>
            <button
              onClick={() => setActiveTab('SUBJECTS')}
              className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'SUBJECTS'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Subjects & Curriculum</span>
            </button>
            <button
              onClick={() => setActiveTab('TIMETABLE')}
              className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'TIMETABLE'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Weekly Timetable</span>
            </button>
            <button
              onClick={() => setActiveTab('GRADING')}
              className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'GRADING'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>Grading Scheme</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: CLASSES & SECTIONS */}
      {/* ========================================================================= */}
      {activeTab === 'CLASSES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Class List (Sidebar / Col 4) */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 block">
                  Institutional Grades
                </span>
                <span className="text-[11px] text-slate-400">Classes 1 through 12</span>
              </div>
              <button
                type="button"
                onClick={handleOpenAddClass}
                className="px-2.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Class</span>
              </button>
            </div>

            <div className="space-y-1.5 max-h-[640px] overflow-y-auto pr-1">
              {classes.map((cls) => {
                const count = students.filter((s) => s.classId === cls.id).length;
                const isSelected = selectedClass?.id === cls.id;
                const totalCap = (cls.detailedSections || []).reduce(
                  (acc, s) => acc + (s.maxCapacity || cls.maxCapacity || 40),
                  0
                );

                return (
                  <div
                    key={cls.id}
                    onClick={() => setSelectedClassId(cls.id)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/70 text-blue-950 shadow-xs ring-1 ring-blue-500'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-slate-900">{cls.name}</h4>
                        {cls.status === 'INACTIVE' && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200">
                            Inactive
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {(cls.detailedSections && cls.detailedSections.length > 0)
                          ? cls.detailedSections.length
                          : cls.sections.length}{' '}
                        Sections (
                        {(cls.detailedSections && cls.detailedSections.length > 0)
                          ? cls.detailedSections.map((s) => s.name).join(', ')
                          : cls.sections.join(', ')}
                        )
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <div className="text-xs font-bold text-slate-900">
                          {count}{' '}
                          <span className="text-[10px] text-slate-400 font-normal">
                            / {totalCap || cls.maxCapacity * cls.sections.length}
                          </span>
                        </div>
                        <span className="text-[10px] text-blue-700 font-semibold">Enrolled</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleInitiateDeleteClass(cls);
                        }}
                        className="p-1.5 text-slate-300 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title={`Delete ${cls.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Class Configuration Detail (Col 8) */}
          <div className="lg:col-span-8 space-y-5">
            {selectedClass ? (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
                {/* Header for Selected Class */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-base font-bold text-slate-900">{selectedClass.name}</h3>
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-100 text-blue-800">
                        Numeric Grade {selectedClass.numericOrder}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-bold ${
                          selectedClass.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {selectedClass.status || 'ACTIVE'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Session: <strong className="text-slate-700">{selectedClass.academicSession}</strong> •{' '}
                      Standard Section Limit: <strong>{selectedClass.maxCapacity} students</strong>
                      {selectedClass.description ? ` • ${selectedClass.description}` : ''}
                    </p>
                  </div>

                  {/* Class Level Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleClassStatus(selectedClass)}
                      className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
                    >
                      {selectedClass.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEditClass(selectedClass)}
                      className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit Class</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInitiateDeleteClass(selectedClass)}
                      className="px-2.5 py-1.5 border border-red-200 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Class</span>
                    </button>
                  </div>
                </div>

                {/* Overall Class Capacity Bar */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">Total Grade Enrollment Capacity</span>
                    <span className="font-semibold text-slate-600">
                      {classStudents.length} Students Enrolled across{' '}
                      {selectedClass.detailedSections?.length || selectedClass.sections.length} Sections
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="bg-blue-600 h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          (classStudents.length /
                            (selectedClass.maxCapacity *
                              (selectedClass.detailedSections?.length || selectedClass.sections.length || 1))) *
                            100
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Sections Grid & Teacher Allocations */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Sections & Assigned Class Teachers
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Class teachers manage daily section attendance, diary logs, and report cards.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenAddSection}
                      className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Section</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {(selectedClass.detailedSections || []).map((sec) => {
                      const enrolledInSec = classStudents.filter((s) => s.section === sec.name).length;
                      const cap = sec.maxCapacity || selectedClass.maxCapacity || 40;
                      const teacher = staff.find((t) => t.id === sec.classTeacherId);

                      return (
                        <div
                          key={sec.id}
                          className="p-4 border border-slate-200 rounded-xl bg-slate-50/60 hover:bg-slate-50 transition-colors space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-1 rounded-lg bg-blue-900 text-white font-mono font-bold text-xs">
                                Section {sec.name}
                              </span>
                              {sec.roomNumber && (
                                <span className="text-[11px] text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200 flex items-center gap-1 font-medium">
                                  <DoorOpen className="w-3 h-3 text-slate-400" />
                                  <span>{sec.roomNumber}</span>
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEditSection(sec)}
                                className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200 transition-colors"
                                title="Edit Section"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleInitiateDeleteSection(sec)}
                                className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                                title="Delete Section"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-[11px] text-slate-500 font-medium">Enrollment</span>
                              <span className="font-bold text-slate-800">
                                {enrolledInSec} / {cap} Seats
                              </span>
                            </div>
                            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  enrolledInSec >= cap ? 'bg-amber-500' : 'bg-blue-600'
                                }`}
                                style={{ width: `${Math.min(100, (enrolledInSec / cap) * 100)}%` }}
                              />
                            </div>
                          </div>

                          {/* Class Teacher Badge */}
                          <div className="pt-2.5 border-t border-slate-200/80 text-xs">
                            <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">
                              Designated Class Teacher
                            </span>
                            <div className="flex items-center justify-between mt-1">
                              <div className="flex items-center gap-1.5">
                                <UserCheck className="w-4 h-4 text-emerald-600" />
                                <span className="font-bold text-slate-900">
                                  {teacher ? teacher.name : sec.classTeacherName || 'Unassigned'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleOpenEditSection(sec)}
                                className="text-[10px] text-blue-700 font-bold hover:underline"
                              >
                                {teacher ? 'Change' : 'Assign'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Enrolled Students in Selected Class */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Enrolled Student Registry ({classStudents.length})
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Students currently registered in {selectedClass.name}.
                      </p>
                    </div>
                  </div>

                  {classStudents.length > 0 ? (
                    <div className="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0">
                          <tr>
                            <th className="p-2.5">Adm No</th>
                            <th className="p-2.5">Student Name</th>
                            <th className="p-2.5">Section</th>
                            <th className="p-2.5">Roll No</th>
                            <th className="p-2.5">Parent / Guardian</th>
                            <th className="p-2.5">Contact</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {classStudents.map((stu) => (
                            <tr key={stu.id} className="hover:bg-slate-50/70">
                              <td className="p-2.5 font-mono font-bold text-blue-900">{stu.admissionNumber}</td>
                              <td className="p-2.5 font-bold text-slate-900">{stu.name}</td>
                              <td className="p-2.5">
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-[11px]">
                                  {stu.section}
                                </span>
                              </td>
                              <td className="p-2.5 font-mono">{stu.rollNumber}</td>
                              <td className="p-2.5 text-slate-700">{stu.parentName}</td>
                              <td className="p-2.5 text-slate-600">{stu.parentPhone}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      No students are currently enrolled in {selectedClass.name}. Use the Student Admission desk to admit students.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-12 text-center text-slate-500 bg-white rounded-2xl border border-slate-200">
                Please select or create a class to manage its structure.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: SUBJECTS & CURRICULUM */}
      {/* ========================================================================= */}
      {activeTab === 'SUBJECTS' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
          {/* Header & Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">CBSE Curriculum & Subject Registry</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure subject codes, core vs elective streams, theory/practical breakdown, and class associations.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleOpenAddSubject}
                className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Create Subject</span>
              </button>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search subject by name or code (e.g. Mathematics, ENG-101)..."
                value={subjectSearch}
                onChange={(e) => setSubjectSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={subjectTypeFilter}
                onChange={(e) => setSubjectTypeFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Subject Types</option>
                <option value="CORE">CORE</option>
                <option value="ELECTIVE">ELECTIVE</option>
                <option value="OPTIONAL">OPTIONAL</option>
                <option value="ACTIVITY">ACTIVITY</option>
              </select>
            </div>
          </div>

          {/* Subjects Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3">Subject Code</th>
                  <th className="p-3">Subject Name</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Evaluation Scheme</th>
                  <th className="p-3">Pass Mark</th>
                  <th className="p-3">Credits</th>
                  <th className="p-3">Assigned Classes</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredSubjects.map((sub) => {
                  const assignedClassNames = classes
                    .filter((c) => (sub.classIds || []).includes(c.id))
                    .map((c) => c.name);

                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-bold text-blue-900">{sub.code}</td>
                      <td className="p-3 font-bold text-slate-900">{sub.name}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            sub.type === 'CORE'
                              ? 'bg-blue-100 text-blue-800'
                              : sub.type === 'ELECTIVE'
                              ? 'bg-purple-100 text-purple-800'
                              : sub.type === 'PRACTICAL' || sub.type === 'ACTIVITY'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {sub.type}
                        </span>
                      </td>
                      <td className="p-3 text-slate-700">
                        <span className="font-bold text-slate-900">{sub.maxMarks || 100} Marks</span>{' '}
                        <span className="text-[11px] text-slate-400">
                          ({sub.theoryMarks || 80} Theory + {sub.practicalMarks || 20} Practical)
                        </span>
                      </td>
                      <td className="p-3 font-semibold text-emerald-800">{sub.passMarks || 33} Marks</td>
                      <td className="p-3 font-mono font-bold text-slate-800">{sub.credits || 4}</td>
                      <td className="p-3">
                        <span className="text-slate-600 text-[11px]">
                          {assignedClassNames.length > 0
                            ? assignedClassNames.length === classes.length
                              ? 'All Classes (1 to 12)'
                              : assignedClassNames.join(', ')
                            : 'None'}
                        </span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            sub.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {sub.status || 'ACTIVE'}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditSubject(sub)}
                            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                            title="Edit Subject"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInitiateDeleteSubject(sub)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Delete Subject"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: WEEKLY TIMETABLE */}
      {/* ========================================================================= */}
      {activeTab === 'TIMETABLE' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
          {/* Header & Controls */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">Master Institutional Timetable</h3>
                <span className="text-[11px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full border border-emerald-200">
                  Active Conflict Prevention
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Class and faculty weekly schedules with real-time teacher clash & room clash prevention.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Mode switch */}
              <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setTimetableMode('CLASS')}
                  className={`px-3 py-1.5 rounded-lg transition-colors ${
                    timetableMode === 'CLASS'
                      ? 'bg-white text-blue-900 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Class View
                </button>
                <button
                  type="button"
                  onClick={() => setTimetableMode('TEACHER')}
                  className={`px-3 py-1.5 rounded-lg transition-colors ${
                    timetableMode === 'TEACHER'
                      ? 'bg-white text-blue-900 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Teacher View
                </button>
              </div>

              {/* Period config button */}
              <button
                type="button"
                onClick={() => setIsPeriodConfigOpen(true)}
                className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Period Timings</span>
              </button>

              {/* Export CSV button */}
              <button
                type="button"
                onClick={handleExportTimetableCSV}
                className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
                title="Download Timetable CSV"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Export CSV</span>
              </button>

              {/* Print timetable */}
              <button
                type="button"
                onClick={handlePrintTimetable}
                className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Printer className="w-3.5 h-3.5 text-slate-500" />
                <span>Print</span>
              </button>

              {/* Add slot */}
              <button
                type="button"
                onClick={() => {
                  setEditingSlot(null);
                  setSlotInitials({});
                  setIsSlotModalOpen(true);
                }}
                className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign Slot</span>
              </button>
            </div>
          </div>

          {/* Conflict / Success Alert Banner */}
          {timetableFeedback && (
            <div
              className={`p-3.5 rounded-xl text-xs flex items-center justify-between gap-2 transition-all ${
                timetableFeedback.type === 'SUCCESS'
                  ? 'bg-emerald-50 border border-emerald-300 text-emerald-900 font-semibold'
                  : 'bg-red-50 border border-red-300 text-red-900 font-semibold'
              }`}
            >
              <div className="flex items-center gap-2">
                {timetableFeedback.type === 'SUCCESS' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                )}
                <span>{timetableFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setTimetableFeedback(null)}
                className="text-slate-400 hover:text-slate-600 text-xs px-2 py-0.5 rounded"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Filtering Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
            {timetableMode === 'CLASS' ? (
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-700">Select Grade:</span>
                  <select
                    value={ttClassId}
                    onChange={(e) => {
                      setTtClassId(e.target.value);
                      const cls = classes.find((c) => c.id === e.target.value);
                      if (cls?.sections?.length) setTtSection(cls.sections[0]);
                    }}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white text-blue-900"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-700">Section:</span>
                  <select
                    value={ttSection}
                    onChange={(e) => setTtSection(e.target.value)}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white text-blue-900"
                  >
                    {((classes.find((c) => c.id === ttClassId)?.sections) || ['A', 'B']).map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <span className="font-bold text-slate-700">Select Faculty / Teacher:</span>
                <select
                  value={ttTeacherId}
                  onChange={(e) => setTtTeacherId(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white text-blue-900"
                >
                  {staff.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.designation || 'Teacher'}) • {t.department}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="text-[11px] text-slate-500 font-medium">
              Click on any cell to assign or edit period schedule
            </div>
          </div>

          {/* Interactive Timetable Grid */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden overflow-x-auto shadow-2xs">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="p-3 text-left w-28 uppercase tracking-wider text-[11px] border-r border-slate-200">
                    Day / Period
                  </th>
                  {(timetableConfig.periods || []).map((p) => (
                    <th
                      key={p.periodNumber}
                      className={`p-3 text-center border-r border-slate-200 last:border-r-0 min-w-[130px] ${
                        p.isBreak ? 'bg-amber-50 text-amber-900' : ''
                      }`}
                    >
                      <span className="font-bold text-slate-900 block">{p.name}</span>
                      <span className="text-[10px] text-slate-400 font-normal block font-mono">
                        {p.startTime} - {p.endTime}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {(timetableConfig.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']).map(
                  (day) => (
                    <tr key={day} className="hover:bg-slate-50/50">
                      <td className="p-3 font-bold text-slate-900 border-r border-slate-200 bg-slate-50/60">
                        {day}
                      </td>

                      {(timetableConfig.periods || []).map((p) => {
                        if (p.isBreak) {
                          return (
                            <td
                              key={p.periodNumber}
                              className="p-2 text-center border-r border-slate-200 last:border-r-0 bg-amber-50/40"
                            >
                              <span className="text-[10px] font-bold text-amber-800 uppercase tracking-widest">
                                {p.breakType || 'RECESS'}
                              </span>
                            </td>
                          );
                        }

                        // Find slot
                        const slot = activeTimetableGrid.find(
                          (s) => s.dayOfWeek === day && s.periodNumber === p.periodNumber
                        );
                        const cellKey = `${day}-${p.periodNumber}`;
                        const isCellDragOver = dragOverCell === cellKey;

                        return (
                          <td
                            key={p.periodNumber}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (dragOverCell !== cellKey) setDragOverCell(cellKey);
                            }}
                            onDragLeave={() => {
                              if (dragOverCell === cellKey) setDragOverCell(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              handleSlotDrop(day, p.periodNumber, slot);
                            }}
                            onClick={() => (slot ? handleEditSlot(slot) : handleAddSlotAt(day, p.periodNumber))}
                            className={`p-2 border-r border-slate-200 last:border-r-0 cursor-pointer transition-all relative group ${
                              isCellDragOver
                                ? 'bg-blue-100/70 ring-2 ring-inset ring-blue-500'
                                : 'hover:bg-blue-50/40'
                            }`}
                          >
                            {slot ? (
                              <div
                                draggable={true}
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  setDraggedSlotId(slot.id);
                                  e.dataTransfer.setData('text/plain', slot.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => {
                                  setDraggedSlotId(null);
                                  setDragOverCell(null);
                                }}
                                className={`p-2.5 rounded-xl border text-left shadow-2xs space-y-1 transition-all select-none ${
                                  draggedSlotId === slot.id
                                    ? 'opacity-40 border-blue-400 bg-blue-100/50 scale-95 cursor-grabbing'
                                    : 'bg-blue-50/80 border-blue-200/90 hover:border-blue-400 hover:shadow-xs cursor-grab'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-blue-950 text-xs truncate block">
                                    {slot.subjectName}
                                  </span>
                                  <span className="text-[9px] font-mono font-semibold text-blue-700 bg-white px-1.5 py-0.5 rounded border border-blue-200">
                                    {slot.roomNumber || 'R-101'}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600 truncate flex items-center gap-1">
                                  <UserCheck className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span>{timetableMode === 'CLASS' ? slot.teacherName : `${slot.className}-${slot.section}`}</span>
                                </div>
                              </div>
                            ) : (
                              <div className="h-14 rounded-xl border border-dashed border-slate-200 flex items-center justify-center text-slate-300 group-hover:border-blue-400 group-hover:text-blue-500 transition-colors">
                                <Plus className="w-4 h-4" />
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: GRADING SYSTEM */}
      {/* ========================================================================= */}
      {activeTab === 'GRADING' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">CBSE Continuous Comprehensive Evaluation (CCE)</h3>
                <span className="text-[11px] font-bold px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full">
                  9-Point Standard
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Evaluation thresholds used to compute report cards, GPA, remarks, and promotional status.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsGradingModalOpen(true)}
              className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <Settings2 className="w-4 h-4" />
              <span>Configure Grading Criteria</span>
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3">Grade</th>
                  <th className="p-3">Percentage Range</th>
                  <th className="p-3">Grade Point</th>
                  <th className="p-3">Institutional Remark</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {api.getGradingSystem().map((g) => (
                  <tr key={g.grade} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-black text-sm text-blue-900">{g.grade}</td>
                    <td className="p-3 font-semibold text-slate-800">
                      {g.minPercentage}% — {g.maxPercentage}%
                    </td>
                    <td className="p-3 font-mono font-bold text-slate-900">{g.gradePoint}</td>
                    <td className="p-3 text-slate-700">{g.description || 'Satisfactory'}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          g.status === 'PASS'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {g.status === 'PASS' ? 'PASSING' : 'NEEDS IMPROVEMENT'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODALS */}
      {/* ========================================================================= */}
      <ClassModal
        isOpen={isClassModalOpen}
        onClose={() => setIsClassModalOpen(false)}
        onSaved={() => refreshData()}
        onDelete={handleInitiateDeleteClass}
        editingClass={editingClass}
        currentSession={selectedSession}
      />

      {selectedClass && (
        <SectionModal
          isOpen={isSectionModalOpen}
          onClose={() => setIsSectionModalOpen(false)}
          onSaved={() => refreshData()}
          classObj={selectedClass}
          editingSection={editingSection}
          staffList={staff}
        />
      )}

      <SubjectModal
        isOpen={isSubjectModalOpen}
        onClose={() => setIsSubjectModalOpen(false)}
        onSaved={() => refreshData()}
        editingSubject={editingSubject}
        classes={classes}
        currentSession={selectedSession}
      />

      <TimetableSlotModal
        isOpen={isSlotModalOpen}
        onClose={() => setIsSlotModalOpen(false)}
        onSaved={() => refreshData()}
        editingSlot={editingSlot}
        classes={classes}
        staffList={staff}
        subjects={subjects}
        initialClassId={slotInitials.classId || (timetableMode === 'CLASS' ? ttClassId : undefined)}
        initialSection={slotInitials.section || (timetableMode === 'CLASS' ? ttSection : undefined)}
        initialDay={slotInitials.day}
        initialPeriod={slotInitials.period}
        periods={timetableConfig.periods || []}
        currentSession={selectedSession}
      />

      <PeriodConfigModal
        isOpen={isPeriodConfigOpen}
        onClose={() => setIsPeriodConfigOpen(false)}
        onSaved={() => refreshData()}
        initialPeriods={timetableConfig.periods || []}
        initialDays={timetableConfig.workingDays || []}
        schoolTiming={timetableConfig.schoolTiming || { startTime: '08:00 AM', endTime: '02:00 PM' }}
      />

      <GradingSystemModal
        isOpen={isGradingModalOpen}
        onClose={() => setIsGradingModalOpen(false)}
        onSaved={() => refreshData()}
      />

      {/* Safe In-App Deletion Modals */}
      <DeleteClassModal
        isOpen={isDeleteClassModalOpen}
        onClose={() => {
          setIsDeleteClassModalOpen(false);
          setClassToDelete(null);
        }}
        onDeleted={handleClassDeleted}
        classToDelete={classToDelete}
        classes={classes}
        enrolledStudentsCount={
          classToDelete
            ? students.filter((s) => s.classId === classToDelete.id).length
            : 0
        }
      />

      <DeleteSectionModal
        isOpen={isDeleteSectionModalOpen}
        onClose={() => {
          setIsDeleteSectionModalOpen(false);
          setSectionToDelete(null);
        }}
        onDeleted={handleSectionDeleted}
        parentClass={selectedClass}
        sectionToDelete={sectionToDelete}
        enrolledStudentsCount={
          selectedClass && sectionToDelete
            ? students.filter(
                (s) =>
                  s.classId === selectedClass.id &&
                  s.section === sectionToDelete.name
              ).length
            : 0
        }
      />

      <DeleteSubjectModal
        isOpen={isDeleteSubjectModalOpen}
        onClose={() => {
          setIsDeleteSubjectModalOpen(false);
          setSubjectToDelete(null);
        }}
        onDeleted={handleSubjectDeleted}
        subjectToDelete={subjectToDelete}
      />
    </div>
  );
};
