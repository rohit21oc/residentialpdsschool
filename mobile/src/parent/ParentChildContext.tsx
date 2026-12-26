import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Student, User } from '../types';
import { apiService } from '../services/apiService';
import { authStorage } from '../services/authStorage';
import { childDataCache, childDataKey, ChildLoadResult, loadWithCache } from '../utils/childDataCache';
import { authorizedChildren, chooseActiveChildId, seedChildState } from '../utils/parentRules';
import { SkeletonList, StateBlock } from './ui';

/**
 * The one place that knows which child a parent is looking at.
 *
 * - Children come from GET /api/students, which the server scopes to the parent,
 *   and are also filtered to the session's linked ids.
 * - The chosen child is stored with the session (authStorage) and restored only if
 *   it is still one of the authorized children.
 * - Switching goes through POST /api/auth/switch-child; if the server refuses, the
 *   previous child stays active.
 * - Every child-specific screen reads activeChild from here and reloads when it changes.
 */
interface ParentChildState {
  children: Student[];
  activeChild: Student | null;
  status: 'loading' | 'ready' | 'error';
  error: string;
  switchingTo: string | null;
  switchError: string;
  reload: () => void;
  selectChild: (id: string) => Promise<boolean>;
}

export type { ParentChildState };
export const ParentChildCtx = createContext<ParentChildState | null>(null);
const Ctx = ParentChildCtx;

export const ParentChildProvider: React.FC<{ user: User; children: React.ReactNode }> = ({ user, children: tree }) => {
  // The sign-in already brought the children: draw Home from them at once and refresh in the background.
  const seed = useRef(
    seedChildState<Student>(
      authStorage.getSeedChildren(user.id),
      [...(user.linkedStudentIds || []), user.activeStudentId, user.studentId].filter(Boolean) as string[],
      authStorage.getActiveStudentId(),
      user.activeStudentId || user.studentId
    )
  ).current;
  const [list, setList] = useState<Student[]>(seed ? seed.list : []);
  const [activeId, setActiveId] = useState<string | null>(seed ? seed.activeId : null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(seed ? 'ready' : 'loading');
  const [error, setError] = useState('');
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState('');
  const seq = useRef(0);

  const linkedIds = useMemo(
    () => [...(user.linkedStudentIds || []), user.activeStudentId, user.studentId].filter(Boolean) as string[],
    [user.id, (user.linkedStudentIds || []).join(',')]
  );

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    setStatus((s) => (list.length ? s : 'loading'));
    setError('');
    let res: Awaited<ReturnType<typeof apiService.getParentChildren>>;
    try {
      res = await apiService.getParentChildren();
    } catch {
      res = { ok: false, status: 0, data: [], error: 'Could not reach the school server. Please check your connection.' };
    }
    if (mine !== seq.current) return;
    if (!res.ok) {
      // A refresh that fails while the children are already on screen must not replace them with an error.
      const denied = res.status === 401 || res.status === 403;
      if (list.length > 0 && !denied) return;
      if (denied) {
        childDataCache.clear();
        setList([]);
        setActiveId(null);
      }
      setStatus('error');
      setError(
        res.status === 401
          ? 'Your session has expired. Please sign in again.'
          : res.error || 'Could not load your children. Please check your connection.'
      );
      return;
    }
    const own = authorizedChildren(res.data, linkedIds);
    setList(own);
    const chosen = chooseActiveChildId(own, authStorage.getActiveStudentId(), user.activeStudentId || user.studentId);
    setActiveId(chosen);
    if (chosen) authStorage.setActiveStudentId(chosen);
    setStatus('ready');
  }, [linkedIds, user.activeStudentId, user.studentId, list.length]);

  useEffect(() => {
    // The sign-in that just happened already sent these children: do not ask for them a second time.
    if (!(seed && authStorage.isSeedFresh(user.id))) reload();
    // Reload only when the signed-in parent changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const selectChild = useCallback(
    async (id: string) => {
      if (id === activeId) return true;
      if (!list.some((c) => c.id === id) || switchingTo) return false;
      setSwitchingTo(id);
      setSwitchError('');
      const res = await apiService.switchChild(id);
      setSwitchingTo(null);
      if (!res.success) {
        setSwitchError(res.error || 'Could not switch child. Please try again.');
        return false;
      }
      // Drop anything cached for the previous child before screens reload.
      apiService.clearCache();
      authStorage.setActiveStudentId(id);
      setActiveId(id);
      return true;
    },
    [activeId, list, switchingTo]
  );

  const value = useMemo<ParentChildState>(
    () => ({
      children: list,
      activeChild: list.find((c) => c.id === activeId) || null,
      status,
      error,
      switchingTo,
      switchError,
      reload,
      selectChild,
    }),
    [list, activeId, status, error, switchingTo, switchError, reload, selectChild]
  );

  return <Ctx.Provider value={value}>{tree}</Ctx.Provider>;
};

export function useParentChildren(): ParentChildState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useParentChildren must be used inside ParentChildProvider');
  return v;
}

/**
 * Loads data for the active child. Results that arrive after the child changed are
 * dropped, and the previous child's data is cleared immediately on a switch so it
 * is never shown under another child's name.
 */
export function useChildData<T>(
  load: (child: Student, opts: { fresh: boolean }) => Promise<ChildLoadResult<T>>,
  extraKey = '',
  /** Name the data to reuse it across tab switches (cached per signed-in parent and child). */
  resource?: string
) {
  const { activeChild } = useParentChildren();
  const childKey = activeChild ? `${activeChild.id}|${extraKey}` : '';
  const cacheKey = activeChild ? childDataKey(authStorage.getUser()?.id, activeChild.id, resource, extraKey) : null;
  const [slot, setSlot] = useState<{ key: string; data: T | null }>({ key: '', data: null });
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  // Data is tagged with its child, so another child's data is never rendered, not even for one frame.
  const cached = slot.key === childKey ? null : childDataCache.peek<T>(cacheKey);
  const data = slot.key === childKey ? slot.data : cached?.data ?? null;

  const run = useCallback(
    async (isRefresh = false) => {
      if (!activeChild) return;
      const mine = ++seq.current;
      setRefreshing(isRefresh);
      setError('');
      await loadWithCache<T>({
        cache: childDataCache,
        key: cacheKey,
        force: isRefresh,
        // Pull-to-refresh and stale data ask the server; first loads may use the short request cache.
        load: (opts) => load(activeChild, opts),
        isCurrent: () => mine === seq.current,
        onLoading: () => setState('loading'),
        onData: (next) => {
          setSlot({ key: childKey, data: next });
          setState('ready');
        },
        onError: (message, denied) => {
          // Keep this child's data on an ordinary failure; drop it when access is refused.
          setSlot((prev) => (!denied && prev.key === childKey ? prev : { key: childKey, data: null }));
          setState('error');
          setError(message);
        },
      });
      if (mine === seq.current) setRefreshing(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [childKey, cacheKey]
  );

  useEffect(() => {
    run(false);
  }, [run]);

  const shownState = slot.key === childKey ? state : cached ? 'ready' : 'loading';

  return { data, state: shownState as 'loading' | 'ready' | 'error', error, refreshing, reload: () => run(false), refresh: () => run(true) };
}

/**
 * Shown by child-specific screens when there is no active child, so they reflect
 * the real reason: children still loading, the list failed, or none are linked.
 */
export const NoActiveChild: React.FC<{ rows?: number }> = ({ rows = 3 }) => {
  const { status, error, reload } = useParentChildren();
  if (status === 'loading') return <SkeletonList rows={rows} height={88} />;
  if (status === 'error') return <StateBlock kind="error" title="Your children could not be loaded" message={error} onRetry={reload} />;
  return (
    <StateBlock
      kind="empty"
      icon="users"
      title="No child is linked to this account"
      message="Please contact the school office to link your child to this mobile number."
    />
  );
};
