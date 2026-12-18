import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MoreVertical,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Homework, HomeworkPageResult, User } from '../../types';
import { api, HomeworkClassOption } from '../../services/api';
import { apiFetch } from '../../services/apiConfig';
import { fileUploadService, UploadResult } from '../../services/fileUploadService';
import { FileUploadComponent } from '../common/FileUploadComponent';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { formatDisplayDate } from '../../utils/parentPortalRules';
import { kolkataDate } from '../../utils/parentFeeSummary';
import { homeworkRowState, resolveClock, validateHomeworkDateRange, HOMEWORK_RETENTION_DAYS } from '../../utils/homeworkLifecycle';

interface Props {
  currentUser: User;
}

const WRITE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ADMIN', 'TEACHER'];
const PAGE_SIZES = [10, 20, 50];

type When = 'CURRENT' | 'ALL' | 'ARCHIVED';
type StatusFilter = '' | 'ACTIVE' | 'DUE_TODAY';
type DateField = 'ASSIGNED' | 'DUE';
type RowState = 'ACTIVE' | 'DUE_TODAY' | 'ARCHIVED';

const STATE_UI: Record<RowState, { label: string; dot: string; cls: string }> = {
  ACTIVE: { label: 'Active', dot: 'bg-emerald-500', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  DUE_TODAY: { label: 'Due today', dot: 'bg-amber-500', cls: 'bg-amber-50 text-amber-900 border-amber-200' },
  ARCHIVED: { label: 'Archived', dot: 'bg-slate-400', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

// The server works out the state (archived by hand, or past 5:00 PM on the due date); the same rule is the fallback.
const rowState = (h: Homework): RowState => h.state || homeworkRowState(h, Date.now());

/** Compact day + month (e.g. "08 Dec") for the table; the full date stays in the tooltip. */
const shortDate = (d?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
  if (!m) return String(d || '—');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${m[3]} ${months[Number(m[2]) - 1]}`;
};

/** 1 … 4 5 6 … 20 — always first, last and the neighbours of the current page. */
const pageWindow = (page: number, total: number): (number | '…')[] => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, total, page - 1, page, page + 1]);
  const nums = Array.from(set).filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
};

interface FormState {
  classId: string;
  section: string;
  subjectId: string;
  title: string;
  instructions: string;
  assignedDate: string;
  dueDate: string;
  attachmentFileKey: string;
  attachmentName: string;
  attachmentSize?: number;
}

const emptyForm = (today: string): FormState => ({
  classId: '',
  section: '',
  subjectId: '',
  title: '',
  instructions: '',
  assignedDate: today,
  dueDate: '',
  attachmentFileKey: '',
  attachmentName: '',
});

export const HomeworkView: React.FC<Props> = ({ currentUser }) => {
  const canWrite = WRITE_ROLES.includes(currentUser.role);
  const today = kolkataDate(new Date());

  // One page of rows + the summary counts, straight from the server (never the whole list).
  const [data, setData] = useState<HomeworkPageResult | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const seq = useRef(0);

  // Filters (all applied on the server)
  const [fClass, setFClass] = useState('');
  const [fSection, setFSection] = useState('');
  const [fSubject, setFSubject] = useState('');
  const [fWhen, setFWhen] = useState<When>('CURRENT');
  const [fStatus, setFStatus] = useState<StatusFilter>('');
  const [fDateField, setFDateField] = useState<DateField>('ASSIGNED');
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Options for the form + filter drop-downs (class -> section -> subject), server-scoped to the user
  const [options, setOptions] = useState<HomeworkClassOption[]>([]);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  // Form / delete / row menu state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Homework | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm(today));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploaderKey, setUploaderKey] = useState(0);
  const [deleting, setDeleting] = useState<Homework | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  // Debounce the search box so typing does not fire a request per key.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const dateRangeError = validateHomeworkDateRange(fFrom, fTo);

  const load = useCallback(
    async (silent = false) => {
      if (dateRangeError) return; // the message is shown under the date filter; nothing is requested for a bad range
      const mine = ++seq.current;
      if (!silent) setLoadState('loading');
      try {
        const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize), when: fWhen });
        if (fStatus) qs.set('status', fStatus);
        if (fClass) qs.set('classId', fClass);
        if (fSection) qs.set('section', fSection);
        if (fSubject) qs.set('subjectId', fSubject);
        if (search) qs.set('search', search);
        if (fFrom || fTo) {
          qs.set('dateField', fDateField);
          if (fFrom) qs.set('from', fFrom);
          if (fTo) qs.set('to', fTo);
        }
        const res = await apiFetch(`/api/homework?${qs.toString()}`);
        if (mine !== seq.current) return;
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as HomeworkPageResult;
        if (!body || !Array.isArray(body.items)) throw new Error('bad shape');
        setData(body);
        if (body.page !== page) setPage(body.page); // the last page shrank (e.g. after a delete)
        setLoadState('ready');
      } catch {
        if (mine !== seq.current) return;
        setLoadState('error');
      }
    },
    [page, pageSize, fWhen, fStatus, fClass, fSection, fSubject, search, fDateField, fFrom, fTo, dateRangeError]
  );

  const loadOptions = useCallback(async () => {
    if (!canWrite) return;
    const res = await api.fetchHomeworkOptions();
    setOptions(res.classes);
    setOptionsError(res.ok ? null : res.error || 'Could not load your classes.');
  }, [canWrite]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  // Homework closes at 5:00 PM on its due date. Reload when the clock crosses 5:00 PM or midnight (India time)
  // so an open screen drops it from Active without a manual refresh.
  useEffect(() => {
    const key = () => {
      const c = resolveClock(Date.now());
      return `${c.today}|${c.pastCutoff ? 'after' : 'before'}`;
    };
    let last = key();
    const timer = setInterval(() => {
      const now = key();
      if (now !== last) {
        last = now;
        load(true);
      }
    }, 30 * 1000);
    return () => clearInterval(timer);
  }, [load]);

  useRealtimeListener(['HOMEWORK', 'CLASS', 'SUBJECT'], () => {
    load(true);
    loadOptions();
  });

  // Close the row menu on any outside click / Escape.
  useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('click', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', key);
    };
  }, [menuFor]);

  // ---- Derived data ----
  const items = data?.items || [];
  const summary = data?.summary || { active: 0, dueToday: 0, archived: 0 };
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const showFrom = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const showTo = Math.min(total, page * pageSize);
  const todayServer = data?.today || today;

  const filterSections = useMemo(() => options.find((c) => c.classId === fClass)?.sections || [], [options, fClass]);
  const filterSubjects = useMemo(() => {
    const m = new Map<string, string>();
    const scope = options
      .filter((c) => !fClass || c.classId === fClass)
      .flatMap((c) => c.sections.filter((s) => !fSection || s.name === fSection));
    scope.forEach((sec) => sec.subjects.forEach((sub) => m.set(sub.id, sub.name)));
    return Array.from(m.entries()).map(([id, name]) => ({ id, name }));
  }, [options, fClass, fSection]);

  const formSections = useMemo(() => options.find((c) => c.classId === form.classId)?.sections || [], [options, form.classId]);
  const formSubjects = useMemo(() => formSections.find((s) => s.name === form.section)?.subjects || [], [formSections, form.section]);
  const studentCount = useMemo(() => formSections.find((s) => s.name === form.section)?.studentCount, [formSections, form.section]);
  const dueError = form.dueDate && form.dueDate < form.assignedDate ? 'Due date cannot be before the assigned date.' : null;

  const resetToFirstPage = () => setPage(1);

  // ---- Actions ----
  const openCreate = () => {
    setEditing(null);
    const first = options.length === 1 ? options[0] : undefined;
    const sec = first && first.sections.length === 1 ? first.sections[0] : undefined;
    setForm({
      ...emptyForm(today),
      classId: first?.classId || '',
      section: sec?.name || '',
      subjectId: sec && sec.subjects.length === 1 ? sec.subjects[0].id : '',
    });
    setFormError(null);
    setUploading(false);
    setUploaderKey((k) => k + 1);
    setFormOpen(true);
  };

  const openEdit = (h: Homework) => {
    setEditing(h);
    setForm({
      classId: h.classId,
      section: h.section,
      subjectId: h.subjectId || '',
      title: h.title,
      instructions: h.instructions || '',
      assignedDate: h.assignedDate,
      dueDate: h.dueDate,
      attachmentFileKey: h.attachmentFileKey || '',
      attachmentName: h.attachmentName || '',
      attachmentSize: h.attachmentSize,
    });
    setFormError(null);
    setUploading(false);
    setUploaderKey((k) => k + 1);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditing(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (uploading) return setFormError('Please wait for the attachment to finish uploading.');
    const title = form.title.trim();
    const instructions = form.instructions.trim();
    if (!form.classId) return setFormError('Select a class.');
    if (!form.section) return setFormError('Select a section.');
    if (!form.subjectId) return setFormError('Select a subject.');
    if (title.length < 3) return setFormError('Enter a title of at least 3 characters.');
    if (!instructions) return setFormError('Enter the instructions for students.');
    if (!form.assignedDate) return setFormError('Select the assigned date.');
    if (!form.dueDate) return setFormError('Select a due date.');
    if (form.dueDate < form.assignedDate) return setFormError('Due date cannot be before the assigned date.');
    setFormError(null);
    setSaving(true);
    const res = await api.saveHomeworkAsync(
      {
        classId: form.classId,
        section: form.section,
        subjectId: form.subjectId,
        title,
        instructions,
        assignedDate: form.assignedDate,
        dueDate: form.dueDate,
        attachmentFileKey: form.attachmentFileKey,
        attachmentName: form.attachmentName,
        attachmentSize: form.attachmentSize,
      },
      editing?.id
    );
    setSaving(false);
    if (!res.success) {
      setFormError(res.error || 'Could not save homework.');
      return;
    }
    setFormOpen(false);
    setEditing(null);
    setNotice({ type: 'success', text: editing ? 'Homework updated.' : 'Homework assigned.' });
    if (!editing) setPage(1);
    load(true);
  };

  const confirmDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    const res = await api.deleteHomeworkAsync(deleting.id);
    setDeleteBusy(false);
    if (res.success) {
      setNotice({ type: 'success', text: 'Homework deleted.' });
      setDeleting(null);
      load(true);
    } else {
      setNotice({ type: 'error', text: res.error || 'Could not delete homework.' });
      setDeleting(null);
    }
  };

  const toggleArchive = async (h: Homework) => {
    if (rowBusy) return;
    setMenuFor(null);
    setRowBusy(h.id);
    const res = await api.setHomeworkArchivedAsync(h.id, !h.archived);
    setRowBusy(null);
    if (res.success) {
      setNotice({ type: 'success', text: h.archived ? 'Homework restored.' : `Homework archived. It is kept in the Archive for ${HOMEWORK_RETENTION_DAYS} days, then removed.` });
      load(true);
    } else {
      setNotice({ type: 'error', text: res.error || 'Could not update homework.' });
    }
  };

  const onAttachment = (r: UploadResult) => {
    setForm((f) => ({ ...f, attachmentFileKey: r.fileKey, attachmentName: r.originalFileName, attachmentSize: r.fileSize }));
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const busy = loadState === 'loading';
  const inputCls =
    'w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500';
  const labelCls = 'block text-xs font-bold text-slate-700 mb-1';
  const emptyAll = total === 0 && !search && !fClass && !fSection && !fSubject && !fStatus && !fFrom && !fTo;

  const SummaryCard: React.FC<{ id: StatusFilter; label: string; value: number; icon: React.ReactNode; tone: string }> = ({ id, label, value, icon, tone }) => (
    <button
      type="button"
      onClick={() => {
        setFStatus(fStatus === id ? '' : id);
        if (fWhen === 'ARCHIVED') setFWhen('CURRENT');
        resetToFirstPage();
      }}
      aria-pressed={fStatus === id}
      className={`text-left bg-white rounded-2xl border shadow-xs p-4 flex items-center gap-3 transition-colors hover:bg-slate-50 ${
        fStatus === id ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'
      }`}
    >
      <span className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${tone}`}>{icon}</span>
      <span>
        <span className="block text-sm font-semibold text-slate-600">{label}</span>
        <span className="block text-2xl font-extrabold text-slate-900 leading-tight">{data ? value : '–'}</span>
      </span>
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Homework</h1>
            <p className="text-xs text-slate-500">
              {canWrite
                ? currentUser.role === 'TEACHER'
                  ? 'Manage class assignments for your classes, sections and subjects.'
                  : 'Manage class assignments across all classes.'
                : 'Homework assigned to your class and section.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              load();
              loadOptions();
            }}
            disabled={busy}
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              disabled={options.length === 0}
              title={options.length === 0 ? optionsError || 'No classes are assigned to you yet.' : 'Assign new homework'}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              Assign Homework
            </button>
          )}
        </div>
      </div>

      {/* Summary cards (counts come from the server, so they cover every page) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <SummaryCard id="ACTIVE" label="Active" value={summary.active} tone="bg-emerald-100 text-emerald-700" icon={<CheckCircle2 className="w-6 h-6" />} />
        <SummaryCard id="DUE_TODAY" label="Due Today" value={summary.dueToday} tone="bg-amber-100 text-amber-700" icon={<CalendarClock className="w-6 h-6" />} />
        <button
          type="button"
          onClick={() => {
            setFWhen('ARCHIVED');
            setFStatus('');
            resetToFirstPage();
          }}
          aria-pressed={fWhen === 'ARCHIVED'}
          className={`text-left bg-white rounded-2xl border shadow-xs p-4 flex items-center gap-3 transition-colors hover:bg-slate-50 ${fWhen === 'ARCHIVED' ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'}`}
        >
          <span className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 bg-slate-100 text-slate-600"><Archive className="w-6 h-6" /></span>
          <span>
            <span className="block text-sm font-semibold text-slate-600">Archive</span>
            <span className="block text-2xl font-extrabold text-slate-900 leading-tight">{data ? summary.archived : '–'}</span>
          </span>
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-semibold ${
            notice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {notice.text}
        </div>
      )}
      {canWrite && optionsError && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl border bg-amber-50 border-amber-200 text-amber-900 text-xs font-semibold">
          <AlertCircle className="w-4 h-4" />
          {optionsError}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3 sm:p-4 flex flex-wrap items-end gap-3">
        {canWrite && (
          <>
            <div className="min-w-[130px]">
              <label className={labelCls} htmlFor="hw-f-class">Class</label>
              <select
                id="hw-f-class"
                value={fClass}
                onChange={(e) => {
                  setFClass(e.target.value);
                  setFSection('');
                  setFSubject('');
                  resetToFirstPage();
                }}
                className={inputCls}
              >
                <option value="">All Classes</option>
                {options.map((c) => (
                  <option key={c.classId} value={c.classId}>{c.className}</option>
                ))}
              </select>
            </div>
            <div className="min-w-[100px]">
              <label className={labelCls} htmlFor="hw-f-section">Section</label>
              <select
                id="hw-f-section"
                value={fSection}
                disabled={!fClass}
                onChange={(e) => {
                  setFSection(e.target.value);
                  setFSubject('');
                  resetToFirstPage();
                }}
                className={inputCls}
              >
                <option value="">All</option>
                {filterSections.map((s) => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="min-w-[140px]">
              <label className={labelCls} htmlFor="hw-f-subject">Subject</label>
              <select
                id="hw-f-subject"
                value={fSubject}
                onChange={(e) => {
                  setFSubject(e.target.value);
                  resetToFirstPage();
                }}
                className={inputCls}
              >
                <option value="">All Subjects</option>
                {filterSubjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </>
        )}
        <div className="min-w-[120px]">
          <label className={labelCls} htmlFor="hw-f-datefield">Date</label>
          <select
            id="hw-f-datefield"
            value={fDateField}
            onChange={(e) => {
              setFDateField(e.target.value as DateField);
              resetToFirstPage();
            }}
            className={inputCls}
          >
            <option value="ASSIGNED">Assigned on</option>
            <option value="DUE">Due on</option>
          </select>
        </div>
        <div className="min-w-[140px]">
          <label className={labelCls} htmlFor="hw-f-from">From</label>
          <input
            id="hw-f-from"
            type="date"
            value={fFrom}
            max={fTo || undefined}
            onChange={(e) => {
              setFFrom(e.target.value);
              resetToFirstPage();
            }}
            className={inputCls}
          />
        </div>
        <div className="min-w-[140px]">
          <label className={labelCls} htmlFor="hw-f-to">To</label>
          <input
            id="hw-f-to"
            type="date"
            value={fTo}
            min={fFrom || undefined}
            onChange={(e) => {
              setFTo(e.target.value);
              resetToFirstPage();
            }}
            className={inputCls}
          />
        </div>
        {(fFrom || fTo) && (
          <button
            type="button"
            onClick={() => {
              setFFrom('');
              setFTo('');
              resetToFirstPage();
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <X className="w-3.5 h-3.5" /> Clear dates
          </button>
        )}
        <div className="flex-1 min-w-[180px]">
          <label className={labelCls} htmlFor="hw-search">Search</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="hw-search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search homework"
              className={`${inputCls} pl-9`}
            />
          </div>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Show homework">
          {(canWrite ? (['CURRENT', 'ALL', 'ARCHIVED'] as const) : (['CURRENT', 'ALL'] as const)).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setFWhen(f);
                setFStatus('');
                resetToFirstPage();
              }}
              aria-pressed={fWhen === f}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold ${fWhen === f ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {f === 'CURRENT' ? 'Active' : f === 'ALL' ? 'All' : 'Archive'}
            </button>
          ))}
        </div>
      </div>

      {dateRangeError && (
        <div role="alert" className="flex items-center gap-2 px-4 py-3 rounded-xl border bg-rose-50 border-rose-200 text-rose-800 text-xs font-semibold">
          <AlertCircle className="w-4 h-4" />
          {dateRangeError}
        </div>
      )}

      {/* Table */}
      {loadState === 'error' ? (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center">
          <p className="text-sm font-bold text-slate-900">Homework could not be loaded</p>
          <p className="text-xs text-slate-500 mt-1">Please check your connection and try again.</p>
          <button type="button" onClick={() => load()} className="mt-3 min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50">
            Try again
          </button>
        </div>
      ) : loadState === 'loading' && !data ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading homework
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
          <p className="text-sm font-bold text-slate-900">{emptyAll ? (fWhen === 'ARCHIVED' ? 'No archived homework' : 'No homework yet') : 'No homework matches these filters'}</p>
          <p className="text-xs text-slate-500 mt-1">
            {emptyAll
              ? fWhen === 'ARCHIVED'
                ? `Homework moves here automatically at 5:00 PM on its due date, or when you archive it. Archived homework is removed after ${HOMEWORK_RETENTION_DAYS} days.`
                : canWrite
                ? 'Use “Assign Homework” to post the first task.'
                : 'Homework posted for your class will appear here.'
              : fWhen === 'CURRENT' && !fStatus
              ? 'Homework moves to the Archive automatically at 5:00 PM on its due date.'
              : 'Clear a filter to see more.'}
          </p>
        </div>
      ) : (
        <div className={`bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden transition-opacity ${busy ? 'opacity-60' : ''}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-bold text-slate-700 border-b border-slate-200">
                  <th className="px-4 py-3">Homework</th>
                  <th className="px-3 py-3">Class &amp; Section</th>
                  <th className="px-3 py-3">Subject</th>
                  <th className="px-3 py-3">Assigned</th>
                  <th className="px-3 py-3">Due Date</th>
                  <th className="px-3 py-3">Status</th>
                  {canWrite && <th className="px-3 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((h) => {
                  const st = STATE_UI[rowState(h)];
                  return (
                    <tr key={h.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 max-w-[280px]">
                        <div className="font-semibold text-slate-900 truncate" title={h.title}>{h.title}</div>
                        {h.attachmentName && (
                          <div className="mt-0.5">
                            {h.attachmentFileKey ? (
                              <a
                                href={fileUploadService.getFileUrl(h.attachmentFileKey)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                              >
                                <Paperclip className="w-3 h-3 shrink-0" />
                                <span className="truncate max-w-[220px]">{h.attachmentName}</span>
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                <Paperclip className="w-3 h-3" /> {h.attachmentName}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-800">{h.className} {h.section}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-800">{h.subjectName}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-700" title={formatDisplayDate(h.assignedDate)}>{shortDate(h.assignedDate)}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-slate-900" title={formatDisplayDate(h.dueDate)}>{shortDate(h.dueDate)}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border ${st.cls}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                        {h.state === 'ARCHIVED' && h.autoDeleteOn && (
                          <span className="block mt-1 text-[10px] text-slate-500" title="Archived homework is removed automatically">
                            Removed on {shortDate(h.autoDeleteOn)}
                          </span>
                        )}
                      </td>
                      {canWrite && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {h.canManage ? (
                            <div className="relative flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEdit(h)}
                                className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-white bg-slate-50"
                              >
                                <Pencil className="w-3.5 h-3.5" /> Edit
                              </button>
                              <button
                                type="button"
                                aria-label={`More actions for ${h.title}`}
                                aria-haspopup="menu"
                                aria-expanded={menuFor === h.id}
                                disabled={rowBusy === h.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMenuFor(menuFor === h.id ? null : h.id);
                                }}
                                className="min-h-[34px] w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {rowBusy === h.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <MoreVertical className="w-4 h-4" />}
                              </button>
                              {menuFor === h.id && (
                                <div role="menu" className="absolute right-0 top-full mt-1 z-20 w-44 bg-white rounded-xl border border-slate-200 shadow-lg py-1 text-left">
                                  {/* Homework past its due time cannot be restored as it is: Edit it and set a new due date. */}
                                  {homeworkRowState({ ...h, archived: false }, Date.now()) !== 'ARCHIVED' && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => toggleArchive(h)}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                    >
                                      {h.archived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                                      {h.archived ? 'Restore' : 'Archive'}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setMenuFor(null);
                                      setDeleting(h);
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="block text-right text-[11px] text-slate-400">View only</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Server-side numbered pagination */}
          <div className="border-t border-slate-200 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-slate-700">
            <span>
              Showing <strong>{showFrom}–{showTo}</strong> of <strong>{total}</strong>
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2">
                Rows per page
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    resetToFirstPage();
                  }}
                  className="min-h-[34px] px-2 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <nav className="inline-flex items-center gap-1" aria-label="Homework pages">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={page <= 1 || busy}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {pageWindow(page, totalPages).map((n, i) =>
                  n === '…' ? (
                    <span key={`gap-${i}`} className="w-6 text-center text-slate-400">…</span>
                  ) : (
                    <button
                      key={n}
                      type="button"
                      aria-label={`Page ${n}`}
                      aria-current={n === page ? 'page' : undefined}
                      disabled={busy}
                      onClick={() => setPage(n)}
                      className={`w-8 h-8 inline-flex items-center justify-center rounded-lg border text-xs font-semibold ${
                        n === page ? 'bg-blue-700 border-blue-700 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {n}
                    </button>
                  )
                )}
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={page >= totalPages || busy}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </nav>
            </div>
          </div>
        </div>
      )}

      {/* Create / edit modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="hw-form-title">
          <form onSubmit={submit} className="bg-white w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between">
              <h2 id="hw-form-title" className="text-base font-bold text-slate-900">
                {editing ? 'Edit Homework' : 'Assign Homework'}
              </h2>
              <button type="button" onClick={closeForm} aria-label="Close" className="p-2 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {formError && (
                <div role="alert" className="flex items-start gap-2 px-3 py-2.5 rounded-xl border bg-rose-50 border-rose-200 text-rose-800 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls} htmlFor="hw-class">Class *</label>
                  <select
                    id="hw-class"
                    value={form.classId}
                    onChange={(e) => setForm({ ...form, classId: e.target.value, section: '', subjectId: '' })}
                    className={inputCls}
                  >
                    <option value="">Select class</option>
                    {options.map((c) => (
                      <option key={c.classId} value={c.classId}>{c.className}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="hw-section">Section *</label>
                  <select
                    id="hw-section"
                    value={form.section}
                    disabled={!form.classId}
                    onChange={(e) => setForm({ ...form, section: e.target.value, subjectId: '' })}
                    className={inputCls}
                  >
                    <option value="">Select section</option>
                    {formSections.map((s) => (
                      <option key={s.name} value={s.name}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="hw-subject">Subject *</label>
                  <select
                    id="hw-subject"
                    value={form.subjectId}
                    disabled={!form.section}
                    onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                    className={inputCls}
                  >
                    <option value="">Select subject</option>
                    {formSubjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              {form.classId && form.section && (
                <p className="flex items-center gap-1.5 -mt-1 text-xs font-semibold text-slate-600" aria-live="polite">
                  <Users className="w-3.5 h-3.5" />
                  {typeof studentCount === 'number'
                    ? `${studentCount} ${studentCount === 1 ? 'student' : 'students'} in this class and section will see this homework.`
                    : 'Student count unavailable.'}
                </p>
              )}
              <div>
                <label className={labelCls} htmlFor="hw-title">Title *</label>
                <input
                  id="hw-title"
                  value={form.title}
                  maxLength={150}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Chapter 4 exercise questions"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="hw-instructions">Instructions *</label>
                <textarea
                  id="hw-instructions"
                  value={form.instructions}
                  maxLength={5000}
                  rows={5}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  placeholder="What should students do?"
                  className={`${inputCls} resize-y`}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls} htmlFor="hw-assigned">Assigned date *</label>
                  <input
                    id="hw-assigned"
                    type="date"
                    value={form.assignedDate}
                    onChange={(e) => setForm({ ...form, assignedDate: e.target.value })}
                    className={inputCls}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">Filled with today’s date.</p>
                </div>
                <div>
                  <label className={labelCls} htmlFor="hw-due">Due date *</label>
                  <input
                    id="hw-due"
                    type="date"
                    min={form.assignedDate}
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    aria-invalid={!!dueError}
                    aria-describedby={dueError ? 'hw-due-err' : undefined}
                    className={`${inputCls} ${dueError ? 'border-rose-400 focus:ring-rose-400' : ''}`}
                  />
                  {dueError && (
                    <p id="hw-due-err" role="alert" className="mt-1 text-[11px] font-semibold text-rose-700">{dueError}</p>
                  )}
                </div>
              </div>
              <div>
                <span className={labelCls}>Attachment (optional)</span>
                {form.attachmentFileKey ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs">
                    <a
                      href={fileUploadService.getFileUrl(form.attachmentFileKey)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline break-all"
                    >
                      <Paperclip className="w-3.5 h-3.5 shrink-0" />
                      {form.attachmentName || form.attachmentFileKey.split('/').pop()}
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, attachmentFileKey: '', attachmentName: '', attachmentSize: undefined });
                        setUploaderKey((k) => k + 1);
                      }}
                      className="shrink-0 font-semibold text-rose-700 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <FileUploadComponent
                    key={uploaderKey}
                    uploadType="homework"
                    acceptedFileTypes=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg"
                    maxSizeMB={15}
                    onUploadComplete={onAttachment}
                    onBusyChange={setUploading}
                  />
                )}
              </div>
            </div>
            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-3 flex justify-end gap-2">
              <button type="button" onClick={closeForm} disabled={saving} className="min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || uploading || !!dueError}
                title={uploading ? 'Wait for the attachment to finish uploading' : undefined}
                className="min-h-[40px] inline-flex items-center gap-2 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {(saving || uploading) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {uploading ? 'Uploading file…' : editing ? 'Save Changes' : 'Assign Homework'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete confirmation */}
      {deleting && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="hw-del-title">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-5">
            <h2 id="hw-del-title" className="text-base font-bold text-slate-900">Delete this homework?</h2>
            <p className="text-xs text-slate-600 mt-2 break-words">
              “{deleting.title}” for {deleting.className} {deleting.section} will be permanently removed for all students. This cannot be undone. Archive keeps it for 30 days before it is removed.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleting(null)} disabled={deleteBusy} className="min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Cancel
              </button>
              <button type="button" onClick={confirmDelete} disabled={deleteBusy} className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:opacity-60">
                {deleteBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
