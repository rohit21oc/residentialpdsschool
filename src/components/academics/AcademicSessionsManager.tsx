import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit2,
  Eye,
  GraduationCap,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { useRealtimeListener } from '../../hooks/useRealtime';
import {
  evaluateEdit,
  planActivation,
  validateSessionInput,
  STATUS_LABEL,
  type SessionOverview,
  type SessionRow,
  type SessionStatus,
} from '../../utils/academicSessionRules';

interface AcademicSessionsManagerProps {
  onSessionActivated?: (sessionName: string) => void;
  selectedSession: string;
  onSelectSession: (sessionName: string) => void;
  canManage?: boolean;
}

type Filter = 'ALL' | SessionStatus;

const formatDate = (iso?: string) => {
  if (!iso) return 'N/A';
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const formatCount = (n: number) => n.toLocaleString('en-IN');

const StatusBadge: React.FC<{ status: SessionStatus }> = ({ status }) => {
  if (status === 'ACTIVE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-full font-bold text-xs">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
        Active
      </span>
    );
  }
  if (status === 'ARCHIVE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 text-slate-700 rounded-full font-semibold text-xs">
        <Archive className="w-3.5 h-3.5" aria-hidden />
        Archive
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 text-blue-800 rounded-full font-semibold text-xs">
      <Clock className="w-3.5 h-3.5" aria-hidden />
      Inactive
    </span>
  );
};

/** Centered dialog: Escape and the backdrop close it. */
const Dialog: React.FC<{ label: string; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({ label, onClose, children, wide }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`bg-white rounded-2xl border border-slate-200 shadow-xl w-full ${wide ? 'max-w-lg' : 'max-w-md'} max-h-[90vh] overflow-y-auto`}
      >
        {children}
      </div>
    </div>
  );
};

export const AcademicSessionsManager: React.FC<AcademicSessionsManagerProps> = ({
  onSessionActivated,
  selectedSession,
  onSelectSession,
  canManage = true,
}) => {
  const [overview, setOverview] = useState<SessionOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [viewing, setViewing] = useState<SessionRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SessionRow | null>(null);
  const [statusChange, setStatusChange] = useState<{ row: SessionRow; to: SessionStatus } | null>(null);
  const [query, setQuery] = useState('');
  const [toDelete, setToDelete] = useState<SessionRow | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', startDate: '', endDate: '', description: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  const say = (kind: 'ok' | 'error', text: string) => {
    setNotice({ kind, text });
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), kind === 'ok' ? 4500 : 7000);
  };
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  const load = useCallback(async () => {
    try {
      const data = await api.fetchAcademicSessionOverview();
      setOverview(data);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load academic sessions.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Another admin (or tab) changed a session: show the new state.
  useRealtimeListener(['SESSION', 'SETTINGS'], () => {
    void load();
  });

  const rows = overview?.sessions || [];
  const active = overview?.activeSession || null;
  const counts = overview?.counts || { total: 0, active: 0, inactive: 0, archive: 0 };
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) => (filter === 'ALL' || r.status === filter) && (!q || r.name.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q))
    );
  }, [rows, filter, query]);
  const activeEnded = !!active && active.tenure === 'COMPLETED';

  // ---- Create / edit ---------------------------------------------------------------------------
  const openCreate = () => {
    if (!canManage) return;
    const latestStartYear = rows.reduce((m, r) => Math.max(m, Number(String(r.startDate).slice(0, 4)) || 0), 0);
    const [y, mo] = (overview?.today || new Date().toISOString().slice(0, 10)).split('-').map(Number);
    const year = latestStartYear ? latestStartYear + 1 : mo >= 4 ? y : y - 1;
    setEditing(null);
    setForm({ name: `${year}-${year + 1}`, startDate: `${year}-04-01`, endDate: `${year + 1}-03-31`, description: '' });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (r: SessionRow) => {
    if (!canManage) return;
    setEditing(r);
    setForm({ name: r.name, startDate: r.startDate, endDate: r.endDate, description: r.description || '' });
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
  };

  const editLock = editing ? evaluateEdit(editing, editing.status, { name: '__lock_probe__' }, editing.studentCount, editing.history) : null;
  const nameLocked = !!editing && (editing.status === 'ARCHIVE' || !!(editLock && !editLock.ok));
  const datesLocked = !!editing && editing.status === 'ARCHIVE';

  const saveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const changedFields = !editing || form.name.trim() !== editing.name || form.startDate !== editing.startDate || form.endDate !== editing.endDate;
    const errors = changedFields ? validateSessionInput(form, rows, editing?.id) : [];
    if (errors.length) {
      setFormError(errors[0]);
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        const saved = await api.updateAcademicSession(editing.id, {
          name: form.name.trim(),
          startDate: form.startDate,
          endDate: form.endDate,
          description: form.description,
        });
        say('ok', `Session ${saved.name} updated.`);
        if (saved.name !== editing.name && editing.status === 'ACTIVE') onSessionActivated?.(saved.name);
      } else {
        const saved = await api.createAcademicSession({
          name: form.name.trim(),
          startDate: form.startDate,
          endDate: form.endDate,
          description: form.description,
        });
        say('ok', `Session ${saved.name} created.`);
      }
      closeForm();
      await load();
    } catch (err: any) {
      setFormError(err?.message || 'The session could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  // ---- Status changes (Set Active / Set Inactive / Archive) ---------------------------------------
  /** Where each session lands if the change is confirmed, so the admin sees the effect first. */
  const switchPreview = useMemo(() => {
    if (!statusChange || !overview) return [];
    const { row, to } = statusChange;
    if (to !== 'ACTIVE') return [{ name: row.name, from: row.status, to }];
    return planActivation(rows, row.id, overview.today).map((c) => ({ name: c.name, from: c.from, to: c.to }));
  }, [statusChange, overview, rows]);

  const confirmStatusChange = async () => {
    if (!statusChange) return;
    const { row, to } = statusChange;
    setBusy(true);
    try {
      const { session, activatedStudents, unchanged } = await api.setAcademicSessionStatus(row.id, to);
      if (to === 'ACTIVE') {
        onSelectSession(session.name);
        onSessionActivated?.(session.name);
      }
      say(
        'ok',
        unchanged
          ? `${session.name} is already ${STATUS_LABEL[to]}.`
          : to === 'ACTIVE'
            ? `${session.name} is now the active session.` + (activatedStudents ? ` ${formatCount(activatedStudents)} advance-admitted students became active.` : '')
            : `${session.name} is now ${STATUS_LABEL[to]}.`
      );
      setStatusChange(null);
      await load();
    } catch (err: any) {
      setStatusChange(null);
      say('error', err?.message || 'The session status could not be changed.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  /** The status buttons a row offers, from what the server says is allowed. A refused move stays visible, disabled, with the reason. */
  const statusButtons = (r: SessionRow): Array<{ to: SessionStatus; label: string; ok: boolean; reason: string; tone: 'go' | 'plain' }> => {
    if (r.status === 'ACTIVE') {
      const out: Array<{ to: SessionStatus; label: string; ok: boolean; reason: string; tone: 'go' | 'plain' }> = [];
      if (overview?.needsRepair && r.transitions.ACTIVE.ok) out.push({ to: 'ACTIVE', label: 'Confirm Active', ok: true, reason: '', tone: 'go' });
      out.push({ to: 'INACTIVE', label: 'Set Inactive', ok: r.transitions.INACTIVE.ok, reason: r.transitions.INACTIVE.reason, tone: 'plain' });
      return out;
    }
    if (r.status === 'ARCHIVE') {
      return [{ to: 'INACTIVE', label: 'Set Inactive', ok: r.transitions.INACTIVE.ok, reason: r.transitions.INACTIVE.reason, tone: 'plain' }];
    }
    const out: Array<{ to: SessionStatus; label: string; ok: boolean; reason: string; tone: 'go' | 'plain' }> = [
      { to: 'ACTIVE', label: 'Set Active', ok: r.transitions.ACTIVE.ok, reason: r.transitions.ACTIVE.reason, tone: 'go' },
    ];
    if (r.tenure === 'COMPLETED') out.push({ to: 'ARCHIVE', label: 'Archive', ok: r.transitions.ARCHIVE.ok, reason: r.transitions.ARCHIVE.reason, tone: 'plain' });
    return out;
  };

  // ---- Delete ----------------------------------------------------------------------------------
  const askDelete = (r: SessionRow) => {
    if (!canManage) return;
    if (!r.canDelete) setBlocked(r.deleteBlock);
    else setToDelete(r);
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api.deleteAcademicSession(toDelete.id);
      say('ok', `Session ${toDelete.name} deleted.`);
      setToDelete(null);
      await load();
    } catch (err: any) {
      setToDelete(null);
      setBlocked(err?.message || 'The session could not be deleted.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  // ---- Render ----------------------------------------------------------------------------------
  const filterPills: Array<{ key: Filter; label: string; count: number; dot: string; on: string }> = [
    { key: 'ALL', label: 'All Sessions', count: counts.total, dot: 'bg-blue-600', on: 'bg-blue-50 text-blue-900 border-blue-300' },
    { key: 'ACTIVE', label: 'Active', count: counts.active, dot: 'bg-emerald-600', on: 'bg-emerald-50 text-emerald-900 border-emerald-300' },
    { key: 'INACTIVE', label: 'Inactive', count: counts.inactive, dot: 'bg-blue-400', on: 'bg-blue-50 text-blue-900 border-blue-300' },
    { key: 'ARCHIVE', label: 'Archive', count: counts.archive, dot: 'bg-slate-500', on: 'bg-slate-100 text-slate-900 border-slate-300' },
  ];

  const rowActions = (r: SessionRow) => (
    <div className="flex items-center justify-end gap-1.5 flex-wrap">
      {canManage &&
        statusButtons(r).map((b) => (
          <button
            key={b.to}
            type="button"
            disabled={!b.ok}
            title={b.ok ? undefined : b.reason}
            onClick={() => setStatusChange({ row: r, to: b.to })}
            className={
              b.tone === 'go'
                ? 'px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold transition-colors'
                : 'px-2.5 py-1.5 border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:text-slate-400 disabled:bg-slate-50 disabled:cursor-not-allowed rounded-lg text-xs font-semibold transition-colors'
            }
          >
            {b.label}
          </button>
        ))}
      <button
        type="button"
        onClick={() => setViewing(r)}
        aria-label={`View session ${r.name}`}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-blue-200 text-blue-800 hover:bg-blue-50 rounded-lg text-xs font-semibold transition-colors"
      >
        <Eye className="w-3.5 h-3.5" aria-hidden /> View
      </button>
      {canManage && (
        <>
          <button
            type="button"
            onClick={() => openEdit(r)}
            aria-label={`Edit session ${r.name}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-blue-200 text-blue-800 hover:bg-blue-50 rounded-lg text-xs font-semibold transition-colors"
          >
            <Edit2 className="w-3.5 h-3.5" aria-hidden /> Edit
          </button>
          <button
            type="button"
            onClick={() => askDelete(r)}
            aria-label={`Delete session ${r.name}`}
            className="p-2 border border-red-200 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden />
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Title and create */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 text-blue-800 rounded-xl">
            <GraduationCap className="w-6 h-6" aria-hidden />
          </div>
          <div>
            <h3 className="text-lg font-bold text-blue-950">Academic Sessions</h3>
            <p className="text-xs text-slate-500">Manage academic sessions for your school</p>
          </div>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={openCreate}
            disabled={!overview}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white rounded-xl text-sm font-bold shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden /> Create New Session
          </button>
        ) : (
          <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 border border-slate-200 self-start">Read Only</span>
        )}
      </div>

      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-xl flex items-center justify-between gap-3 text-xs font-semibold border ${
            notice.kind === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden /> : <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" aria-hidden />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message" className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loadError && !overview && (
        <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-3 text-sm text-red-900">
          <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> {loadError}</span>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-200 rounded-lg text-xs font-bold hover:bg-red-100">
            <RefreshCw className="w-3.5 h-3.5" aria-hidden /> Try again
          </button>
        </div>
      )}

      {!overview && !loadError && (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Loading academic sessions
        </div>
      )}

      {overview && (
        <>
          {/* Context selector + category filter */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center gap-2.5">
              <label htmlFor="session-context" className="text-sm font-bold text-blue-950 whitespace-nowrap">Academic Session:</label>
              <select
                id="session-context"
                value={selectedSession}
                onChange={(e) => onSelectSession(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm font-semibold text-blue-950 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {rows.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name} ({STATUS_LABEL[r.status]})
                  </option>
                ))}
              </select>
            </div>
            <div className="relative w-full lg:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden />
              <input
                type="search"
                aria-label="Search session name or notes"
                placeholder="Search session name or notes..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter sessions by category">
              {filterPills.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={filter === p.key}
                  onClick={() => setFilter(p.key)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-semibold transition-colors ${
                    filter === p.key ? p.on : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${p.dot}`} aria-hidden />
                  {p.label}
                  <span className="text-xs opacity-70">{p.count}</span>
                </button>
              ))}
            </div>
          </div>

          {overview.warnings.length > 0 && (
            <div role="status" className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
              <p className="font-bold flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden /> Session data needs attention</p>
              {overview.warnings.map((w) => <p key={w}>{w}</p>)}
              <p>Nothing was changed automatically. {canManage ? 'Use the Confirm Active or Set Active button on the correct session to fix it.' : 'Ask an administrator to fix it.'}</p>
            </div>
          )}

          {/* The active session, prominent */}
          {active ? (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-9 h-9 text-emerald-600 shrink-0" aria-hidden />
                  <div>
                    <p className="text-base sm:text-lg font-bold text-emerald-900">{active.name} is currently Active Session</p>
                    <p className="text-sm text-emerald-900/80 mt-0.5">
                      {formatDate(active.startDate)} to {formatDate(active.endDate)}
                    </p>
                    <p className="text-sm text-slate-700 mt-0.5 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-slate-500" aria-hidden />
                      <span>{formatCount(active.studentCount)} {active.studentCount === 1 ? 'student' : 'students'} enrolled in this session</span>
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/70 border border-emerald-200 text-emerald-800 rounded-full text-xs font-bold self-start sm:self-center">
                  <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden /> Active
                </span>
              </div>
              {activeEnded && (
                <p className="mt-3 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-px" aria-hidden />
                  This session ended on {formatDate(active.endDate)}. It stays active until you set the next session active.
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
              No academic session exists yet. {canManage ? 'Create the first session; it becomes active.' : 'Ask an administrator to create one.'}
            </div>
          )}

          {/* Table (md and up) */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-blue-950 font-bold">
                    <th scope="col" className="py-3.5 px-4 w-12">#</th>
                    <th scope="col" className="py-3.5 px-4">Session Name</th>
                    <th scope="col" className="py-3.5 px-4">Start Date</th>
                    <th scope="col" className="py-3.5 px-4">End Date</th>
                    <th scope="col" className="py-3.5 px-4">Status</th>
                    <th scope="col" className="py-3.5 px-4">Students</th>
                    <th scope="col" className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visible.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        {rows.length === 0 ? 'No academic sessions yet.' : `No ${STATUS_LABEL[filter as SessionStatus]?.toLowerCase() || ''} sessions.`}
                      </td>
                    </tr>
                  ) : (
                    visible.map((r, i) => (
                      <tr key={r.id} className={r.status === 'ACTIVE' ? 'bg-emerald-50/40' : selectedSession === r.name ? 'bg-blue-50/40' : ''}>
                        <td className="py-3.5 px-4 font-semibold text-slate-700">{i + 1}</td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-blue-950">{r.name}</span>
                            {r.status === 'ACTIVE' && <span className="px-2.5 py-0.5 bg-blue-100 text-blue-800 text-xs font-semibold rounded-full">Current</span>}
                            {r.status !== 'ACTIVE' && selectedSession === r.name && <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 text-xs font-semibold rounded-full">Viewing</span>}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">{formatDate(r.startDate)}</td>
                        <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">{formatDate(r.endDate)}</td>
                        <td className="py-3.5 px-4"><StatusBadge status={r.status} /></td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1.5 text-slate-800 font-semibold">
                            <Users className="w-4 h-4 text-blue-700" aria-hidden /> {formatCount(r.studentCount)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">{rowActions(r)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cards (below md) */}
          <div className="md:hidden space-y-3">
            {visible.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                {rows.length === 0 ? 'No academic sessions yet.' : `No ${STATUS_LABEL[filter as SessionStatus]?.toLowerCase() || ''} sessions.`}
              </div>
            ) : (
              visible.map((r) => (
                <div key={r.id} className={`bg-white rounded-2xl border p-4 space-y-3 ${r.status === 'ACTIVE' ? 'border-emerald-300' : 'border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-blue-950 text-base">{r.name}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="text-xs text-slate-600 flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5 text-slate-400" aria-hidden />
                    {formatDate(r.startDate)} to {formatDate(r.endDate)}
                  </p>
                  <p className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-blue-700" aria-hidden /> {formatCount(r.studentCount)} {r.studentCount === 1 ? 'student' : 'students'}
                  </p>
                  {rowActions(r)}
                </div>
              ))
            )}
          </div>

          {/* Rules in plain words */}
          <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-2xl flex items-start gap-3">
            <Info className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden />
            <div className="text-sm text-blue-950 space-y-1.5">
              <p className="font-bold">Important Notes:</p>
              <ul className="space-y-1 text-blue-900/90">
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden /> Only sessions with 0 students and no saved records can be deleted.</li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden /> When you set another session Active, the previous one moves to Archive if it has ended, or Inactive if it has not. Only completed sessions can be archived. Students, attendance, fees and exam history stay as they were.</li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden /> Only one session can be Active at a time, and one always stays Active. Upcoming sessions stay Inactive until you set them Active.</li>
              </ul>
            </div>
          </div>
        </>
      )}

      {/* View */}
      {viewing && (
        <Dialog label={`Session ${viewing.name}`} onClose={() => setViewing(null)}>
          <div className="flex items-center justify-between p-5 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-bold text-blue-950">Session {viewing.name}</h3>
              <StatusBadge status={viewing.status} />
            </div>
            <button type="button" onClick={() => setViewing(null)} aria-label="Close" className="text-slate-400 hover:text-slate-700 p-1"><X className="w-5 h-5" /></button>
          </div>
          <dl className="p-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div><dt className="text-xs text-slate-500">Start date</dt><dd className="font-semibold text-slate-900">{formatDate(viewing.startDate)}</dd></div>
            <div><dt className="text-xs text-slate-500">End date</dt><dd className="font-semibold text-slate-900">{formatDate(viewing.endDate)}</dd></div>
            <div><dt className="text-xs text-slate-500">Students enrolled</dt><dd className="font-semibold text-slate-900">{formatCount(viewing.studentCount)}</dd></div>
            <div>
              <dt className="text-xs text-slate-500">Tenure</dt>
              <dd className="font-semibold text-slate-900">{viewing.tenure === 'RUNNING' ? 'Running' : viewing.tenure === 'UPCOMING' ? 'Not started' : 'Completed'}</dd>
            </div>
            <div><dt className="text-xs text-slate-500">Attendance records</dt><dd className="font-semibold text-slate-900">{formatCount(viewing.history.attendance)}</dd></div>
            <div><dt className="text-xs text-slate-500">Fee records</dt><dd className="font-semibold text-slate-900">{formatCount(viewing.history.fees)}</dd></div>
            <div><dt className="text-xs text-slate-500">Exams</dt><dd className="font-semibold text-slate-900">{formatCount(viewing.history.exams)}</dd></div>
            <div><dt className="text-xs text-slate-500">Marks entries</dt><dd className="font-semibold text-slate-900">{formatCount(viewing.history.marks)}</dd></div>
            {viewing.description && (
              <div className="col-span-2"><dt className="text-xs text-slate-500">Note</dt><dd className="text-slate-800">{viewing.description}</dd></div>
            )}
          </dl>
          <div className="px-5 pb-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { onSelectSession(viewing.name); setViewing(null); }}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-sm font-bold"
            >
              Use for Academics screens
            </button>
          </div>
        </Dialog>
      )}

      {/* Create / edit */}
      {formOpen && (
        <Dialog label={editing ? 'Edit academic session' : 'Create academic session'} onClose={closeForm} wide>
          <div className="flex items-center justify-between p-5 border-b border-slate-200 bg-slate-50/70">
            <h3 className="text-base font-bold text-blue-950">{editing ? `Edit session ${editing.name}` : 'Create New Session'}</h3>
            <button type="button" onClick={closeForm} aria-label="Close" className="text-slate-400 hover:text-slate-700 p-1"><X className="w-5 h-5" /></button>
          </div>
          <form onSubmit={saveForm} className="p-5 space-y-4 text-sm">
            {formError && (
              <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-2 font-semibold text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> {formError}
              </div>
            )}
            <div>
              <label htmlFor="ses-name" className="block text-slate-700 font-bold mb-1">Session name</label>
              <input
                id="ses-name"
                type="text"
                value={form.name}
                disabled={nameLocked}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="2027-2028"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
              />
              {nameLocked ? (
                <p className="text-xs text-slate-500 mt-1">The name is fixed because students or records already refer to this session.</p>
              ) : (
                <p className="text-xs text-slate-500 mt-1">Two consecutive years, for example 2027-2028.</p>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ses-start" className="block text-slate-700 font-bold mb-1">Start date</label>
                <input id="ses-start" type="date" value={form.startDate} disabled={datesLocked} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 disabled:text-slate-500" />
              </div>
              <div>
                <label htmlFor="ses-end" className="block text-slate-700 font-bold mb-1">End date</label>
                <input id="ses-end" type="date" value={form.endDate} disabled={datesLocked} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 disabled:text-slate-500" />
              </div>
            </div>
            {datesLocked && <p className="text-xs text-slate-500 -mt-2">Archived sessions keep their name and dates. Only the note can change.</p>}
            <div>
              <label htmlFor="ses-note" className="block text-slate-700 font-bold mb-1">Note (optional)</label>
              <textarea id="ses-note" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            {!editing && (
              <p className="text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-lg p-2.5">
                {rows.length === 0
                  ? 'This is the first session. It is saved as Active only when it is the session already set in School Settings; otherwise it is saved as Inactive and you can use Set Active.'
                  : 'A new session is saved as Inactive. The active session does not change; use Set Active when you want to switch.'}
              </p>
            )}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
              <button type="button" onClick={closeForm} className="px-4 py-2 border border-slate-300 text-slate-700 font-bold rounded-xl hover:bg-slate-100">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-bold rounded-xl inline-flex items-center gap-2">
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} {editing ? 'Save changes' : 'Create session'}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Confirm a status change */}
      {statusChange && (
        <Dialog label={`Change status of ${statusChange.row.name}`} onClose={() => !busy && setStatusChange(null)}>
          <div className="p-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto"><CheckCircle2 className="w-6 h-6" aria-hidden /></div>
            <div className="text-center">
              <h3 className="text-base font-bold text-blue-950">
                {statusChange.to === 'ACTIVE'
                  ? `Set ${statusChange.row.name} as the active session?`
                  : statusChange.to === 'ARCHIVE'
                    ? `Archive session ${statusChange.row.name}?`
                    : `Set session ${statusChange.row.name} Inactive?`}
              </h3>
              <p className="text-sm text-slate-600 mt-1.5">
                {statusChange.to === 'ACTIVE'
                  ? `Admissions, attendance, fees, timetable and exams will use ${statusChange.row.name} from now on. The current active session is moved out of Active.`
                  : statusChange.to === 'ARCHIVE'
                    ? 'The session stays available for history and reports. You can take it out of the archive later.'
                    : 'The session is taken out of the archive. It can then be set Active if it has not ended.'}
              </p>
            </div>
            {switchPreview.length > 0 && (
              <ul className="text-sm border border-slate-200 rounded-xl divide-y divide-slate-100">
                {switchPreview.map((p) => (
                  <li key={p.name} className="flex items-center justify-between px-3 py-2">
                    <span className="font-semibold text-blue-950">{p.name}</span>
                    <span className="text-slate-600">{STATUS_LABEL[p.from]} to <strong>{STATUS_LABEL[p.to]}</strong></span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              No history changes. Students, attendance, fees and exam results keep the session they were saved under.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button type="button" disabled={busy} onClick={() => setStatusChange(null)} className="px-4 py-2 border border-slate-300 text-slate-700 font-bold rounded-xl hover:bg-slate-100 text-sm">Cancel</button>
              <button type="button" disabled={busy} onClick={confirmStatusChange} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm inline-flex items-center gap-2">
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}{' '}
                {statusChange.to === 'ACTIVE' ? 'Set Active' : statusChange.to === 'ARCHIVE' ? 'Archive' : 'Set Inactive'}
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Confirm delete (empty sessions only) */}
      {toDelete && (
        <Dialog label={`Delete session ${toDelete.name}`} onClose={() => !busy && setToDelete(null)}>
          <div className="p-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto"><Trash2 className="w-6 h-6" aria-hidden /></div>
            <div>
              <h3 className="text-base font-bold text-blue-950">Delete session {toDelete.name}?</h3>
              <p className="text-sm text-slate-600 mt-1.5">This session has no students and no saved records. Deleting it cannot be undone.</p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <button type="button" disabled={busy} onClick={() => setToDelete(null)} className="px-4 py-2 border border-slate-300 text-slate-700 font-bold rounded-xl hover:bg-slate-100 text-sm">Cancel</button>
              <button type="button" disabled={busy} onClick={confirmDelete} className="px-5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold rounded-xl text-sm inline-flex items-center gap-2">
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Delete Session
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Delete refused */}
      {blocked && (
        <Dialog label="Cannot delete session" onClose={() => setBlocked(null)}>
          <div className="p-6 space-y-3 text-center relative">
            <button type="button" onClick={() => setBlocked(null)} aria-label="Close" className="absolute right-4 top-4 text-slate-500 hover:text-slate-900"><X className="w-5 h-5" /></button>
            <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto" aria-hidden />
            <h3 className="text-lg font-bold text-blue-950">Cannot Delete Session</h3>
            <p className="text-sm text-slate-700">{blocked}</p>
            <button type="button" autoFocus onClick={() => setBlocked(null)} className="mt-2 px-10 py-2 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-xl text-sm">OK</button>
          </div>
        </Dialog>
      )}
    </div>
  );
};
