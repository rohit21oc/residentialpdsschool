import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RefreshCw,
  Eye,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  User,
  ArrowUpDown,
  Download,
} from 'lucide-react';
import { FeeLedgerEntry, AcademicClass, Student } from '../../types';
import { api } from '../../services/api';
import { getFileContentUrl } from '../../services/apiConfig';
import { fileUploadService } from '../../services/fileUploadService';

interface StudentFeeLedgerInvoicesPanelProps {
  classes: AcademicClass[];
  onCollectPayment: (ledger: FeeLedgerEntry) => void;
  onViewInvoice: (ledger: FeeLedgerEntry) => void;
  onSelectStudent: (studentId: string) => void;
  initialOutstandingOnly?: boolean;
}

export const StudentFeeLedgerInvoicesPanel: React.FC<StudentFeeLedgerInvoicesPanelProps> = ({
  classes,
  onCollectPayment,
  onViewInvoice,
  onSelectStudent,
  initialOutstandingOnly = false,
}) => {
  const [ledgers, setLedgers] = useState<FeeLedgerEntry[]>([]);
  const [students, setStudents] = useState<Student[]>(() => api.getStudents());
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [status, setStatus] = useState<string>('ALL');
  const [classId, setClassId] = useState<string>('ALL');
  const [outstandingOnly, setOutstandingOnly] = useState<boolean>(initialOutstandingOnly);

  const fetchLedgers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getFeeLedgersPaginated({
        page,
        limit,
        search: search.trim() || undefined,
        status: status !== 'ALL' ? status : undefined,
        classId: classId !== 'ALL' ? classId : undefined,
        outstandingOnly: outstandingOnly || undefined,
      });

      setLedgers(res.data || []);
      setTotalCount(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      console.error('[StudentFeeLedgerInvoicesPanel] Failed to fetch ledgers:', err);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, search, status, classId, outstandingOnly]);

  useEffect(() => {
    fetchLedgers();
  }, [fetchLedgers]);

  // Keep student list in sync for photos
  useEffect(() => {
    const list = api.getStudents();
    if (list && list.length > 0) setStudents(list);
  }, []);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(1);
  };

  const handleStatusChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setStatus(e.target.value);
    setPage(1);
  };

  const handleClassChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setClassId(e.target.value);
    setPage(1);
  };

  const handleOutstandingToggle = () => {
    setOutstandingOnly((prev) => !prev);
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setStatus('ALL');
    setClassId('ALL');
    setOutstandingOnly(false);
    setPage(1);
  };

  const todayStr = new Date().toISOString().substring(0, 10);

  return (
    <div className="space-y-4">
      {/* Top Filter and Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by student name, admission number, invoice #..."
              value={search}
              onChange={handleSearchChange}
              className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
            />
          </div>

          {/* Filter Dropdowns */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Class Filter */}
            <select
              value={classId}
              onChange={handleClassChange}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white text-slate-700 focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ALL">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={status}
              onChange={handleStatusChange}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white text-slate-700 focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending (Unpaid)</option>
              <option value="PARTIAL">Partial</option>
              <option value="PAID">Paid</option>
              <option value="OVERDUE">Overdue</option>
            </select>

            {/* Outstanding Only Toggle */}
            <button
              onClick={handleOutstandingToggle}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors border ${
                outstandingOnly
                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
              <span>Dues Only</span>
            </button>

            {/* Refresh Button */}
            <button
              onClick={() => fetchLedgers()}
              disabled={isLoading}
              className="p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors disabled:opacity-50"
              title="Refresh ledger"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-emerald-600' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-slate-500">
            <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mx-auto mb-3" />
            <p className="font-semibold text-slate-700 text-sm">Loading Student Fee Ledgers & Invoices...</p>
            <p className="text-xs text-slate-400 mt-1">Retrieving official bills from school database</p>
          </div>
        ) : ledgers.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-bold text-slate-700 text-sm">No Fee Ledgers or Invoices Found</p>
            <p className="text-xs text-slate-400 mt-1">
              {search || status !== 'ALL' || classId !== 'ALL' || outstandingOnly
                ? 'Try adjusting your search criteria or clearing filters.'
                : 'No student bills have been recorded yet.'}
            </p>
            {(search || status !== 'ALL' || classId !== 'ALL' || outstandingOnly) && (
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
                  <th className="p-3">Invoice #</th>
                  <th className="p-3">Student Details</th>
                  <th className="p-3">Fee Particulars</th>
                  <th className="p-3">Due Date</th>
                  <th className="p-3 text-right">Base Fee (₹)</th>
                  <th className="p-3 text-right">Fine / Disc (₹)</th>
                  <th className="p-3 text-right">Total Payable (₹)</th>
                  <th className="p-3 text-right">Paid (₹)</th>
                  <th className="p-3 text-right">Balance Due (₹)</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgers.map((l) => {
                  const student = students.find((s) => s.id === l.studentId);
                  const photoKey = student?.photoFileKey || student?.photo;
                  const photoUrl = photoKey
                    ? getFileContentUrl(photoKey) || fileUploadService.getFileUrl(photoKey)
                    : '';

                  const billBase = Number(l.amount ?? l.total ?? 0);
                  const billFine = Number(l.fine || 0);
                  const billDisc = Number(l.discount || 0);
                  const billTotal = Number(l.total ?? Math.max(0, billBase + billFine - billDisc));
                  const billPaid = Number(l.paidAmount || 0);
                  const billPending = Number(
                    l.pendingAmount ?? Math.max(0, billTotal - billPaid)
                  );

                  const isPastDue = l.dueDate && l.dueDate < todayStr && billPending > 0;
                  const displayStatus =
                    billPending <= 0 ? 'PAID' : billPaid > 0 ? 'PARTIAL' : isPastDue ? 'OVERDUE' : (l.status || 'PENDING');

                  return (
                    <tr key={l.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Invoice # */}
                      <td className="p-3">
                        <button
                          onClick={() => onViewInvoice(l)}
                          className="font-mono font-bold text-blue-900 hover:text-emerald-700 hover:underline"
                        >
                          {l.invoiceNumber || l.id}
                        </button>
                      </td>

                      {/* Student Details with Dynamic Photo */}
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          {photoUrl ? (
                            <img
                              src={photoUrl}
                              alt={l.studentName}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white font-bold flex items-center justify-center text-[10px] shrink-0">
                              {(l.studentName || 'ST').substring(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <button
                              onClick={() => onSelectStudent(l.studentId)}
                              className="font-bold text-slate-900 hover:text-emerald-700 hover:underline text-left block"
                            >
                              {l.studentName}
                            </button>
                            <span className="font-mono text-[10px] text-slate-500 block">
                              {l.admissionNumber} • {l.className} ({l.section || 'A'})
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Fee Particulars */}
                      <td className="p-3 text-slate-700">
                        <span className="font-medium">{l.feeType || 'Monthly School Fee'}</span>
                        {l.feeMonth && (
                          <span className="text-[10px] text-slate-400 block">{l.feeMonth}</span>
                        )}
                      </td>

                      {/* Due Date */}
                      <td className="p-3">
                        <span className="text-slate-600 block">{l.dueDate || 'N/A'}</span>
                        {isPastDue && (
                          <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-100 text-rose-700 mt-0.5">
                            Overdue
                          </span>
                        )}
                      </td>

                      {/* Base Fee */}
                      <td className="p-3 text-right font-medium text-slate-600">
                        ₹{billBase.toLocaleString('en-IN')}
                      </td>

                      {/* Fine / Discount */}
                      <td className="p-3 text-right">
                        {billFine > 0 && (
                          <span className="text-rose-600 font-semibold block text-[11px]">
                            +₹{billFine.toLocaleString('en-IN')}
                          </span>
                        )}
                        {billDisc > 0 && (
                          <span className="text-emerald-600 font-semibold block text-[11px]">
                            -₹{billDisc.toLocaleString('en-IN')}
                          </span>
                        )}
                        {billFine === 0 && billDisc === 0 && (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      {/* Total Payable */}
                      <td className="p-3 text-right font-bold text-slate-900">
                        ₹{billTotal.toLocaleString('en-IN')}
                      </td>

                      {/* Paid Amount */}
                      <td className="p-3 text-right font-semibold text-emerald-700">
                        ₹{billPaid.toLocaleString('en-IN')}
                      </td>

                      {/* Balance Due */}
                      <td className="p-3 text-right font-bold text-rose-700">
                        {billPending > 0 ? (
                          `₹${billPending.toLocaleString('en-IN')}`
                        ) : (
                          <span className="text-emerald-700 font-semibold">NIL</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="p-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            displayStatus === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800'
                              : displayStatus === 'PARTIAL'
                              ? 'bg-amber-100 text-amber-800'
                              : displayStatus === 'OVERDUE'
                              ? 'bg-rose-100 text-rose-800 font-black'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {displayStatus}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {billPending > 0 ? (
                            <button
                              onClick={() => onCollectPayment(l)}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition-colors flex items-center gap-1 shadow-2xs"
                              title="Collect fee payment"
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>Collect</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => onViewInvoice(l)}
                              className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] transition-colors flex items-center gap-1"
                              title="View invoice details"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Invoice</span>
                            </button>
                          )}
                        </div>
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
                <strong>{Math.min(page * limit, totalCount)}</strong> of <strong>{totalCount}</strong> invoices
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
