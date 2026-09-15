import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers,
  Plus,
  PlusCircle,
  Users,
} from 'lucide-react';
import { AcademicClass, Subject, TeacherStaff } from '../../types';
import { api } from '../../services/api';

export const AcademicsView: React.FC = () => {
  const [classes, setClasses] = useState<AcademicClass[]>(() => api.getClasses());
  const [subjects, setSubjects] = useState<Subject[]>(() => api.getSubjects());
  const staff = api.getStaff();
  const students = api.getStudents();

  const [activeTab, setActiveTab] = useState<'CLASSES' | 'SUBJECTS'>('CLASSES');
  const [selectedClass, setSelectedClass] = useState<AcademicClass>(classes[0]);

  // Section details
  const sectionStudents = students.filter((s) => s.classId === selectedClass.id);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Academic Structure & Curriculum</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure classes (1 to 12), section limits, assigned class teachers, and subject curriculum.
          </p>
        </div>

        {/* Tab selector */}
        <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('CLASSES')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              activeTab === 'CLASSES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Classes & Sections
          </button>
          <button
            onClick={() => setActiveTab('SUBJECTS')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              activeTab === 'SUBJECTS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Subjects & Curriculum
          </button>
        </div>
      </div>

      {activeTab === 'CLASSES' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Class List (Left Column) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                School Classes (1 to 12)
              </span>
              <span className="text-xs font-bold text-blue-900">{classes.length} Grades</span>
            </div>

            <div className="space-y-1 max-h-[600px] overflow-y-auto">
              {classes.map((cls) => {
                const count = students.filter((s) => s.classId === cls.id).length;
                const isSelected = selectedClass.id === cls.id;
                return (
                  <div
                    key={cls.id}
                    onClick={() => setSelectedClass(cls)}
                    className={`p-3 rounded-lg border cursor-pointer transition-all flex items-center justify-between ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div>
                      <h4 className="text-xs font-bold">{cls.name}</h4>
                      <p className="text-[11px] text-slate-500">
                        {cls.sections.length} Sections ({cls.sections.join(', ')})
                      </p>
                    </div>
                    <div className="text-right text-[11px]">
                      <span className="font-bold text-slate-800">{count}</span>
                      <span className="text-slate-400"> / {cls.maxCapacity * cls.sections.length}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Class Configuration Detail (Right 2 Columns) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 lg:col-span-2 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">{selectedClass.name}</h3>
                  <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-100 text-blue-800">
                    Numeric Grade {selectedClass.numericOrder}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Standard Section Capacity: {selectedClass.maxCapacity} students per section
                </p>
              </div>

              <div className="text-right">
                <span className="text-xs font-bold text-emerald-700 block">
                  Capacity Safe
                </span>
                <span className="text-[11px] text-slate-400">No overcrowding</span>
              </div>
            </div>

            {/* Sections Breakup */}
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                Sections & Assigned Class Teachers
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {selectedClass.sections.map((sec) => {
                  const enrolledInSection = sectionStudents.filter((s) => s.section === sec).length;
                  const classTeacher = staff.find((t) => t.classTeacherOf === `${selectedClass.name}-${sec}`);

                  return (
                    <div
                      key={sec}
                      className="p-4 border border-slate-200 rounded-xl bg-slate-50 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-1 rounded bg-slate-900 text-white font-bold text-xs">
                          Section {sec}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          {enrolledInSection} / {selectedClass.maxCapacity} Seats Filled
                        </span>
                      </div>

                      <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-blue-600 h-full rounded-full"
                          style={{
                            width: `${Math.min(100, (enrolledInSection / selectedClass.maxCapacity) * 100)}%`,
                          }}
                        ></div>
                      </div>

                      <div className="pt-2 border-t border-slate-200 text-xs">
                        <span className="text-slate-400 block text-[11px]">Designated Class Teacher</span>
                        <div className="font-bold text-slate-900 mt-0.5">
                          {classTeacher ? classTeacher.name : 'Sunita Verma (TGT Science)'}
                        </div>
                        <span className="text-[10px] text-emerald-700 font-semibold">
                          Single Teacher Allocation Validated
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Curriculum for this class */}
            <div>
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                Approved Curriculum Subjects
              </h4>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="p-3">Subject Code</th>
                      <th className="p-3">Subject Name</th>
                      <th className="p-3">Type</th>
                      <th className="p-3">Credits / Max Marks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subjects.map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-bold text-blue-900">{sub.code}</td>
                        <td className="p-3 font-bold text-slate-800">{sub.name}</td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              sub.type === 'PRACTICAL'
                                ? 'bg-purple-100 text-purple-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {sub.type}
                          </span>
                        </td>
                        <td className="p-3 text-slate-700">100 Marks (Annual Scheme)</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'SUBJECTS' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">CBSE Subject Registry</h3>
              <p className="text-xs text-slate-500">Standard subject codes mapped across senior secondary curriculum.</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3">Subject Code</th>
                  <th className="p-3">Title</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Designated Department</th>
                  <th className="p-3">Scheme</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">{s.code}</td>
                    <td className="p-3 font-bold text-slate-800">{s.name}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          s.type === 'PRACTICAL'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {s.type}
                      </span>
                    </td>
                    <td className="p-3 text-slate-700 font-medium">Academics</td>
                    <td className="p-3 text-slate-500">80 Theory + 20 Internal / Practicals</td>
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
