import React, { useState, useMemo } from 'react';
import {
  Search,
  User,
  Filter,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Bus,
  Home,
  CreditCard,
  Building,
  GraduationCap,
  Sparkles,
} from 'lucide-react';
import { Student, FeeLedgerEntry, SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';

interface StudentFeeSearchPanelProps {
  onSelectStudent: (studentId: string) => void;
  settings: SchoolSettings;
}

export const StudentFeeSearchPanel: React.FC<StudentFeeSearchPanelProps> = ({
  onSelectStudent,
  settings,
}) => {
  const students = api.getStudents();
  const classes = api.getClasses();
  const allLedgers = api.getFeeLedgersSync();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('ALL');
  const [duesFilter, setDuesFilter] = useState<'ALL' | 'PENDING' | 'PAID'>('ALL');

  // Compute pending balance per student from real MongoDB ledger data
  const studentBalances = useMemo(() => {
    const balances: Record<string, { totalBilled: number; totalPaid: number; pending: number }> =
      {};

    allLedgers.forEach((l) => {
      if (!balances[l.studentId]) {
        balances[l.studentId] = { totalBilled: 0, totalPaid: 0, pending: 0 };
      }
      const billed = Number(l.total ?? l.amount ?? 0);
      const paid = Number(l.paidAmount ?? 0);
      const pend = Number(l.pendingAmount ?? Math.max(0, billed - paid));

      balances[l.studentId].totalBilled += billed;
      balances[l.studentId].totalPaid += paid;
      balances[l.studentId].pending += pend;
    });

    return balances;
  }, [allLedgers]);

  // Overall statistics
  const stats = useMemo(() => {
    let totalPending = 0;
    let studentsWithDues = 0;

    students.forEach((s) => {
      const bal = studentBalances[s.id]?.pending || 0;
      if (bal > 0) {
        totalPending += bal;
        studentsWithDues++;
      }
    });

    return {
      totalStudents: students.length,
      studentsWithDues,
      fullyPaidStudents: students.length - studentsWithDues,
      totalPendingAmount: totalPending,
    };
  }, [students, studentBalances]);

  // Filtered Students
  const filteredStudents = useMemo(() => {
    return students.filter((student) => {
      if (!student) return false;
      // Dues filter
      const bal = (student.id && studentBalances[student.id]?.pending) || 0;
      if (duesFilter === 'PENDING' && bal <= 0) return false;
      if (duesFilter === 'PAID' && bal > 0) return false;

      // Class filter
      if (selectedClassId !== 'ALL' && student.classId !== selectedClassId) return false;

      // Search query filter (Name, Admission No, Registration No)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = student.name ? student.name.toLowerCase().includes(q) : false;
        const matchesAdm = student.admissionNumber ? student.admissionNumber.toLowerCase().includes(q) : false;
        const matchesReg = student.registrationNumber
          ? student.registrationNumber.toLowerCase().includes(q)
          : false;
        const matchesMobile = student.mobile ? student.mobile.includes(q) : false;
        const matchesParent = student.fatherName
          ? student.fatherName.toLowerCase().includes(q)
          : student.parentName
          ? student.parentName.toLowerCase().includes(q)
          : false;

        if (!matchesName && !matchesAdm && !matchesReg && !matchesMobile && !matchesParent) {
          return false;
        }
      }

      return true;
    });
  }, [students, searchQuery, selectedClassId, duesFilter, studentBalances]);

  return (
    <div className="space-y-4">
      {/* Compact Search Header */}
      <div className="bg-white px-4 py-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
            <CreditCard className="w-4 h-4" />
          </div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight">
            Search Student Fee Profile
          </h2>
        </div>

        {/* Compact Search Input */}
        <div className="relative flex-1 sm:max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            id="input-student-fee-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by student name, admission no, reg no, mobile..."
            className="w-full pl-9 pr-8 py-2 bg-slate-50 hover:bg-slate-100/60 focus:bg-white text-slate-900 border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 focus:outline-hidden transition-colors"
            autoFocus
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2 text-[11px] text-slate-400 hover:text-slate-700 font-bold px-1 py-0.5 rounded"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Total Enrolled Students
          </span>
          <p className="text-lg font-black text-slate-900 mt-0.5 font-mono">
            {stats.totalStudents}
          </p>
          <span className="text-[10px] text-slate-400 block">Active student base</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Total Outstanding Dues
          </span>
          <p className="text-lg font-black text-rose-700 mt-0.5 font-mono">
            ₹{stats.totalPendingAmount.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-rose-600 block">Net receivables across school</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Students With Dues
          </span>
          <p className="text-lg font-black text-amber-700 mt-0.5 font-mono">
            {stats.studentsWithDues}
          </p>
          <span className="text-[10px] text-amber-600 block">Pending fee settlement</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Fully Cleared Students
          </span>
          <p className="text-lg font-black text-emerald-700 mt-0.5 font-mono">
            {stats.fullyPaidStudents}
          </p>
          <span className="text-[10px] text-emerald-600 block">Zero outstanding dues</span>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs text-xs">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="font-bold text-slate-700">Filter By:</span>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
          >
            <option value="ALL">All Classes ({classes.length})</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                Class {cls.name}
              </option>
            ))}
          </select>
        </div>

        {/* Dues Filter Chips */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg font-semibold">
          <button
            onClick={() => setDuesFilter('ALL')}
            className={`px-3 py-1 rounded-md transition-colors ${
              duesFilter === 'ALL'
                ? 'bg-white text-slate-900 shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({students.length})
          </button>
          <button
            onClick={() => setDuesFilter('PENDING')}
            className={`px-3 py-1 rounded-md transition-colors ${
              duesFilter === 'PENDING'
                ? 'bg-rose-700 text-white shadow-2xs font-bold'
                : 'text-slate-600 hover:text-rose-700'
            }`}
          >
            With Dues ({stats.studentsWithDues})
          </button>
          <button
            onClick={() => setDuesFilter('PAID')}
            className={`px-3 py-1 rounded-md transition-colors ${
              duesFilter === 'PAID'
                ? 'bg-emerald-700 text-white shadow-2xs font-bold'
                : 'text-slate-600 hover:text-emerald-700'
            }`}
          >
            Fully Paid ({stats.fullyPaidStudents})
          </button>
        </div>
      </div>

      {/* Student Results in Table Rows */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-3.5">Student Details</th>
                <th className="py-3 px-3">Admission No</th>
                <th className="py-3 px-3">Class & Sec</th>
                <th className="py-3 px-3">Facilities</th>
                <th className="py-3 px-3">Parent Contact</th>
                <th className="py-3 px-3 text-right">Total Billed</th>
                <th className="py-3 px-3 text-right">Paid</th>
                <th className="py-3 px-3 text-right">Outstanding Dues</th>
                <th className="py-3 px-3.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500">
                    <Search className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="font-bold text-slate-700 text-sm">No Matching Students Found</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Try adjusting your search terms or clearing the class and dues filters.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  const bal = studentBalances[student.id];
                  const pending = bal?.pending || 0;
                  const totalBilled = bal?.totalBilled || 0;
                  const totalPaid = bal?.totalPaid || 0;

                  return (
                    <tr
                      key={student.id}
                      onClick={() => onSelectStudent(student.id)}
                      className="hover:bg-emerald-50/40 transition-colors cursor-pointer group"
                    >
                      {/* Student Details */}
                      <td className="py-2.5 px-3.5">
                        <div className="flex items-center gap-2.5">
                          {(() => {
                            const photoKey =
                              student.photo ||
                              student.photoFileKey ||
                              (student as any)?.avatar ||
                              (student as any)?.profilePhoto;
                            const photoUrl = photoKey ? fileUploadService.getFileUrl(photoKey) : '';
                            return (
                              <div className="relative w-8 h-8 shrink-0">
                                {photoUrl ? (
                                  <img
                                    src={photoUrl}
                                    alt={student.name}
                                    className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      (e.target as HTMLElement).style.display = 'none';
                                      const fallback = (e.target as HTMLElement).nextElementSibling;
                                      if (fallback) (fallback as HTMLElement).style.display = 'flex';
                                    }}
                                  />
                                ) : null}
                                <div
                                  style={{ display: photoUrl ? 'none' : 'flex' }}
                                  className="w-8 h-8 rounded-lg bg-emerald-700 text-white items-center justify-center font-bold text-xs shrink-0 shadow-2xs"
                                >
                                  {student.name ? student.name.substring(0, 2).toUpperCase() : 'ST'}
                                </div>
                              </div>
                            );
                          })()}
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 group-hover:text-emerald-700 transition-colors truncate">
                              {student.name}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {student.fatherName ? `Father: ${student.fatherName}` : student.parentName || '—'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Admission No */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                          {student.admissionNumber}
                        </span>
                        {student.registrationNumber && (
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                            Reg: {student.registrationNumber}
                          </div>
                        )}
                      </td>

                      {/* Class & Section */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-700">
                        Class {student.className}
                        {student.section ? ` (${student.section})` : ''}
                      </td>

                      {/* Facilities */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 text-[11px]">
                          {student.transportRequired && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold border border-amber-200"
                              title={`Bus: ${student.transportStopName || 'Enrolled'}`}
                            >
                              <Bus className="w-3 h-3 text-amber-600" />
                              <span>Bus</span>
                            </span>
                          )}
                          {student.hostelRequired && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 font-semibold border border-blue-200"
                              title={`Hostel: Room ${student.hostelRoomId || 'Assigned'}`}
                            >
                              <Home className="w-3 h-3 text-blue-600" />
                              <span>Hostel</span>
                            </span>
                          )}
                          {!student.transportRequired && !student.hostelRequired && (
                            <span className="text-slate-400 text-[11px]">Day Scholar</span>
                          )}
                        </div>
                      </td>

                      {/* Contact */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                        {student.mobile || student.parentPhone || '—'}
                      </td>

                      {/* Total Billed */}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                        ₹{totalBilled.toLocaleString('en-IN')}
                      </td>

                      {/* Paid */}
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-semibold whitespace-nowrap">
                        ₹{totalPaid.toLocaleString('en-IN')}
                      </td>

                      {/* Outstanding Dues */}
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {pending > 0 ? (
                          <span className="font-mono font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 text-xs">
                            ₹{pending.toLocaleString('en-IN')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Cleared
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectStudent(student.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-[11px] font-bold shadow-2xs transition-colors"
                        >
                          <span>View Profile</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer / Counter */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong>{filteredStudents.length}</strong> of <strong>{students.length}</strong> students
          </span>
          <span className="text-[11px] text-slate-400">Click any row to open student fee ledger</span>
        </div>
      </div>
    </div>
  );
};
