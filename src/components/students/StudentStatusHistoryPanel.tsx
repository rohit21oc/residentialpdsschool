import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { Student, StudentStatusHistoryBundle } from '../../types';
import { STATUS_LABELS } from '../../utils/studentStatus';
import { StudentStatusBadge } from './StudentStatusBadge';

interface Props {
  student: Student;
  /** Bump to reload (e.g. after a status change). */
  refreshKey?: number;
  canChange: boolean;
  onChangeStatus: () => void;
  onReadmit: () => void;
}

const fmtDate = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fmtTime = (t?: string) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const OUTCOME_LABEL: Record<string, string> = {
  PROMOTED: 'Promoted',
  WITHDRAWN: 'Withdrawn',
  GRADUATED: 'Graduated',
  TRANSFERRED: 'Transferred',
  CLASS_CHANGED: 'Class changed',
  READMITTED: 'Re-admitted',
};

/** Current status details, status history (audit trail) and session-wise enrollments of one student. */
export const StudentStatusHistoryPanel: React.FC<Props> = ({ student, refreshKey = 0, canChange, onChangeStatus, onReadmit }) => {
  const [data, setData] = useState<StudentStatusHistoryBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.getStudentStatusHistory(student.id));
    } catch (err: any) {
      setError(err?.message || 'Could not load the status history.');
    } finally {
      setLoading(false);
    }
  }, [student.id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey, student.status]);

  const status = student.status;
  const canReadmit = ['WITHDRAWN', 'GRADUATED', 'TRANSFERRED', 'INACTIVE'].includes(status);
  const suspension = data?.suspension || student.suspension;
  const transfer = data?.transferDetails || student.transferDetails;

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Status &amp; Enrollment History</h4>
          <p className="text-xs text-slate-500 mt-0.5">Every status change with who made it, who approved it and when, plus the student's enrollment in each session.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void load()} className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer" aria-label="Refresh">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canChange && canReadmit && (
            <button type="button" onClick={onReadmit} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
              Re-admit
            </button>
          )}
          {canChange && !['WITHDRAWN', 'GRADUATED', 'TRANSFERRED'].includes(status) && (
            <button type="button" onClick={onChangeStatus} className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer">
              Change status
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-900">Current status</span>
          <StudentStatusBadge status={status} />
          {student.statusEffectiveDate && <span className="text-slate-500">since {fmtDate(student.statusEffectiveDate)}</span>}
        </div>
        {student.statusReason && <p><span className="font-semibold">Reason:</span> {student.statusReason}</p>}
        {status === 'SUSPENDED' && suspension && (
          <p>
            <span className="font-semibold">Suspension:</span> {fmtDate(suspension.startDate)} to {fmtDate(suspension.endDate)} · approved by {suspension.approvingAuthority || '—'} ·{' '}
            {suspension.autoReactivate === false ? 'review required on the end date' : 'reactivates automatically after the end date'}
          </p>
        )}
        {status === 'TRANSFERRED' && transfer && (
          <p>
            <span className="font-semibold">Transfer:</span> to {transfer.destinationSchool || '—'} · TC {transfer.tcNumber || '—'}
            {transfer.tcIssueDate ? ` issued ${fmtDate(transfer.tcIssueDate)}` : ''}
          </p>
        )}
        {data?.pendingRequest && (
          <p className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">
            Waiting for approval: {STATUS_LABELS[data.pendingRequest.fromStatus]} → {STATUS_LABELS[data.pendingRequest.toStatus]}, requested by {data.pendingRequest.requestedBy} on{' '}
            {fmtTime(data.pendingRequest.requestedAt)}.
          </p>
        )}
      </div>

      {loading && !data ? (
        <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
      ) : error ? (
        <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>
      ) : data ? (
        <>
          <section>
            <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Enrollments by session</h5>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-3 py-2">#</th><th className="px-3 py-2">Session</th><th className="px-3 py-2">Class</th><th className="px-3 py-2">Roll</th>
                    <th className="px-3 py-2">From</th><th className="px-3 py-2">To</th><th className="px-3 py-2">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.enrollments.length === 0 && (
                    <tr><td colSpan={7} className="px-3 py-4 text-center text-slate-400">No enrollments recorded yet.</td></tr>
                  )}
                  {data.enrollments.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3 py-2">{e.admissionSequence}</td>
                      <td className="px-3 py-2 font-semibold">{e.academicSession || '—'}</td>
                      <td className="px-3 py-2">{e.className || '—'} {e.section || ''}</td>
                      <td className="px-3 py-2">{e.rollNumber || '—'}</td>
                      <td className="px-3 py-2">{fmtDate(e.startDate)}</td>
                      <td className="px-3 py-2">{e.endDate ? fmtDate(e.endDate) : '—'}</td>
                      <td className="px-3 py-2">
                        {e.status === 'OPEN' ? <span className="text-emerald-700 font-bold">Open</span> : <span className="text-slate-600">Closed · {OUTCOME_LABEL[e.outcome || ''] || e.outcome || '—'}</span>}
                        {e.transfer?.destinationSchool && <span className="block text-slate-500">To {e.transfer.destinationSchool}{e.transfer.tcNumber ? ` (TC ${e.transfer.tcNumber})` : ''}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Status changes</h5>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-3 py-2">When</th><th className="px-3 py-2">Change</th><th className="px-3 py-2">Effective</th>
                    <th className="px-3 py-2">Reason / remarks</th><th className="px-3 py-2">Changed by</th><th className="px-3 py-2">Approved by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.history.length === 0 && (
                    <tr><td colSpan={6} className="px-3 py-4 text-center text-slate-400">No status changes yet.</td></tr>
                  )}
                  {data.history.map((h) => (
                    <tr key={h.id}>
                      <td className="px-3 py-2 whitespace-nowrap">{fmtTime(h.timestamp)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <StudentStatusBadge status={h.oldStatus} /> <span className="text-slate-400">→</span> <StudentStatusBadge status={h.newStatus} />
                        {h.source === 'READMISSION' && <span className="ml-1 text-[10px] font-bold text-emerald-700">RE-ADMISSION</span>}
                        {h.source === 'SYSTEM' && <span className="ml-1 text-[10px] font-bold text-slate-500">AUTOMATIC</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{fmtDate(h.effectiveDate)}</td>
                      <td className="px-3 py-2 min-w-48">{h.reason}{h.remarks ? <span className="block text-slate-500">{h.remarks}</span> : null}</td>
                      <td className="px-3 py-2">{h.changedBy}{h.changedByRole ? <span className="block text-slate-400">{h.changedByRole.replace(/_/g, ' ')}</span> : null}</td>
                      <td className="px-3 py-2">{h.approvedBy || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
};

export default StudentStatusHistoryPanel;
