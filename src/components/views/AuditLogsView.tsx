import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  Download,
  Filter,
  History,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AuditLog } from '../../types';
import { api } from '../../services/api';

export const AuditLogsView: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>(() => api.getAuditLogs());
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const serverLogs = await api.syncAuditLogs();
      if (serverLogs && serverLogs.length > 0) {
        setLogs(serverLogs);
      } else {
        setLogs(api.getAuditLogs());
      }
    } catch (e) {
      console.warn('Failed to fetch authoritative audit logs:', e);
      setLogs(api.getAuditLogs());
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();

    const handleAuditUpdate = (e: any) => {
      if (Array.isArray(e.detail)) {
        setLogs(e.detail);
      } else if (e.detail?.entity === 'AUDIT_LOG' && e.detail?.data) {
        setLogs((prev) => [e.detail.data, ...prev.filter((l) => l.id !== e.detail.data.id)]);
      } else {
        setLogs(api.getAuditLogs());
      }
    };

    window.addEventListener('pradnya_entity_audit_logs', handleAuditUpdate);
    window.addEventListener('pradnya_realtime_event', handleAuditUpdate);

    return () => {
      window.removeEventListener('pradnya_entity_audit_logs', handleAuditUpdate);
      window.removeEventListener('pradnya_realtime_event', handleAuditUpdate);
    };
  }, [fetchLogs]);

  const filtered = logs.filter((l) => {
    const term = searchTerm.toLowerCase();
    const operator = (l.userName || (l as any).performedByName || '').toLowerCase();
    const action = (l.action || '').toLowerCase();
    const entity = (l.entity || '').toLowerCase();
    const details = (l.details || '').toLowerCase();
    return action.includes(term) || entity.includes(term) || operator.includes(term) || details.includes(term);
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">System Security Audit Log</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>Immutable Ledger</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Authoritative MongoDB audit trail. Every administrative and financial operation is logged with user identity and timestamp.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchLogs}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:bg-slate-100 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
            <span>{isLoading ? 'Syncing...' : 'Sync Logs'}</span>
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3 text-xs">
        <Search className="w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Search by action, operator name, or details..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full focus:outline-hidden text-slate-800"
        />
        <span className="text-slate-400 whitespace-nowrap text-[11px]">
          {filtered.length} of {logs.length} logs
        </span>
      </div>

      {/* Logs Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
            <tr>
              <th className="p-3">Timestamp</th>
              <th className="p-3">Operator</th>
              <th className="p-3">Role</th>
              <th className="p-3">Action</th>
              <th className="p-3">Target Entity</th>
              <th className="p-3">Details</th>
              <th className="p-3">IP Address</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-400">
                  No audit logs found matching your filter criteria.
                </td>
              </tr>
            ) : (
              filtered.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="p-3 font-mono text-slate-500 whitespace-nowrap">
                    {log.timestamp ? new Date(log.timestamp).toLocaleString('en-GB') : '-'}
                  </td>
                  <td className="p-3 font-bold text-slate-900">{log.userName || (log as any).performedByName || 'System'}</td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded font-mono font-medium text-[10px] bg-blue-50 text-blue-700">
                      {log.role || 'ADMIN'}
                    </span>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded font-mono font-bold text-[10px] bg-slate-100 text-slate-800">
                      {log.action}
                    </span>
                  </td>
                  <td className="p-3 font-semibold text-blue-900">{log.entity}</td>
                  <td className="p-3 text-slate-700">{log.details}</td>
                  <td className="p-3 font-mono text-slate-400">{log.ipAddress || '127.0.0.1'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
