import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Layers,
  PlusCircle,
  Printer,
  Receipt,
  Search,
  FileText,
  UserCheck,
} from 'lucide-react';
import { FeePayment, FeeStructure, FeeLedgerEntry, SchoolSettings, Student, UserRole } from '../../types';
import { api } from '../../services/api';
import { PrintableReceiptModal } from '../modals/PrintableReceiptModal';
import { CollectPaymentModal } from '../modals/CollectPaymentModal';
import { InvoiceDetailModal } from '../modals/InvoiceDetailModal';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { ClassFeeConfigPanel } from '../fees/ClassFeeConfigPanel';
import { StudentFeeProfile } from '../fees/StudentFeeProfile';
import { StudentFeeSearchPanel } from '../fees/StudentFeeSearchPanel';
import { StudentFeeLedgerInvoicesPanel } from '../fees/StudentFeeLedgerInvoicesPanel';
import { PaymentReceiptHistoryPanel } from '../fees/PaymentReceiptHistoryPanel';

interface FeesViewProps {
  userRole: UserRole;
  settings: SchoolSettings;
  initialTab?: 'STUDENT_LEDGER' | 'LEDGER' | 'CONFIG' | 'TRANSACTIONS' | 'STRUCTURES' | 'DEFAULTERS';
  onTabChange?: (tab: 'STUDENT_LEDGER' | 'LEDGER' | 'CONFIG' | 'TRANSACTIONS' | 'STRUCTURES' | 'DEFAULTERS') => void;
}

export const FeesView: React.FC<FeesViewProps> = ({
  userRole,
  settings,
  initialTab = 'STUDENT_LEDGER',
  onTabChange,
}) => {
  const [payments, setPayments] = useState<FeePayment[]>(() => api.getFeePayments());
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>(() => api.getFeeStructures());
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

  const handleTabChange = (
    tab: 'STUDENT_LEDGER' | 'LEDGER' | 'CONFIG' | 'TRANSACTIONS' | 'STRUCTURES' | 'DEFAULTERS'
  ) => {
    setActiveTab(tab);
    if (onTabChange) {
      onTabChange(tab);
    }
  };

  const [selectedStudentForProfile, setSelectedStudentForProfile] = useState<string | null>(null);

  // Modals state
  const [isCollectModalOpen, setIsCollectModalOpen] = useState<boolean>(false);
  const [collectTargetLedger, setCollectTargetLedger] = useState<FeeLedgerEntry | null>(null);
  const [collectTargetStudent, setCollectTargetStudent] = useState<Student | null>(null);
  const [collectAvailableLedgers, setCollectAvailableLedgers] = useState<FeeLedgerEntry[]>([]);

  const [invoiceDetailTarget, setInvoiceDetailTarget] = useState<FeeLedgerEntry | null>(null);
  const [receiptToPrint, setReceiptToPrint] = useState<FeePayment | null>(null);
  const [receiptLedger, setReceiptLedger] = useState<FeeLedgerEntry | null>(null);

  // Sub-tabs under Outstanding Balance
  const [outstandingSubTab, setOutstandingSubTab] = useState<'INVOICES' | 'PAYMENTS' | 'SUMMARY'>('INVOICES');

  const totalCollected = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  // Quick Action to open Collect Payment Modal for any specific ledger bill
  const handleOpenCollectPayment = (ledger: FeeLedgerEntry) => {
    const student = students.find((s) => s.id === ledger.studentId) || null;
    const studentLedgers = api.getFeeLedgersSync(ledger.studentId);
    setCollectTargetLedger(ledger);
    setCollectTargetStudent(student);
    setCollectAvailableLedgers(studentLedgers.length > 0 ? studentLedgers : [ledger]);
    setIsCollectModalOpen(true);
  };

  // Generic Collect Payment from top header button
  const handleOpenGenericCollect = () => {
    const targetStudent = students[0] || null;
    if (!targetStudent) return;
    const studentLedgers = api.getFeeLedgersSync(targetStudent.id);
    setCollectTargetStudent(targetStudent);
    setCollectTargetLedger(studentLedgers[0] || null);
    setCollectAvailableLedgers(studentLedgers);
    setIsCollectModalOpen(true);
  };

  const handlePaymentSuccess = (payment: FeePayment, updatedLedger: FeeLedgerEntry) => {
    setReceiptToPrint(payment);
    setReceiptLedger(updatedLedger);
    setPayments([...api.getFeePayments()]);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Fee Management & Accounts</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
              Total Realized MTD: ₹{(totalCollected || 0).toLocaleString('en-IN')}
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
              onClick={handleOpenGenericCollect}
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
          Student Fee Profile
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
          Student Fee Ledger & Invoices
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
          Payment & Receipt History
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
          Outstanding Balance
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
          Fee Setup & Configuration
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
      </div>

      {/* TAB 1: Student Fee Profile */}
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

      {/* TAB 2: Student Fee Ledger & Invoices (Server-Side Paginated) */}
      {activeTab === 'LEDGER' && (
        <StudentFeeLedgerInvoicesPanel
          classes={classes}
          onCollectPayment={handleOpenCollectPayment}
          onViewInvoice={(ledger) => setInvoiceDetailTarget(ledger)}
          onSelectStudent={(sId) => {
            setSelectedStudentForProfile(sId);
            setActiveTab('STUDENT_LEDGER');
          }}
          initialOutstandingOnly={false}
        />
      )}

      {/* TAB 3: Payment & Receipt History (Server-Side Paginated) */}
      {activeTab === 'TRANSACTIONS' && (
        <PaymentReceiptHistoryPanel
          onOpenReceipt={(payment) => {
            setReceiptToPrint(payment);
            setReceiptLedger(null);
          }}
          onSelectStudent={(sId) => {
            setSelectedStudentForProfile(sId);
            setActiveTab('STUDENT_LEDGER');
          }}
        />
      )}

      {/* TAB 4: Outstanding Balance (with two independent pages/tabs) */}
      {activeTab === 'DEFAULTERS' && (
        <div className="space-y-4">
          {/* Sub-tab navigation under Outstanding Balance */}
          <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <button
                id="btn-subtab-invoices"
                onClick={() => setOutstandingSubTab('INVOICES')}
                className={`px-3.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                  outstandingSubTab === 'INVOICES'
                    ? 'bg-rose-100 text-rose-800 font-bold border border-rose-300'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Student Fee Ledger & Invoices (Unpaid Dues)</span>
              </button>

              <button
                id="btn-subtab-payments"
                onClick={() => setOutstandingSubTab('PAYMENTS')}
                className={`px-3.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                  outstandingSubTab === 'PAYMENTS'
                    ? 'bg-emerald-100 text-emerald-800 font-bold border border-emerald-300'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Payment & Receipt History</span>
              </button>

              <button
                id="btn-subtab-summary"
                onClick={() => setOutstandingSubTab('SUMMARY')}
                className={`px-3.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                  outstandingSubTab === 'SUMMARY'
                    ? 'bg-blue-100 text-blue-800 font-bold border border-blue-300'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Defaulters by Student</span>
              </button>
            </div>

            <div className="text-[11px] text-slate-500 font-medium">
              Server-side real-time balance tracking
            </div>
          </div>

          {/* Sub-tab 1: Student Fee Ledger & Invoices (with Dues Only enabled) */}
          {outstandingSubTab === 'INVOICES' && (
            <StudentFeeLedgerInvoicesPanel
              classes={classes}
              onCollectPayment={handleOpenCollectPayment}
              onViewInvoice={(ledger) => setInvoiceDetailTarget(ledger)}
              onSelectStudent={(sId) => {
                setSelectedStudentForProfile(sId);
                setActiveTab('STUDENT_LEDGER');
              }}
              initialOutstandingOnly={true}
            />
          )}

          {/* Sub-tab 2: Payment & Receipt History */}
          {outstandingSubTab === 'PAYMENTS' && (
            <PaymentReceiptHistoryPanel
              onOpenReceipt={(payment) => {
                setReceiptToPrint(payment);
                setReceiptLedger(null);
              }}
              onSelectStudent={(sId) => {
                setSelectedStudentForProfile(sId);
                setActiveTab('STUDENT_LEDGER');
              }}
            />
          )}

          {/* Sub-tab 3: Defaulter Summary by Student */}
          {outstandingSubTab === 'SUMMARY' && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Outstanding Fee Dues & Defaulter Tracking
                  </h3>
                </div>
                <span className="text-xs text-slate-500">Live database-backed records</span>
              </div>

              {(() => {
                const allLedgers = api.getFeeLedgersSync();
                const defaulterMap: Record<
                  string,
                  { student: Student; pendingTotal: number; overdueTotal: number; unpaidBillsCount: number }
                > = {};
                const today = new Date().toISOString().substring(0, 10);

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
                      if (l.dueDate && l.dueDate < today) {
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
                      <p className="text-xs text-slate-500 mt-0.5">All student accounts are fully settled.</p>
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
                            className="px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold text-xs transition-colors shadow-xs"
                          >
                            View Student Ledger
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Fee Setup & Configuration */}
      {activeTab === 'CONFIG' && <ClassFeeConfigPanel />}

      {/* TAB 6: Fee Schedules */}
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

      {/* Modals */}
      {/* 1. Collect Payment Modal */}
      {isCollectModalOpen && collectTargetStudent && (
        <CollectPaymentModal
          isOpen={isCollectModalOpen}
          onClose={() => {
            setIsCollectModalOpen(false);
            setCollectTargetLedger(null);
            setCollectTargetStudent(null);
          }}
          student={collectTargetStudent}
          ledgers={collectAvailableLedgers}
          initialSelectedLedger={collectTargetLedger}
          onPaymentSuccess={handlePaymentSuccess}
        />
      )}

      {/* 2. Invoice Detail Modal */}
      {invoiceDetailTarget && (
        <InvoiceDetailModal
          isOpen={!!invoiceDetailTarget}
          onClose={() => setInvoiceDetailTarget(null)}
          ledger={invoiceDetailTarget}
          student={students.find((s) => s.id === invoiceDetailTarget.studentId)}
          settings={settings}
          payments={payments}
          onCollectPayment={(l) => {
            setInvoiceDetailTarget(null);
            handleOpenCollectPayment(l);
          }}
        />
      )}

      {/* 3. A4 Printable Receipt Modal (Preview | Download | Print) */}
      {receiptToPrint && (
        <PrintableReceiptModal
          payment={receiptToPrint}
          student={students.find((s) => s.id === receiptToPrint.studentId)}
          ledger={receiptLedger}
          isOpen={true}
          onClose={() => {
            setReceiptToPrint(null);
            setReceiptLedger(null);
          }}
          settings={settings}
        />
      )}
    </div>
  );
};
