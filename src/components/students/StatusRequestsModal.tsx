import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { api } from '../../services/api';
import { Student, StudentStatusRequest } from '../../types';
import { STATUS_LABELS } from '../../utils/studentStatus';
import { StudentStatusBadge } from './StudentStatusBadge';

interface Props {
  /** Approvers can approve and reject; others only see (and cancel) their own requests. */
  canApprove: boolean;
  onClose: () => void;
  /** Called after a request is approved so lists can refresh. */
  onApplied: (student?: Student) => void;
}

/** Status changes and re-admissions waiting for approval. */
export const StatusRequestsModal: React.FC<Props> = ({ canApprove, onClose, onApplied }) => {
  const [rows, setRows] = useState<StudentStatusRequest[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await api.getStatusRequests('PENDING'));
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (r: StudentStatusRequest, decision: 'approve' | 'reject' | 'cancel') => {
    let remarks: string | undefined;
    if (decision === 'reject') {
      remarks = window.prompt('Reason for rejecting this request') || '';
      if (!remarks.trim()) return;
    }
    setBusyId(r.id);
    setError(null);
    try {
      const student = await api.decideStatusRequest(r.id, decision, remarks);
      if (decision === 'approve') onApplied(student);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not complete this action.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="status-requests-title">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 id="status-requests-title" className="text-base font-bold text-slate-900">Status changes waiting for approval</h3>
            <p className="text-xs text-slate-500">{canApprove ? 'Approve to apply the change, or reject it with a reason.' : 'Requests you have raised.'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="overflow-y-auto p-5 space-y-3 text-sm">
          {error && <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
          {rows === null ? (
            <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-xs text-slate-500">Nothing is waiting for approval.</p>
          ) : (
            rows.map((r) => (
              <div key={r.id} className="border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{r.studentName}</span>
                  <span className="text-xs text-slate-500">Adm {r.admissionNumber} · {r.className} {r.section}</span>
                  <span className="ml-auto text-[10px] font-bold text-slate-500">{r.kind === 'READMIT' ? 'RE-ADMISSION' : 'STATUS CHANGE'}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <StudentStatusBadge status={r.fromStatus} /> <span className="text-slate-400">→</span> <StudentStatusBadge status={r.toStatus} />
                  <span className="text-slate-500">effective {r.input?.effectiveDate}</span>
                </div>
                <p className="text-xs text-slate-700"><span className="font-semibold">Reason:</span> {r.input?.reason}{r.input?.remarks ? ` — ${r.input.remarks}` : ''}</p>
                {r.input?.suspensionEndDate && <p className="text-xs text-slate-600">Suspended until {r.input.suspensionEndDate}, authority: {r.input.approvingAuthority}</p>}
                {r.input?.destinationSchool && <p className="text-xs text-slate-600">Moving to {r.input.destinationSchool}{r.input.tcNumber ? ` (TC ${r.input.tcNumber})` : ''}</p>}
                {r.kind === 'READMIT' && <p className="text-xs text-slate-600">Into {r.input?.classId} {r.input?.section}, session {r.input?.academicSession}</p>}
                <p className="text-[11px] text-slate-400">Requested by {r.requestedBy}{r.requestedByRole ? ` (${r.requestedByRole.replace(/_/g, ' ')})` : ''} on {new Date(r.requestedAt).toLocaleString('en-IN')}</p>
                <div className="flex justify-end gap-2">
                  {canApprove ? (
                    <>
                      <button type="button" disabled={busyId === r.id} onClick={() => void act(r, 'reject')} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer disabled:opacity-60">Reject</button>
                      <button type="button" disabled={busyId === r.id} onClick={() => void act(r, 'approve')} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60">
                        {busyId === r.id ? 'Working…' : `Approve ${STATUS_LABELS[r.toStatus]}`}
                      </button>
                    </>
                  ) : (
                    <button type="button" disabled={busyId === r.id} onClick={() => void act(r, 'cancel')} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer disabled:opacity-60">Cancel request</button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default StatusRequestsModal;
