import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Eye, GraduationCap, Loader2, RefreshCw, Search, User as UserIcon } from 'lucide-react';
import { Homework, HomeworkPageResult, User } from '../../types';
import { apiFetch } from '../../services/apiConfig';
import { useParentChildren } from '../../hooks/useParentChildren';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { resolveClock } from '../../utils/homeworkLifecycle';
import { classSectionLabel } from '../../utils/classLabel';
import { ParentStateBlock } from './ParentChildSwitcher';
import {
  AttachmentChip,
  cardStatus,
  DateLine,
  HomeworkDetailsDialog,
  HomeworkTab,
  StatIcons,
  StatTile,
  StatusPill,
  STATUS_PILL,
  SubjectIcon,
  TabBar,
} from '../homework/homeworkUi';

interface Props {
  currentUser: User;
}

const PAGE_SIZE = 20;

// Active (open homework, newest first) opens first; All sits beside it.
const TABS: { id: HomeworkTab; label: string }[] = [
  { id: 'ACTIVE', label: 'Active' },
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'DUE_TODAY', label: 'Due Today' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'ARCHIVED', label: 'Archived' },
];

/** The query string for one tab. Everything is decided by the server (India time, 5:00 PM rule). */
const tabQuery = (tab: HomeworkTab): Record<string, string> => {
  switch (tab) {
    case 'ACTIVE': return { when: 'CURRENT', status: 'ACTIVE' };
    case 'PENDING': return { when: 'CURRENT', status: 'PENDING' };
    case 'DUE_TODAY': return { when: 'CURRENT', status: 'DUE_TODAY' };
    case 'COMPLETED': return { when: 'ALL', status: 'COMPLETED' };
    case 'ARCHIVED': return { when: 'ARCHIVED' };
    default: return { when: 'ALL' };
  }
};

/**
 * Read-only homework dashboard for STUDENTS and PARENTS (one screen for both, like the Timetable).
 * It only ever reads: there is no submit, upload or submission control here, and the server refuses writes
 * from these roles. A parent picks one of their linked children; a student sees their own class.
 */
export const ParentHomeworkView: React.FC<Props> = ({ currentUser }) => {
  const isParent = currentUser.role === 'PARENT';
  const { children, activeChild, state: childState, reload, selectChild, switchError } = useParentChildren(currentUser);

  const [tab, setTab] = useState<HomeworkTab>('ACTIVE');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [data, setData] = useState<HomeworkPageResult | null>(null);
  const [items, setItems] = useState<Homework[]>([]);
  const [page, setPage] = useState(1);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [detail, setDetail] = useState<Homework | null>(null);
  const [subjects, setSubjects] = useState<Record<string, string>>({});
  const seq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const childId = activeChild?.id || '';

  const fetchPage = useCallback(
    async (p: number): Promise<HomeworkPageResult> => {
      const qs = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE), ...tabQuery(tab) });
      if (childId) qs.set('studentId', childId);
      if (search) qs.set('search', search);
      if (subject) qs.set('subjectId', subject);
      const res = await apiFetch(`/api/homework?${qs.toString()}`);
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as HomeworkPageResult;
      if (!body || !Array.isArray(body.items)) throw new Error('bad shape');
      return body;
    },
    [tab, childId, search, subject]
  );

  const load = useCallback(
    async (silent = false) => {
      if (childState !== 'ready' || !childId) return;
      const mine = ++seq.current;
      if (!silent) setLoadState('loading');
      try {
        const body = await fetchPage(1);
        if (mine !== seq.current) return;
        setData(body);
        setItems(body.items);
        setPage(1);
        setSubjects((prev) => {
          const next = { ...prev };
          body.items.forEach((h) => h.subjectName && (next[String(h.subjectId || h.subjectName)] = h.subjectName));
          return next;
        });
        setLoadState('ready');
      } catch {
        if (mine !== seq.current) return;
        setLoadState('error');
      }
    },
    [fetchPage, childState, childId]
  );

  useEffect(() => {
    load();
  }, [load]);

  // A different child has a different set of subjects.
  useEffect(() => {
    setSubjects({});
    setSubject('');
  }, [childId]);

  const loadMore = async () => {
    if (!data?.hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const body = await fetchPage(page + 1);
      setItems((prev) => [...prev, ...body.items.filter((n) => !prev.some((p) => p.id === n.id))]);
      setPage(body.page);
      setData((d) => (d ? { ...d, hasMore: body.hasMore, total: body.total } : body));
    } catch {
      /* keep what is already shown */
    } finally {
      setLoadingMore(false);
    }
  };

  // Due Today -> Completed happens at 5:00 PM India time, and a new day starts at midnight: reload when the clock crosses either.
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

  useRealtimeListener(['HOMEWORK'], () => load(true));

  const summary = data?.summary || { total: 0, active: 0, pending: 0, dueToday: 0, completed: 0, archived: 0 };
  const busy = childState === 'loading' || loadState === 'loading';
  const subjectList = useMemo(() => (Object.entries(subjects) as [string, string][]).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)), [subjects]);
  const tabCounts: Partial<Record<HomeworkTab, number>> = {
    ACTIVE: summary.active,
    ALL: summary.total,
    PENDING: summary.pending,
    DUE_TODAY: summary.dueToday,
    COMPLETED: summary.completed,
    ARCHIVED: summary.archived,
  };

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B1F4B] text-white p-4 sm:p-5 border-b-4 border-[#D9A441] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
            <BookOpen className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">Homework</h1>
            <p className="text-xs text-[#D9A441] font-semibold truncate">{isParent ? "Track Your Child's Homework" : 'View your homework'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            reload();
            load();
          }}
          disabled={busy}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {childState === 'loading' && children.length === 0 ? (
        <ParentStateBlock kind="loading" title={isParent ? 'Loading your children' : 'Loading your homework'} />
      ) : childState === 'error' && children.length === 0 ? (
        <ParentStateBlock kind="error" title="Could not load your details" message="Please check your connection and try again." onRetry={reload} />
      ) : !activeChild ? (
        <ParentStateBlock
          kind="empty"
          title={isParent ? 'No linked child found' : 'Student record not found'}
          message={isParent ? 'No student record is linked to this parent account. Please contact the school office.' : 'Your student record could not be found. Please contact the school office.'}
          onRetry={reload}
        />
      ) : (
        <>
          {/* Student card / Parent child selector */}
          <div className="rounded-2xl bg-blue-50 border border-blue-100 p-3 sm:p-4">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-full bg-white text-[#184A9A] flex items-center justify-center shrink-0 border border-blue-100">
                {isParent ? <GraduationCap className="w-5 h-5" aria-hidden="true" /> : <UserIcon className="w-5 h-5" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                {isParent && children.length > 1 ? (
                  <div className="relative">
                    <label htmlFor="hw-child" className="sr-only">Select child</label>
                    <select
                      id="hw-child"
                      value={activeChild.id}
                      onChange={(e) => selectChild(e.target.value)}
                      className="w-full appearance-none bg-transparent text-sm font-bold text-[#0B1F4B] pr-7 min-h-[28px] focus:outline-none"
                    >
                      {children.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#184A9A] absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  </div>
                ) : (
                  <p className="text-sm font-bold text-[#0B1F4B] truncate">{activeChild.name}</p>
                )}
                <p className="text-xs text-slate-700">
                  {classSectionLabel(activeChild.className, activeChild.section)}
                  {activeChild.academicSession ? ` · Session: ${activeChild.academicSession}` : ''}
                </p>
              </div>
            </div>
            {switchError && <p className="text-xs text-rose-700 mt-2" role="alert">{switchError}</p>}
          </div>

          {/* Statistics (from the server, so they follow the 5:00 PM India-time rule) */}
          <div className="grid grid-cols-3 gap-2.5">
            <StatTile label="Active Homework" value={data ? summary.active ?? 0 : '–'} tone="blue" icon={<StatIcons.BookOpen className="w-5 h-5" />} active={tab === 'ACTIVE'} onClick={() => setTab('ACTIVE')} />
            <StatTile label="Due Today" value={data ? summary.dueToday : '–'} tone="amber" icon={<StatIcons.CalendarClock className="w-5 h-5" />} active={tab === 'DUE_TODAY'} onClick={() => setTab('DUE_TODAY')} />
            <StatTile label="Completed" value={data ? summary.completed ?? 0 : '–'} tone="green" icon={<StatIcons.CheckCircle2 className="w-5 h-5" />} active={tab === 'COMPLETED'} onClick={() => setTab('COMPLETED')} />
          </div>

          <TabBar tabs={TABS.map((t) => ({ ...t, count: data ? tabCounts[t.id] : undefined }))} value={tab} onChange={setTab} />

          {/* Search + subject */}
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="hw-search" className="sr-only">Search homework</label>
              <input
                id="hw-search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search homework..."
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#184A9A]/30"
              />
            </div>
            <div className="relative shrink-0">
              <label htmlFor="hw-subject" className="sr-only">Subject</label>
              <select
                id="hw-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="appearance-none min-h-[44px] pl-3 pr-8 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-[#184A9A] focus:outline-none focus:ring-2 focus:ring-[#184A9A]/30"
              >
                <option value="">Subject</option>
                {subjectList.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#184A9A] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            </div>
          </div>

          {/* List */}
          {loadState === 'error' ? (
            <ParentStateBlock kind="error" title="Homework could not be loaded" message="Please check your connection and try again." onRetry={() => load()} />
          ) : loadState === 'loading' && !data ? (
            <ParentStateBlock kind="loading" title="Loading homework" />
          ) : items.length === 0 ? (
            <ParentStateBlock
              kind="empty"
              title={search || subject ? 'No homework matches your search' : tab === 'ALL' ? 'No homework assigned' : tab === 'ACTIVE' ? 'No active homework' : 'Nothing here'}
              message={
                search || subject
                  ? 'Clear the search or subject to see more.'
                  : tab === 'ALL'
                  ? `No homework has been posted for ${classSectionLabel(activeChild.className, activeChild.section)} yet.`
                  : tab === 'ACTIVE'
                  ? 'There is no homework to do right now. Past homework is under All, Completed and Archived.'
                  : tab === 'COMPLETED' || tab === 'ARCHIVED'
                  ? 'Homework moves here automatically at 5:00 PM on its due date and stays for 30 days.'
                  : 'No homework in this list right now.'
              }
            />
          ) : (
            <ul className={`space-y-3 transition-opacity ${busy ? 'opacity-60' : ''}`}>
              {items.map((h) => {
                const st = cardStatus(h);
                return (
                  <li key={h.id} className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${STATUS_PILL[st].edge} shadow-xs p-4`}>
                    <div className="flex items-start gap-3">
                      <span className="w-11 h-11 rounded-xl bg-[#184A9A] text-white flex items-center justify-center shrink-0">
                        <SubjectIcon name={h.subjectName} className="w-6 h-6" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-bold text-[#184A9A] truncate">{h.subjectName || 'Subject'}</p>
                          <StatusPill status={st} />
                        </div>
                        <h2 className="text-[15px] font-bold text-slate-900 mt-0.5 break-words">{h.title || 'Untitled homework'}</h2>
                        {h.instructions && <p className="text-sm text-slate-700 mt-1 line-clamp-2 break-words">{h.instructions}</p>}
                        {h.teacherName && (
                          <p className="text-xs font-semibold text-slate-800 mt-2 inline-flex items-center gap-1.5">
                            <UserIcon className="w-3.5 h-3.5" aria-hidden="true" /> {h.teacherName}
                          </p>
                        )}
                        <div className="mt-1.5"><DateLine h={h} stacked /></div>
                        {h.attachmentName && <div className="mt-1.5"><AttachmentChip h={h} /></div>}
                        {isParent && (
                          <p className="mt-2 text-xs font-semibold text-center rounded-lg bg-blue-50 text-[#184A9A] py-1.5">For: {activeChild.name}</p>
                        )}
                        {st === 'COMPLETED' && (
                          <p className="mt-2 text-xs font-semibold text-center rounded-lg bg-emerald-50 text-emerald-800 py-1.5">Completed on {new Date(`${h.dueDate}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetail(h)}
                      className="mt-3 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#184A9A] text-[#184A9A] text-sm font-bold hover:bg-blue-50"
                    >
                      <Eye className="w-4 h-4" aria-hidden="true" />
                      {isParent ? 'View Details' : 'View Homework'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {data?.hasMore && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              {loadingMore && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              Show more
            </button>
          )}
          <p className="text-[11px] text-slate-500 text-center pb-2">
            Homework is view-only. It becomes Completed at 5:00 PM (India time) on its due date and is kept for 30 days.
          </p>
        </>
      )}

      <HomeworkDetailsDialog h={detail} onClose={() => setDetail(null)} />
    </div>
  );
};
