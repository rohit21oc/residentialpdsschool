import React, { useState, useMemo, useEffect, useDeferredValue } from 'react';
import { Pager, loadPageSize, savePageSize } from '../common/Pager';
import { Search, X } from 'lucide-react';
import { Student, FeeLedgerEntry, SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { classLabel, inr } from './feeFormat';
import { buildFeeScope, ledgerFigures, ledgerInCurrentSession, scopedOutstanding } from '../../utils/feeOutstanding';

interface StudentFeeSearchPanelProps {
  onSelectStudent: (studentId: string) => void;
  settings: SchoolSettings;
  /** Changes when the fee data was reloaded (re-reads students and bills). */
  dataVersion?: number;
}

export const StudentFeeSearchPanel: React.FC<StudentFeeSearchPanelProps> = ({
  onSelectStudent,
  settings,
  dataVersion,
}) => {
  // These api calls build new arrays every time; read them once per data reload, not on every
  // keystroke (with thousands of bills each letter typed recomputed every balance).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const students = useMemo(() => api.getStudents(), [dataVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const classes = useMemo(() => api.getClasses(), [dataVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allLedgers = useMemo(() => api.getFeeLedgersSync(), [dataVersion]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('ALL');
  const [duesFilter, setDuesFilter] = useState<'ALL' | 'PENDING' | 'PAID'>('ALL');

  // Same session the Dashboard and Reports use for the Outstanding figure.
  const currentSession = api.getActiveAcademicSession()?.name || settings.currentAcademicSession || '2026-2027';

  // Pending balance per student: current-session bills, one rule per bill (src/utils/feeOutstanding.ts):
  // waived / cancelled bills are zero, so the rows add up to the Outstanding card.
  const studentBalances = useMemo(() => {
    const balances: Record<string, { totalBilled: number; totalPaid: number; pending: number }> = {};
    allLedgers.forEach((l) => {
      if (!l.studentId || !ledgerInCurrentSession(l.academicSession, currentSession)) return;
      if (!balances[l.studentId]) {
        balances[l.studentId] = { totalBilled: 0, totalPaid: 0, pending: 0 };
      }
      const f = ledgerFigures(l);
      balances[l.studentId].totalBilled += f.billed;
      balances[l.studentId].totalPaid += f.paid;
      balances[l.studentId].pending += f.pending;
    });
    return balances;
  }, [allLedgers, currentSession]);

  // Overall statistics: ACTIVE students of the current session, exactly like the Dashboard card and Reports.
  const stats = useMemo(() => {
    const scope = buildFeeScope(students, currentSession);
    const out = scopedOutstanding(allLedgers, scope);
    const totalStudents = scope.ready ? scope.activeStudentIds.size : students.length;
    return {
      totalStudents,
      studentsWithDues: out.studentsWithDues,
      fullyPaidStudents: Math.max(0, totalStudents - out.studentsWithDues),
      totalPendingAmount: out.total,
    };
  }, [students, allLedgers, currentSession]);

  // Filtered Students
  const deferredQuery = useDeferredValue(searchQuery);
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
      if (deferredQuery.trim()) {
        const q = deferredQuery.toLowerCase().trim();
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
  }, [students, deferredQuery, selectedClassId, duesFilter, studentBalances]);
  const [pageSize, setPageSize] = useState(() => loadPageSize('fee_students_page_size'));
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [deferredQuery, selectedClassId, duesFilter]);
  const pageStudents = useMemo(() => {
    const p = Math.min(page, Math.max(1, Math.ceil(filteredStudents.length / pageSize)));
    return filteredStudents.slice((p - 1) * pageSize, p * pageSize);
  }, [filteredStudents, page, pageSize]);

  const chip = (active: boolean) =>
    `h-9 px-3 rounded-md text-sm transition-colors ${active ? 'bg-white text-slate-900 font-semibold shadow-sm' : 'text-slate-600 hover:text-slate-900'}`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SummaryCard label="Students" value={String(stats.totalStudents)} />
        <SummaryCard label="Outstanding" value={inr(stats.totalPendingAmount)} tone={stats.totalPendingAmount > 0 ? 'danger' : undefined} />
        <SummaryCard label="With dues" value={String(stats.studentsWithDues)} />
        <SummaryCard label="Fully paid" value={String(stats.fullyPaidStudents)} />
      </div>

      <div className="bg-white rounded-xl border border-slate-200">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              id="input-student-fee-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, admission no., registration no. or mobile"
              aria-label="Search students"
              className="w-full h-10 pl-9 pr-9 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            )}
          </div>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            aria-label="Class"
            className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
          >
            <option value="ALL">All classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {classLabel(cls.name)}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Dues filter">
            <button type="button" onClick={() => setDuesFilter('ALL')} className={chip(duesFilter === 'ALL')}>
              All ({students.length})
            </button>
            <button type="button" onClick={() => setDuesFilter('PENDING')} className={chip(duesFilter === 'PENDING')}>
              With dues ({stats.studentsWithDues})
            </button>
            <button type="button" onClick={() => setDuesFilter('PAID')} className={chip(duesFilter === 'PAID')}>
              Paid ({stats.fullyPaidStudents})
            </button>
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-600">
            {students.length === 0 ? 'No students have been admitted yet.' : 'No student matches this search or filter.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">Class</th>
                  <th className="px-4 py-3 font-medium">Parent</th>
                  <th className="px-4 py-3 font-medium text-right">Billed</th>
                  <th className="px-4 py-3 font-medium text-right">Paid</th>
                  <th className="px-4 py-3 font-medium text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageStudents.map((student) => {
                  const bal = studentBalances[student.id];
                  const pending = bal?.pending || 0;
                  const photoKey = student.photo || student.photoFileKey || (student as any)?.avatar;
                  const photoUrl = photoKey ? fileUploadService.getFileUrl(photoKey) : '';
                  const facilities = [student.transportRequired && 'Bus', student.hostelRequired && 'Hostel'].filter(Boolean).join(' · ');
                  return (
                    <tr
                      key={student.id}
                      onClick={() => onSelectStudent(student.id)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={student.name} url={photoUrl} />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectStudent(student.id);
                              }}
                              className="font-medium text-slate-900 hover:text-emerald-700 hover:underline text-left"
                            >
                              {student.name}
                            </button>
                            <span className="block text-xs text-slate-500">
                              Adm. no. {student.admissionNumber}
                              {facilities ? ` · ${facilities}` : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{classLabel(student.className, student.section)}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {student.fatherName || student.parentName || ''}
                        <span className="block text-xs text-slate-500">{student.fatherMobile || student.parentPhone || student.mobile || ''}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">{inr(bal?.totalBilled || 0)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">{inr(bal?.totalPaid || 0)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {pending > 0 ? (
                          <span className="font-semibold tabular-nums text-rose-700">{inr(pending)}</span>
                        ) : (
                          <span className="text-emerald-700">Paid up</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager
          total={filteredStudents.length}
          page={page}
          pageSize={pageSize}
          noun="students"
          onPage={setPage}
          onPageSize={(n) => {
            setPageSize(n);
            setPage(1);
            savePageSize('fee_students_page_size', n);
          }}
        />
      </div>
    </div>
  );
};

const SummaryCard: React.FC<{ label: string; value: string; tone?: 'danger' }> = ({ label, value, tone }) => (
  <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
    <p className="text-sm text-slate-600">{label}</p>
    <p className={`text-xl font-semibold tabular-nums ${tone === 'danger' ? 'text-rose-700' : 'text-slate-900'}`}>{value}</p>
  </div>
);

const Avatar: React.FC<{ name: string; url: string }> = ({ name, url }) => {
  const [failed, setFailed] = useState(false);
  if (url && !failed) {
    return <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} referrerPolicy="no-referrer" className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0" />;
  }
  return (
    <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center text-xs font-semibold shrink-0">
      {(name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
    </div>
  );
};
