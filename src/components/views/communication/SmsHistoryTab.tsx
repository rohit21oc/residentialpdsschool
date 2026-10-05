import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  Search,
  Filter,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock,
  Eye,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Send,
  Zap,
} from 'lucide-react';
import { SmsLog, UserRole } from '../../../types';
import { api } from '../../../services/api';
import { SmsLogDetailsModal } from './SmsLogDetailsModal';

interface SmsHistoryTabProps {
  userRole: UserRole;
}

export const SmsHistoryTab: React.FC<SmsHistoryTabProps> = ({ userRole }) => {
  const [logs, setLogs] = useState<SmsLog[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Filters
  const [triggerType, setTriggerType] = useState<string>('ALL');
  const [status, setStatus] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [date, setDate] = useState<string>('');

  // Selected Log for details modal
  const [selectedLog, setSelectedLog] = useState<SmsLog | null>(null);

  const fetchHistory = async () => {
    try {
      setIsLoading(true);
      const res = await api.getSmsHistory({
        triggerType: triggerType !== 'ALL' ? triggerType : undefined,
        status: status !== 'ALL' ? status : undefined,
        search: search.trim() || undefined,
        date: date || undefined,
        page,
        limit,
      });

      if (res && res.success) {
        setLogs(res.logs || []);
        setTotal(res.total || 0);
        setTotalPages(res.totalPages || 1);
      }
    } catch (e) {
      console.warn('Failed to load SMS history:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [triggerType, status, date, page, limit]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchHistory();
  };

  const getStatusBadge = (logStatus: string) => {
    if (logStatus === 'DELIVERED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="w-2.5 h-2.5" />
          <span>DELIVERED</span>
        </span>
      );
    }
    if (logStatus === 'SENT') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
          <CheckCircle2 className="w-2.5 h-2.5" />
          <span>SENT</span>
        </span>
      );
    }
    if (logStatus === 'SUBMITTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
          <Clock className="w-2.5 h-2.5" />
          <span>SUBMITTED</span>
        </span>
      );
    }
    if (logStatus === 'FAILED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
          <AlertCircle className="w-2.5 h-2.5" />
          <span>FAILED</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
        <Clock className="w-2.5 h-2.5" />
        <span>{logStatus || 'UNKNOWN'}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              SMS History & Logs
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
              {total} Logged
            </span>
          </div>
        </div>

        <button
          onClick={fetchHistory}
          title="Refresh History"
          className="self-end sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <form
        onSubmit={handleSearchSubmit}
        className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 bg-white p-3.5 rounded-xl border border-slate-200 text-xs shadow-2xs"
      >
        {/* Search Input */}
        <div className="sm:col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            placeholder="Search phone, recipient, student, message..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden bg-white text-xs"
          />
        </div>

        {/* Trigger Type Filter */}
        <div>
          <select
            value={triggerType}
            onChange={(e) => {
              setTriggerType(e.target.value);
              setPage(1);
            }}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden bg-white text-xs"
          >
            <option value="ALL">All Trigger Types</option>
            <option value="DAILY_ABSENTEE">Daily Absentees</option>
            <option value="FEE_REMINDER">Fee Reminders</option>
            <option value="EXAM_ANNOUNCEMENT">Exam Schedule</option>
            <option value="ADMIT_CARD_PUBLISHED">Admit Card</option>
            <option value="RESULT_PUBLISHED">Exam Results</option>
            <option value="EMERGENCY_CIRCULAR">Emergency Circular</option>
            <option value="CUSTOM">Custom SMS</option>
          </select>
        </div>

        {/* Status Filter */}
        <div>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden bg-white text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="DELIVERED">Delivered (Carrier Verified)</option>
            <option value="SENT">Sent (Carrier Dispatched)</option>
            <option value="SUBMITTED">Submitted (Gateway Accepted)</option>
            <option value="FAILED">Failed</option>
          </select>
        </div>

        {/* Date Filter */}
        <div>
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(1);
            }}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden bg-white text-xs"
          />
        </div>
      </form>

      {/* Table Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="p-3">Sent Timestamp</th>
                <th className="p-3">Trigger / Type</th>
                <th className="p-3">Recipient & Phone</th>
                <th className="p-3">Linked Student</th>
                <th className="p-3">Message Body Snippet</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Loading SMS logs from MongoDB Atlas...</span>
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    <MessageSquare className="w-8 h-8 mx-auto text-slate-300 mb-1" />
                    <p className="font-semibold text-slate-600">No SMS delivery records found</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      SMS messages sent via Quick Triggers or Custom SMS will be persisted here.
                    </p>
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* Timestamp */}
                    <td className="p-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-800">
                        {log.sentAt ? log.sentAt.replace('T', ' ').substring(0, 19) : log.date}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        By: {log.sentBy || 'System'}
                      </div>
                    </td>

                    {/* Trigger */}
                    <td className="p-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-100">
                        {log.triggerType}
                      </span>
                    </td>

                    {/* Recipient */}
                    <td className="p-3 whitespace-nowrap">
                      <div className="font-bold text-slate-900">{log.recipientName}</div>
                      <div className="font-mono text-blue-800 text-[11px]">
                        +91 {log.recipientPhone}
                      </div>
                    </td>

                    {/* Linked Student */}
                    <td className="p-3 whitespace-nowrap">
                      {log.studentName ? (
                        <div>
                          <div className="font-semibold text-slate-800">{log.studentName}</div>
                          <div className="text-[10px] text-slate-400">
                            {log.className ? `${log.className} ` : ''}
                            {log.admissionNumber ? `(Adm: ${log.admissionNumber})` : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* Message Snippet */}
                    <td className="p-3 max-w-xs">
                      <p className="text-slate-600 line-clamp-2 leading-relaxed text-[11px]">
                        {log.message}
                      </p>
                      <span className="text-[10px] text-slate-400 mt-0.5 block">
                        {log.characterCount || log.message.length} chars • {log.smsUnits || 1} units
                      </span>
                    </td>

                    {/* Status */}
                    <td className="p-3 whitespace-nowrap">
                      {getStatusBadge(log.status)}
                      {log.errorReason && (
                        <div className="text-[10px] text-rose-600 max-w-[150px] truncate mt-0.5" title={log.errorReason}>
                          {log.errorReason}
                        </div>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="p-3 whitespace-nowrap text-right">
                      <button
                        onClick={() => setSelectedLog(log)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between p-3.5 border-t border-slate-100 text-xs">
            <span className="text-slate-500">
              Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total} SMS logs
            </span>

            <div className="flex items-center gap-1">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1 font-bold text-slate-800">
                Page {page} of {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Details Modal */}
      {selectedLog && (
        <SmsLogDetailsModal
          log={selectedLog}
          onClose={() => setSelectedLog(null)}
          onStatusUpdated={(updated) => {
            setSelectedLog(updated);
            setLogs((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
          }}
        />
      )}
    </div>
  );
};
