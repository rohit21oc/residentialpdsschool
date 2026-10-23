import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  CreditCard,
  Download,
  Filter,
  Layers,
  PlusCircle,
  Printer,
  Receipt,
  Search,
} from 'lucide-react';
import { FeePayment, FeeStructure, SchoolSettings, Student, UserRole, User } from '../../types';
import { api } from '../../services/api';
import { PrintableReceiptModal } from '../modals/PrintableReceiptModal';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { ClassFeeConfigPanel } from '../fees/ClassFeeConfigPanel';
import { MonthlyFeeLedgerPanel } from '../fees/MonthlyFeeLedgerPanel';
import { StudentFeeProfile } from '../fees/StudentFeeProfile';
import { StudentFeeSearchPanel } from '../fees/StudentFeeSearchPanel';
import { ParentFeesView } from '../parent/ParentFeesView';

interface FeesViewProps {
  userRole: UserRole;
  currentUser?: User;
  settings: SchoolSettings;
  initialTab?: 'STUDENT_LEDGER' | 'LEDGER' | 'CONFIG' | 'TRANSACTIONS' | 'STRUCTURES' | 'DEFAULTERS';
  onTabChange?: (tab: 'STUDENT_LEDGER' | 'LEDGER' | 'CONFIG' | 'TRANSACTIONS' | 'STRUCTURES' | 'DEFAULTERS') => void;
}

export const FeesView: React.FC<FeesViewProps> = ({
  userRole,
  currentUser,
  settings,
  initialTab = 'STUDENT_LEDGER',
  onTabChange,
}) => {
  // Parents pay for their child, students for themselves; the server allows only their own bills.
  if (userRole === 'PARENT' || userRole === 'STUDENT') {
    return (
      <ParentFeesView
        currentUser={currentUser}
        settings={settings}
      />
    );
  }
  const [payments, setPayments] = useState<FeePayment[]>(() => api.getFeePayments());
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>(() =>
    api.getFeeStructures()
  );
  const students = api.getStudents();
  const classes = api.getClasses();

  // Live real-time sync for fee payments & structures
  useRealtimeListener(['FEE_PAYMENT', 'FEE_STRUCTURE', 'STUDENT', 'SESSION', 'FEE_LEDGER'], () => {
    setPayments([...api.getFeePayments()]);
    setFeeStructures([...api.getFeeStructures()]);
  });

  const [activeTab, setActiveTab] = useState<
    'STUDENT_LEDGER' | 'LEDGER' | 'CONFIG' | 'TRANSACTIONS' | 'STRUCTURES' | 'DEFAULTERS'
  >(() => initialTab || 'STUDENT_LEDGER');

  React.useEffect(() => {
    if (initialTab && initialTab !== activeTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const handleTabChange = (tab: 'STUDENT_LEDGER' | 'LEDGER' | 'CONFIG' | 'TRANSACTIONS' | 'STRUCTURES' | 'DEFAULTERS') => {
    setActiveTab(tab);
    if (onTabChange) {
      onTabChange(tab);
    }
  };

  const [selectedStudentForProfile, setSelectedStudentForProfile] = useState<string | null>(null);

  // Collect Fee Modal State
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id || '');
  const [selectedFeeType, setSelectedFeeType] = useState('Tuition Fee (Q2)');
  const [paymentAmount, setPaymentAmount] = useState<number>(18500);
  const [paymentMode, setPaymentMode] = useState<
    'CASH' | 'ONLINE_UPI' | 'BANK_TRANSFER' | 'CHEQUE'
  >('ONLINE_UPI');
  const [transactionRef, setTransactionRef] = useState('UPI/2026/899120');

  // Printable Receipt State
  const [receiptToPrint, setReceiptToPrint] = useState<FeePayment | null>(null);

  const totalCollected = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const handleCollectFeeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === selectedStudentId);
    if (!st) return;

    const newPayment = api.collectFee({
      studentId: st.id,
      studentName: st.name,
      amount: Number(paymentAmount),
      paymentMethod: paymentMode,
      transactionReference: transactionRef,
      feeType: selectedFeeType,
      collectedBy: 'Vikram Sethi (Accountant)',
    });

    setPayments(api.getFeePayments());
    setIsCollectModalOpen(false);
    setReceiptToPrint(newPayment);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Fee Management & Accounts</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
              Total MTD: ₹{(totalCollected || 0).toLocaleString('en-IN')}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Collect school fees, generate numbered receipts, view fee heads, and track defaulters.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {userRole !== 'STUDENT' && (
            <button
              id="btn-collect-fee"
              onClick={() => setIsCollectModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Collect Fee & Issue Receipt</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 text-xs font-semibold text-slate-600 overflow-x-auto">
        <button
          id="tab-student-fee-profile"
          onClick={() => handleTabChange('STUDENT_LEDGER')}
          className={`py-2.5 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'STUDENT_LEDGER'
              ? 'border-emerald-600 text-emerald-800 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Student Fee Profile & Ledger
        </button>
        <button
          id="tab-monthly-ledger"
          onClick={() => handleTabChange('LEDGER')}
          className={`py-2.5 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'LEDGER'
              ? 'border-emerald-600 text-emerald-800 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          All Invoices & Monthly Ledger
        </button>
        <button
          id="tab-fee-configurations"
          onClick={() => handleTabChange('CONFIG')}
          className={`py-2.5 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'CONFIG'
              ? 'border-emerald-600 text-emerald-800 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Fee Setup & Dynamic Configuration
        </button>
        <button
          id="tab-payment-transactions"
          onClick={() => handleTabChange('TRANSACTIONS')}
          className={`py-2.5 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'TRANSACTIONS'
              ? 'border-emerald-600 text-emerald-800 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Payment Transactions ({payments.length})
        </button>
        <button
          id="tab-fee-structures"
          onClick={() => handleTabChange('STRUCTURES')}
          className={`py-2.5 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'STRUCTURES'
              ? 'border-emerald-600 text-emerald-800 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Fee Schedules
        </button>
        <button
          id="tab-fee-defaulters"
          onClick={() => handleTabChange('DEFAULTERS')}
          className={`py-2.5 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'DEFAULTERS'
              ? 'border-emerald-600 text-emerald-800 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Outstanding Dues
        </button>
      </div>

      {activeTab === 'STUDENT_LEDGER' && (
        selectedStudentForProfile ? (
          <StudentFeeProfile
            studentId={selectedStudentForProfile}
            onBack={() => setSelectedStudentForProfile(null)}
            onSelectStudent={(newId) => setSelectedStudentForProfile(newId)}
            settings={settings}
          />
        ) : (
          <StudentFeeSearchPanel
            onSelectStudent={(id) => setSelectedStudentForProfile(id)}
            settings={settings}
          />
        )
      )}

      {activeTab === 'LEDGER' && (
        <MonthlyFeeLedgerPanel
          onOpenReceipt={(payment) => setReceiptToPrint(payment)}
          classes={classes}
          onSelectStudent={(sId) => {
            setSelectedStudentForProfile(sId);
            setActiveTab('STUDENT_LEDGER');
          }}
        />
      )}

      {activeTab === 'CONFIG' && <ClassFeeConfigPanel />}

      {activeTab === 'TRANSACTIONS' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3">Receipt No</th>
                  <th className="p-3">Student Name</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Fee Head</th>
                  <th className="p-3">Mode</th>
                  <th className="p-3">Reference</th>
                  <th className="p-3 text-right">Amount (₹)</th>
                  <th className="p-3 text-center">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => {
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-blue-900">{p.receiptNumber}</td>
                      <td className="p-3">
                        {p.studentId ? (
                          <button
                            onClick={() => {
                              setSelectedStudentForProfile(p.studentId);
                              setActiveTab('STUDENT_LEDGER');
                            }}
                            className="font-bold text-slate-900 hover:text-emerald-700 hover:underline text-left"
                          >
                            {p.studentName}
                          </button>
                        ) : (
                          <span className="font-bold text-slate-900">{p.studentName}</span>
                        )}
                      </td>
                      <td className="p-3 text-slate-600">{p.paymentDate}</td>
                      <td className="p-3 text-slate-700">{p.feeType}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                          {p.paymentMethod}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-slate-500">
                        {p.transactionReference || 'Cash Counter'}
                      </td>
                      <td className="p-3 text-right font-bold text-emerald-700">
                        ₹{(Number(p.amount) || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setReceiptToPrint(p)}
                          className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                          title="Print Receipt"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'STRUCTURES' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {feeStructures.map((fs) => (
            <div
              key={fs.id}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{fs.name}</h3>
                  <span className="text-xs text-slate-500">{fs.className || 'All Applicable Classes'}</span>
                </div>
                <span className="text-base font-bold text-emerald-700">
                  ₹{(Number(fs.totalAnnualFee) || Number(fs.amount) || 0).toLocaleString('en-IN')}{' '}
                  <span className="text-xs text-slate-400 font-normal">/ year</span>
                </span>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs">
                {Array.isArray(fs.breakdown) && fs.breakdown.length > 0 ? (
                  fs.breakdown.map((item, idx) => (
                    <div key={idx} className="flex justify-between text-slate-600">
                      <span>{item.head}</span>
                      <span className="font-semibold text-slate-800">
                        ₹{(Number(item.amount) || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between text-slate-600">
                    <span>Base Fee Amount</span>
                    <span className="font-semibold text-slate-800">
                      ₹{(Number(fs.amount) || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
              </div>

              <div className="text-[11px] text-slate-400 pt-2 border-t border-slate-100 flex justify-between">
                <span>Frequency: {fs.frequency}</span>
                <span>Session: {fs.academicSession}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'DEFAULTERS' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Outstanding Fee Dues & Defaulter Tracking
              </h3>
            </div>
            <span className="text-xs text-slate-500">Live database-backed ledger records</span>
          </div>

          {/* Group real ledgers with pending balance by student */}
          {(() => {
            const allLedgers = api.getFeeLedgersSync();
            const defaulterMap: Record<
              string,
              { student: Student; pendingTotal: number; overdueTotal: number; unpaidBillsCount: number }
            > = {};
            const todayStr = new Date().toISOString().substring(0, 10);

            allLedgers.forEach((l) => {
              const pending = Number(
                l.pendingAmount ?? Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0))
              );
              if (pending > 0) {
                const st = students.find((s) => s.id === l.studentId);
                if (st) {
                  if (!defaulterMap[st.id]) {
                    defaulterMap[st.id] = {
                      student: st,
                      pendingTotal: 0,
                      overdueTotal: 0,
                      unpaidBillsCount: 0,
                    };
                  }
                  defaulterMap[st.id].pendingTotal += pending;
                  defaulterMap[st.id].unpaidBillsCount += 1;
                  if (l.dueDate && l.dueDate < todayStr) {
                    defaulterMap[st.id].overdueTotal += pending;
                  }
                }
              }
            });

            const defaulterList = Object.values(defaulterMap);

            if (defaulterList.length === 0) {
              return (
                <div className="p-8 text-center text-slate-400">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                  <p className="font-bold text-slate-700">No outstanding fee defaulters!</p>
                  <p className="text-xs text-slate-500 mt-0.5">All student accounts are fully paid.</p>
                </div>
              );
            }

            return (
              <div className="space-y-3">
                {defaulterList.map(({ student, pendingTotal, overdueTotal, unpaidBillsCount }) => (
                  <div
                    key={student.id}
                    className="p-4 bg-rose-50/50 border border-rose-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setSelectedStudentForProfile(student.id);
                            setActiveTab('STUDENT_LEDGER');
                          }}
                          className="font-bold text-slate-900 hover:text-emerald-700 hover:underline text-left text-sm"
                        >
                          {student.name}
                        </button>
                        <span className="font-mono text-[11px] font-bold text-rose-800 bg-rose-100 px-2 py-0.5 rounded">
                          {student.admissionNumber}
                        </span>
                        <span className="text-xs text-slate-600">
                          Class {student.className} ({student.section || 'A'})
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Parent: {student.fatherName || student.parentName || 'N/A'} • Mobile:{' '}
                        {student.mobile || student.parentPhone || 'N/A'} • {unpaidBillsCount} unpaid bill{unpaidBillsCount === 1 ? '' : 's'}
                      </p>
                      {overdueTotal > 0 && (
                        <span className="inline-block mt-1 text-[11px] text-rose-700 font-semibold">
                          ⚠️ ₹{overdueTotal.toLocaleString('en-IN')} is strictly overdue past due date.
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 self-end sm:self-center">
                      <div className="text-right">
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Due</span>
                        <span className="text-base font-black font-mono text-rose-700">
                          ₹{pendingTotal.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <button
                        onClick={() => {
                          setSelectedStudentForProfile(student.id);
                          setActiveTab('STUDENT_LEDGER');
                        }}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors"
                      >
                        Open Fee Profile
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* Collect Fee Dialog */}
      {isCollectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Fee Collection Counter</h3>
                <p className="text-xs text-slate-500">Record cash / digital transaction and print receipt</p>
              </div>
              <button
                onClick={() => setIsCollectModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCollectFeeSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Student</label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.className}-{st.section} • Adm: {st.admissionNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fee Head</label>
                  <select
                    value={selectedFeeType}
                    onChange={(e) => setSelectedFeeType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  >
                    <option value="Tuition Fee (Q2)">Tuition Fee (Q2)</option>
                    <option value="Annual Charges">Annual Charges</option>
                    <option value="Hostel & Mess Dues">Hostel & Mess Dues</option>
                    <option value="Transport Bus Fee">Transport Bus Fee</option>
                    <option value="Examination Fee">Examination Fee</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    required
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  >
                    <option value="ONLINE_UPI">Online UPI (PhonePe / GPay / Paytm)</option>
                    <option value="CASH">Cash at Counter</option>
                    <option value="BANK_TRANSFER">Bank Transfer (NEFT / IMPS)</option>
                    <option value="CHEQUE">Bank Cheque / DD</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transaction Ref / Cheque No</label>
                  <input
                    type="text"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsCollectModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold shadow-xs"
                >
                  Deposit & Generate Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptToPrint && (
        <PrintableReceiptModal
          payment={receiptToPrint}
          student={students.find((s) => s.id === receiptToPrint.studentId)}
          isOpen={true}
          onClose={() => setReceiptToPrint(null)}
          settings={settings}
        />
      )}
    </div>
  );
};
