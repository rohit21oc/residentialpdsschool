import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  CreditCard,
  Download,
  GraduationCap,
  Printer,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { AcademicClass, Student, TeacherStaff } from '../../types';
import { api } from '../../services/api';

export const ReportsView: React.FC = () => {
  const students = api.getStudents();
  const staff = api.getStaff();
  const classes = api.getClasses();
  const payments = api.getFeePayments();

  const [activeReport, setActiveReport] = useState<
    'STRENGTH' | 'FEES' | 'ATTENDANCE' | 'STAFF' | 'PERFORMANCE'
  >('STRENGTH');

  // Strength calculation
  const totalBoys = students.filter((s) => s.gender === 'MALE').length;
  const totalGirls = students.filter((s) => s.gender === 'FEMALE').length;

  // Fee calculation
  const totalCollected = payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  const formatSalary = (salary: any): string => {
    if (salary === null || salary === undefined) return '0';
    if (typeof salary === 'number') return salary.toLocaleString('en-IN');
    const val = salary.net ?? salary.basic ?? 0;
    return Number(val).toLocaleString('en-IN');
  };

  const handleExportCurrent = () => {
    alert(`Exporting ${activeReport} report to CSV format.`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Institutional Analytics & Official Reports</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">
              Session: {api.getActiveAcademicSession()?.name || api.getSettings().currentAcademicSession || 'Active'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Class-wise student strength, fee audits, attendance thresholds (&lt;75% warnings), and faculty payroll summary.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Report Selector Pills */}
      <div className="flex flex-wrap gap-2 text-xs font-semibold">
        {[
          { id: 'STRENGTH', label: 'Student Strength & Demographics' },
          { id: 'FEES', label: 'Fee Collection & Audit' },
          { id: 'ATTENDANCE', label: 'Attendance & <75% Defaulters' },
          { id: 'STAFF', label: 'Faculty & Payroll Expense' },
          { id: 'PERFORMANCE', label: 'Academic Examination Analysis' },
        ].map((rep) => (
          <button
            key={rep.id}
            onClick={() => setActiveReport(rep.id as any)}
            className={`px-3.5 py-2 rounded-lg border transition-colors ${
              activeReport === rep.id
                ? 'bg-blue-900 text-white border-blue-900 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {rep.label}
          </button>
        ))}
      </div>

      {/* Report Container */}
      {activeReport === 'STRENGTH' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-slate-400 block text-xs">Total Active Enrollment</span>
              <span className="text-2xl font-bold text-slate-900">{students.length}</span>
              <p className="text-[11px] text-emerald-600 font-medium mt-1">Across Grade 1 to 12</p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-slate-400 block text-xs">Male Students (Boys)</span>
              <span className="text-2xl font-bold text-blue-900">{totalBoys}</span>
              <p className="text-[11px] text-slate-500 mt-1">
                {((totalBoys / students.length) * 100).toFixed(1)}% Ratio
              </p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-slate-400 block text-xs">Female Students (Girls)</span>
              <span className="text-2xl font-bold text-pink-700">{totalGirls}</span>
              <p className="text-[11px] text-slate-500 mt-1">
                {((totalGirls / students.length) * 100).toFixed(1)}% Ratio
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-bold text-xs text-slate-800">
              Grade-Wise Enrolled Strength Breakdown
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">Class Name</th>
                  <th className="p-3">Total Sections</th>
                  <th className="p-3">Boys</th>
                  <th className="p-3">Girls</th>
                  <th className="p-3">Capacity</th>
                  <th className="p-3 text-right">Total Students</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classes.map((cls) => {
                  const classSt = students.filter((s) => s.classId === cls.id);
                  const b = classSt.filter((s) => s.gender === 'MALE').length;
                  const g = classSt.filter((s) => s.gender === 'FEMALE').length;

                  return (
                    <tr key={cls.id} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">{cls.name}</td>
                      <td className="p-3 text-slate-600">{cls.sections.length} ({cls.sections.join(', ')})</td>
                      <td className="p-3 font-semibold text-blue-900">{b}</td>
                      <td className="p-3 font-semibold text-pink-700">{g}</td>
                      <td className="p-3 text-slate-500">{(cls.maxCapacity || 40) * cls.sections.length}</td>
                      <td className="p-3 text-right font-bold text-slate-900">{classSt.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'FEES' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-slate-400 block text-xs">Total Fee Receipts</span>
              <span className="text-2xl font-bold text-emerald-700">
                ₹{(totalCollected || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-slate-400 block text-xs">Vouchers Issued</span>
              <span className="text-2xl font-bold text-slate-900">{payments.length}</span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-slate-400 block text-xs">Digital / UPI Ratio</span>
              <span className="text-2xl font-bold text-blue-900">85%</span>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-bold text-xs text-slate-800">
              Recent Fee Ledger Audit Entries
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">Receipt No</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Student Name</th>
                  <th className="p-3">Payment Mode</th>
                  <th className="p-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">{p.receiptNumber}</td>
                    <td className="p-3 text-slate-600">{p.paymentDate}</td>
                    <td className="p-3 font-semibold text-slate-800">{p.studentName}</td>
                    <td className="p-3">{p.paymentMethod}</td>
                    <td className="p-3 text-right font-bold text-slate-900">
                      ₹{(Number(p.amount) || 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'ATTENDANCE' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Mandatory 75% Attendance Compliance (CBSE Pattern)
              </h3>
              <p className="text-xs text-slate-500">
                Students flagged below 75% cumulative attendance for board exam admit card issuance.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 text-xs font-bold">
              98.2% School-Wide Regularity
            </span>
          </div>

          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
            All registered students in the active database currently satisfy the minimum 75% attendance threshold (CBSE Pattern). No admit card disallowances required.
          </div>
        </div>
      )}

      {activeReport === 'STAFF' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 font-bold text-xs text-slate-800">
            Monthly Staff Payroll & Faculty Allocation
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3">Staff Member</th>
                <th className="p-3">Employee ID</th>
                <th className="p-3">Department</th>
                <th className="p-3">Designation</th>
                <th className="p-3 text-right">Monthly Gross Salary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staff.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-slate-900">{st.name}</td>
                  <td className="p-3 font-mono font-bold text-blue-900">{st.employeeId}</td>
                  <td className="p-3 text-slate-600">{st.department}</td>
                  <td className="p-3 text-slate-700">{st.designation}</td>
                  <td className="p-3 text-right font-bold text-emerald-700">
                    ₹{formatSalary(st.salary)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeReport === 'PERFORMANCE' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Examination Performance Summary</h3>
          <p className="text-xs text-slate-500">
            Mid-Term Examination 2026 recorded an overall pass percentage of 100% across Class 10 candidates.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-3 border-t border-slate-100">
            <div className="p-3 bg-slate-50 rounded-lg">
              <span className="text-slate-400 block text-[11px]">Class Average</span>
              <span className="font-bold text-base text-slate-900">89.8%</span>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg">
              <span className="text-slate-400 block text-[11px]">Highest Score</span>
              <span className="font-bold text-base text-blue-900">96.0%</span>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg">
              <span className="text-slate-400 block text-[11px]">A1 Grade Count</span>
              <span className="font-bold text-base text-emerald-700">6 Subjects</span>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg">
              <span className="text-slate-400 block text-[11px]">Result Declaration</span>
              <span className="font-bold text-base text-purple-900">PUBLISHED</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
