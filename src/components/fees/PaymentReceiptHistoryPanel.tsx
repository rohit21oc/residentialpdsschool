import React, { useState, useEffect, useCallback } from 'react';
import {
  Receipt,
  Search,
  Filter,
  Printer,
  Download,
  Eye,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Calendar,
  CheckCircle2,
} from 'lucide-react';
import { FeePayment, Student } from '../../types';
import { api } from '../../services/api';
import { getFileContentUrl } from '../../services/apiConfig';
import { fileUploadService } from '../../services/fileUploadService';

interface PaymentReceiptHistoryPanelProps {
  onOpenReceipt: (payment: FeePayment) => void;
  onSelectStudent: (studentId: string) => void;
}

export const PaymentReceiptHistoryPanel: React.FC<PaymentReceiptHistoryPanelProps> = ({
  onOpenReceipt,
  onSelectStudent,
}) => {
  const [payments, setPayments] = useState<FeePayment[]>([]);
  const [students, setStudents] = useState<Student[]>(() => api.getStudents());
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('ALL');

  const fetchPayments = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getFeePaymentsPaginated({
        page,
        limit,
        search: search.trim() || undefined,
        paymentMethod: paymentMethod !== 'ALL' ? paymentMethod : undefined,
      });

      setPayments(res.data || []);
      setTotalCount(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      console.error('[PaymentReceiptHistoryPanel] Failed to fetch payments:', err);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, search, paymentMethod]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  useEffect(() => {
    const list = api.getStudents();
    if (list && list.length > 0) setStudents(list);
  }, []);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(1);
  };

  const handleMethodChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setPaymentMethod(e.target.value);
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setPaymentMethod('ALL');
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {/* Search and Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by receipt number, student name, admission #, transaction ref..."
              value={search}
              onChange={handleSearchChange}
              className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
            />
          </div>

          <div className="flex items-center gap-2">
            {/* Payment Method Filter */}
            <select
              value={paymentMethod}
              onChange={handleMethodChange}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white text-slate-700 focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ALL">All Payment Modes</option>
              <option value="CASH">Cash Counter</option>
              <option value="ONLINE_UPI">UPI / Online</option>
              <option value="BANK_TRANSFER">Bank Transfer / NEFT</option>
              <option value="CHEQUE">Cheque / Demand Draft</option>
            </select>

            {/* Refresh */}
            <button
              onClick={() => fetchPayments()}
              disabled={isLoading}
              className="p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors disabled:opacity-50"
              title="Refresh payments"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-emerald-600' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Payments Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-slate-500">
            <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mx-auto mb-3" />
            <p className="font-semibold text-slate-700 text-sm">Loading Payment & Receipt History...</p>
            <p className="text-xs text-slate-400 mt-1">Fetching transaction logs from server</p>
          </div>
        ) : payments.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-bold text-slate-700 text-sm">No Payment Transactions Found</p>
            <p className="text-xs text-slate-400 mt-1">
              {search || paymentMethod !== 'ALL'
                ? 'Try adjusting your search criteria or clearing filters.'
                : 'No fee receipts have been issued yet.'}
            </p>
            {(search || paymentMethod !== 'ALL') && (
              <button
                onClick={resetFilters}
                className="mt-3 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold transition-colors"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3">Receipt #</th>
                  <th className="p-3">Payment Date</th>
                  <th className="p-3">Student Details</th>
                  <th className="p-3">Fee Particulars</th>
                  <th className="p-3">Mode & Reference</th>
                  <th className="p-3">Collector</th>
                  <th className="p-3 text-right">Amount Paid (₹)</th>
                  <th className="p-3 text-right">Balance Due (₹)</th>
                  <th className="p-3 text-center">Receipt Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => {
                  const student = students.find((s) => s.id === p.studentId);
                  const photoKey = student?.photoFileKey || student?.photo;
                  const photoUrl = photoKey
                    ? getFileContentUrl(photoKey) || fileUploadService.getFileUrl(photoKey)
                    : '';

                  const amountNum = Number(p.paidAmount ?? p.amount ?? 0);
                  const balanceNum = Number(p.remainingBalance ?? p.pendingAmount ?? 0);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Receipt # */}
                      <td className="p-3 font-mono font-bold text-blue-900">
                        {p.receiptNumber}
                      </td>

                      {/* Payment Date */}
                      <td className="p-3 text-slate-600 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{p.paymentDate}</span>
                        </div>
                      </td>

                      {/* Student Details with Dynamic Photo */}
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          {photoUrl ? (
                            <img
                              src={photoUrl}
                              alt={p.studentName}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white font-bold flex items-center justify-center text-[10px] shrink-0">
                              {(p.studentName || 'ST').substring(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            {p.studentId ? (
                              <button
                                onClick={() => onSelectStudent(p.studentId)}
                                className="font-bold text-slate-900 hover:text-emerald-700 hover:underline text-left block"
                              >
                                {p.studentName}
                              </button>
                            ) : (
                              <span className="font-bold text-slate-900 block">{p.studentName}</span>
                            )}
                            <span className="font-mono text-[10px] text-slate-500 block">
                              {p.admissionNumber} • {p.className} ({p.section || 'A'})
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Fee Particulars */}
                      <td className="p-3 text-slate-700 font-medium">
                        {p.feeType || 'School Fee'}
                      </td>

                      {/* Mode & Reference */}
                      <td className="p-3">
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                          {p.paymentMethod || 'CASH'}
                        </span>
                        {p.transactionReference && (
                          <span className="font-mono text-[10px] text-slate-400 block mt-0.5 truncate max-w-[130px]">
                            {p.transactionReference}
                          </span>
                        )}
                      </td>

                      {/* Collector */}
                      <td className="p-3 text-slate-500 text-[11px]">
                        {p.collectedBy || 'Accounts'}
                      </td>

                      {/* Amount Paid */}
                      <td className="p-3 text-right font-black text-emerald-800 text-sm">
                        ₹{amountNum.toLocaleString('en-IN')}
                      </td>

                      {/* Remaining Balance */}
                      <td className="p-3 text-right font-bold">
                        {balanceNum > 0 ? (
                          <span className="text-rose-700">₹{balanceNum.toLocaleString('en-IN')}</span>
                        ) : (
                          <span className="text-emerald-700 font-semibold">NIL</span>
                        )}
                      </td>

                      {/* Receipt Action Button: Preview | Download | Print */}
                      <td className="p-3 text-center">
                        <button
                          onClick={() => onOpenReceipt(p)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] transition-colors border border-emerald-200 flex items-center justify-center gap-1.5 mx-auto shadow-2xs"
                          title="Preview, Download PDF, or Print this receipt"
                        >
                          <Printer className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Receipt (A4)</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Server-Side Pagination Footer */}
        {!isLoading && totalCount > 0 && (
          <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span>
                Showing <strong>{(page - 1) * limit + 1}</strong> to{' '}
                <strong>{Math.min(page * limit, totalCount)}</strong> of <strong>{totalCount}</strong> receipts
              </span>
              <span className="text-slate-400">•</span>
              <div className="flex items-center gap-1">
                <span>Per page:</span>
                <select
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2 py-1 border border-slate-300 rounded bg-white text-slate-700 text-xs focus:ring-1 focus:ring-emerald-500"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1 self-end sm:self-auto">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-white text-slate-700 transition-colors flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-3 py-1 font-semibold text-slate-800">
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-white text-slate-700 transition-colors flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
