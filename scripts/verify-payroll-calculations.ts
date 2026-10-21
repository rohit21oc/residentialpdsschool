/**
 * Offline unit checks for the salary calculation (server/services/payrollService.ts).
 * Expected values are worked out independently from the documented school rules:
 *   daily rate = monthly / 30; late = 25% of a day per late day; unpaid absence = 1 day per day;
 *   approved paid leave, holidays, Sundays and unmarked days are not deducted.
 *
 * Usage: npx tsx scripts/verify-payroll-calculations.ts
 */
import { calculateStaffSalaryForMonth, getConfiguredMonthlySalary } from '../server/services/payrollService.ts';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
const r2 = (n: number) => Math.round(n * 100) / 100;

const base = { id: 's1', employeeId: 'PDS9001', name: 'Test Teacher', status: 'ACTIVE', joiningDate: '2026-01-01', monthlySalary: 30000 };
const att = (date: string, status: string, extra: any = {}) => ({ id: `${date}-${status}`, date, staffId: 's1', employeeId: 'PDS9001', status, ...extra });
const leave = (start: string, end: string, status: string, leaveType = 'CASUAL', extra: any = {}) => ({
  id: `${start}-${status}-${leaveType}`, staffId: 's1', employeeId: 'PDS9001', startDate: start, endDate: end, status, leaveType, ...extra,
});
const run = (opts: { staff?: any; attendance?: any[]; leaves?: any[]; holidays?: any[]; month?: number }) =>
  calculateStaffSalaryForMonth({
    staff: opts.staff || base,
    year: 2026,
    monthIndex: opts.month || 9,
    attendanceRecords: (opts.attendance || []) as any,
    leaves: (opts.leaves || []) as any,
    holidays: (opts.holidays || []) as any,
  });

// September 2026: 30 days, Sundays on 6, 13, 20, 27.
{
  const r = run({});
  check('No attendance marked → full salary, no deductions', r?.netSalary === 30000 && r?.totalDeductions === 0, `net ${r?.netSalary}`);
}
{
  const r = run({ attendance: [att('2026-09-01', 'LATE'), att('2026-09-02', 'LATE'), att('2026-09-03', 'LATE')] });
  check('3 late days → 3 × 25% of 1,000 = 750', r?.lateDeduction === 750 && r?.netSalary === 29250, `late ${r?.lateDeduction}`);
}
{
  const r = run({ attendance: [att('2026-09-01', 'ABSENT'), att('2026-09-02', 'HALF_DAY')] });
  check('Absent + half day → 1.5 days = 1,500', r?.unpaidLeaveDeduction === 1500, `${r?.unpaidLeaveDeduction}`);
}
{
  const r = run({ attendance: [att('2026-09-05', 'PRESENT')], leaves: [leave('2026-09-05', '2026-09-05', 'REJECTED')] });
  check('Rejected leave on a day the person worked → no deduction', r?.totalDeductions === 0, `${r?.totalDeductions}`);
}
{
  const r = run({ attendance: [att('2026-09-05', 'ABSENT')], leaves: [leave('2026-09-05', '2026-09-05', 'REJECTED')] });
  check('Rejected leave and marked absent → 1 day deducted (because of the absence)', r?.unpaidLeaveDeduction === 1000, `${r?.unpaidLeaveDeduction}`);
}
{
  const r = run({ leaves: [leave('2026-09-07', '2026-09-08', 'PENDING', 'LWP')] });
  check('Pending unpaid-leave application alone → no deduction', r?.totalDeductions === 0, `${r?.totalDeductions}`);
}
{
  const r = run({ leaves: [leave('2026-09-07', '2026-09-08', 'APPROVED', 'LWP')] });
  check('Approved unpaid leave (2 working days) → 2,000', r?.unpaidLeaveDeduction === 2000, `${r?.unpaidLeaveDeduction}`);
}
{
  const r = run({ attendance: [att('2026-09-07', 'PRESENT')], leaves: [leave('2026-09-07', '2026-09-07', 'APPROVED', 'LWP')] });
  check('Approved unpaid leave but the person worked that day → no deduction', r?.totalDeductions === 0, `${r?.totalDeductions}`);
}
{
  const r = run({ attendance: [att('2026-09-09', 'LEAVE')], leaves: [leave('2026-09-09', '2026-09-09', 'APPROVED', 'CASUAL')] });
  check('Approved paid leave → not deducted', r?.totalDeductions === 0 && r?.approvedPaidLeaveDays === 1, `${r?.totalDeductions}`);
}
{
  const r = run({ attendance: [att('2026-09-09', 'LEAVE')] });
  check('On leave without an approved leave → 1 day deducted', r?.unpaidLeaveDeduction === 1000, `${r?.unpaidLeaveDeduction}`);
}
{
  const r = run({ attendance: [att('2026-09-06', 'ABSENT')] });
  check('Absent marked on a Sunday → not deducted', r?.totalDeductions === 0, `${r?.totalDeductions}`);
}
{
  const r = run({ attendance: [att('2026-09-10', 'ABSENT')], holidays: [{ id: 'h', date: '2026-09-10', endDate: '2026-09-10', name: 'Holiday' }] });
  check('Absent marked on a holiday → not deducted', r?.totalDeductions === 0, `${r?.totalDeductions}`);
}
{
  const r = run({ attendance: [att('2026-09-11', 'ABSENT'), { ...att('2026-09-11', 'ABSENT'), id: 'dup' }] });
  check('Duplicate attendance records for one day → counted once', r?.unpaidLeaveDeduction === 1000, `${r?.unpaidLeaveDeduction}`);
}
{
  const r = run({ staff: { ...base, monthlySalary: 35000 }, attendance: [att('2026-09-01', 'LATE'), att('2026-09-02', 'LATE'), att('2026-09-03', 'LATE')] });
  const expected = r2((35000 / 30) * 0.25 * 3);
  check('Rupee amounts are rounded to 2 decimals (35,000, 3 late)', r?.lateDeduction === expected && r?.netSalary === r2(35000 - expected), `${r?.lateDeduction} vs ${expected}`);
}
{
  const r = run({ staff: { ...base, monthlySalary: undefined, salary: undefined } });
  check('No configured salary → no payroll record (nothing assumed)', r === null && getConfiguredMonthlySalary({}) === 0);
}
{
  const r = run({ staff: { ...base, joiningDate: '2026-10-05' } });
  check('Joined after the month ended → no payroll record', r === null);
}
{
  const r = run({ staff: { ...base, status: 'INACTIVE' } });
  check('Inactive staff with no attendance in the month → no payroll record', r === null);
}
{
  const r = run({ staff: { ...base, status: 'RESIGNED' }, attendance: [att('2026-09-01', 'PRESENT')] });
  check('Resigned staff with attendance in the month → record is generated', !!r);
}
{
  const r = run({ attendance: [att('2026-09-01', 'ABSENT')], staff: { ...base, monthlySalary: 30000 } });
  check('Gross equals the configured monthly salary', r?.grossSalary === 30000 && r?.dailySalary === 1000);
  check('Record is PENDING when generated', r?.paymentStatus === 'PENDING');
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll payroll calculation checks passed.');
process.exit(failures ? 1 : 0);
