import React, { useEffect, useState } from 'react';
import { X, ListOrdered, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { AcademicClass } from '../../types';
import { getApiUrl, getAuthHeaders } from '../../services/apiConfig';

interface Row { studentId: string; name?: string; admissionNumber?: string; currentRollNumber: string; proposedRollNumber: string; changed: boolean }
interface Group { key: string; className?: string; classId: string; section: string; academicSession: string; total: number; changedCount: number; rows: Row[] }
interface Plan { groups: Group[]; totalStudents: number; totalChanges: number; planHash: string }

interface Props {
  isOpen: boolean;
  onClose: () => void;
  classes: AcademicClass[];
  currentSession?: string;
  initialClassId?: string;
  onDone: (message: string) => void;
}

/** Admin-only: preview current vs proposed roll numbers per Class + Section + Session, then apply after confirmation. */
export const ReorganizeRollNumbersModal: React.FC<Props> = ({ isOpen, onClose, classes, currentSession, initialClassId, onDone }) => {
  const [classId, setClassId] = useState(initialClassId || '');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(true);

  useEffect(() => {
    if (isOpen) { setClassId(initialClassId || ''); setPlan(null); setConfirmed(false); setError(''); }
  }, [isOpen, initialClassId]);

  if (!isOpen) return null;

  const query = () => {
    const q = new URLSearchParams();
    if (classId) q.set('classId', classId);
    return q;
  };

  const loadPreview = async () => {
    setLoading(true); setError(''); setConfirmed(false);
    try {
      const res = await fetch(getApiUrl(`/api/students/roll-numbers/preview?${query()}`), { headers: getAuthHeaders() });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || `Could not load the preview (error ${res.status}).`);
      setPlan(data);
    } catch (e: any) { setPlan(null); setError(e?.message || 'Could not load the preview.'); }
    finally { setLoading(false); }
  };

  const apply = async () => {
    if (!plan || !confirmed) return;
    setApplying(true); setError('');
    try {
      const res = await fetch(getApiUrl('/api/students/roll-numbers/reorganize'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ confirm: true, planHash: plan.planHash, classId: classId || undefined }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        if (data?.code === 'PLAN_STALE' && data.groups) { setPlan(data); setConfirmed(false); }
        throw new Error(data?.error || `Roll numbers were not changed (error ${res.status}).`);
      }
      onDone(data.message || 'Roll numbers reorganized.');
      onClose();
    } catch (e: any) { setError(e?.message || 'Roll numbers were not changed.'); }
    finally { setApplying(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3 border-b">
          <div className="flex items-center gap-2 font-semibold text-slate-800"><ListOrdered className="w-4 h-4" /> Reorganize Roll Numbers</div>
          <button type="button" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3 text-sm">
          <p className="text-slate-600">
            Closes gaps so each Class + Section + Session runs 1, 2, 3… in the current order. Only the roll number changes; every other detail stays as it is.
            After this, existing roll numbers never change automatically.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-semibold text-slate-600">Class
              <select className="block mt-1 border rounded-lg px-2 py-1.5 text-sm" value={classId} onChange={(e) => { setClassId(e.target.value); setPlan(null); }}>
                <option value="">All classes</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <button type="button" onClick={loadPreview} disabled={loading} className="px-3 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold disabled:opacity-60">
              {loading ? 'Loading…' : 'Preview changes'}
            </button>
            {currentSession && <span className="text-xs text-slate-500">Current session: {currentSession}</span>}
          </div>

          {error && <div className="flex gap-2 items-start p-3 rounded-lg bg-red-50 text-red-700 text-xs"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</div>}

          {plan && (
            <>
              <div className="flex items-center justify-between">
                <div className="text-xs text-slate-700">{plan.totalChanges} of {plan.totalStudents} students will get a new roll number.</div>
                <label className="text-xs flex items-center gap-1"><input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} /> Show only changes</label>
              </div>
              {plan.totalChanges === 0 ? (
                <div className="flex gap-2 items-center p-3 rounded-lg bg-green-50 text-green-700 text-xs"><CheckCircle2 className="w-4 h-4" /> Roll numbers are already sequential.</div>
              ) : plan.groups.filter((g) => !onlyChanged || g.changedCount > 0).map((g) => (
                <div key={g.key} className="border rounded-lg overflow-hidden">
                  <div className="bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                    {g.className || g.classId} · Section {g.section} · {g.academicSession} — {g.changedCount}/{g.total} change
                  </div>
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-slate-500"><th className="px-3 py-1">Student</th><th className="px-3 py-1">Adm. No.</th><th className="px-3 py-1">Current</th><th className="px-3 py-1">Proposed</th></tr></thead>
                    <tbody>
                      {g.rows.filter((r) => !onlyChanged || r.changed).map((r) => (
                        <tr key={r.studentId} className={r.changed ? 'bg-amber-50' : ''}>
                          <td className="px-3 py-1">{r.name}</td>
                          <td className="px-3 py-1 text-slate-500">{r.admissionNumber}</td>
                          <td className="px-3 py-1 font-mono">{r.currentRollNumber || '—'}</td>
                          <td className="px-3 py-1 font-mono font-semibold">{r.proposedRollNumber}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t flex items-center justify-between gap-3">
          <label className="text-xs flex items-center gap-2">
            <input type="checkbox" checked={confirmed} disabled={!plan || plan.totalChanges === 0} onChange={(e) => setConfirmed(e.target.checked)} />
            I reviewed the preview and want to apply these roll numbers.
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3 py-2 rounded-lg border text-xs font-semibold">Cancel</button>
            <button type="button" onClick={apply} disabled={!confirmed || applying || !plan || plan.totalChanges === 0}
              className="px-3 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1">
              {applying && <Loader2 className="w-3 h-3 animate-spin" />} Apply changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
