import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCheck, IndianRupee, MessageCircle, RefreshCw, Search, Send, UserPlus, Wallet } from 'lucide-react';
import { User } from '../../types';
import { apiFetch } from '../../services/apiConfig';
import { useParentChildren } from '../../hooks/useParentChildren';
import { ParentChildSwitcher, ParentStateBlock } from '../parent/ParentChildSwitcher';

/**
 * Messages (website). Same conversations as the mobile app.
 * - Parent: pick a child, then write to the child's teachers, Principal, Super Admin or Chairman.
 * - Staff: conversations addressed to me; start a chat with a student's parents
 *   (teachers: own students only). Fee roles also get the Fee dues list.
 * New messages are fetched every 8 seconds while a conversation is open.
 */

interface Props {
  currentUser: User;
}

const FEE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACCOUNTANT'];
const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
const initials = (n?: string) => String(n || '?').split(' ').map((x) => x[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

function relTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (Number.isNaN(m)) return '';
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

async function getJson(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const res = await apiFetch(url, init);
    let data: any = null;
    try {
      data = await res.json();
    } catch {}
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: 'Network error. Check your connection.' } };
  }
}
const listOf = (d: any): any[] => (Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : []);

// ---------------------------------------------------------------------------
// Conversation pane (shared)
// ---------------------------------------------------------------------------

const Conversation: React.FC<{ threadId: string; side: 'PARENT' | 'SCHOOL'; title: string; subtitle?: string; onBack?: () => void; onRead?: () => void }> = ({ threadId, side, title, subtitle, onBack, onRead }) => {
  const [msgs, setMsgs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;
  const lastCount = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const r = await getJson(`/api/parent-chat/threads/${encodeURIComponent(threadId)}/messages`);
    if (r.ok) {
      setMsgs(listOf(r.data));
      setError(null);
      onReadRef.current?.();
    } else if (!quiet) setError(r.data?.error || 'Messages could not be loaded.');
    setLoading(false);
  }, [threadId]);

  useEffect(() => {
    setLoading(true);
    setMsgs([]);
    lastCount.current = 0;
    void load();
    const t = setInterval(() => load(true), 8000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (msgs.length !== lastCount.current) {
      lastCount.current = msgs.length;
      endRef.current?.scrollIntoView({ block: 'end' });
    }
  }, [msgs]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    const r = await getJson(`/api/parent-chat/threads/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: body }),
    });
    setSending(false);
    if (r.ok && r.data?.message) {
      setText('');
      setMsgs((m) => [...m, r.data.message]);
    } else setError(r.data?.error || 'Not sent. Please try again.');
  };

  let lastDay = '';
  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-50">
      <div className="flex items-center gap-3 px-4 py-3 bg-white border-b border-slate-200">
        {onBack && (
          <button type="button" onClick={onBack} className="lg:hidden w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center" aria-label="Back">
            <ArrowLeft className="w-5 h-5 text-slate-700" />
          </button>
        )}
        <span className="w-10 h-10 rounded-full bg-[#0B1F4B] text-amber-300 font-bold text-sm flex items-center justify-center shrink-0">{initials(title)}</span>
        <div className="min-w-0">
          <div className="text-sm font-bold text-slate-900 truncate">{title}</div>
          {subtitle && <div className="text-xs text-slate-500 truncate">{subtitle}</div>}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-2">
        {loading && <div className="w-7 h-7 mx-auto mt-10 rounded-full border-2 border-blue-200 border-t-blue-600 animate-spin" />}
        {!loading && msgs.length === 0 && (
          <div className="text-center text-sm text-slate-500 mt-16">
            <MessageCircle className="w-8 h-8 mx-auto mb-2 text-slate-400" />
            {side === 'PARENT' ? 'Write your message below. They will reply here.' : 'No messages yet. Say hello to the parent.'}
          </div>
        )}
        {msgs.map((m) => {
          const day = dayOf(m.createdAt);
          const showDay = day !== lastDay;
          lastDay = day;
          const mine = m.senderSide === side;
          return (
            <React.Fragment key={m.id}>
              {showDay && (
                <div className="flex justify-center py-1">
                  <span className="text-[11px] font-medium text-slate-500 bg-white border border-slate-200 rounded-full px-3 py-0.5">{day}</span>
                </div>
              )}
              {m.kind === 'FEE_DUE' ? (
                <div className={`max-w-md rounded-2xl border-2 border-rose-200 bg-white p-4 ${mine ? 'ml-auto' : ''}`}>
                  <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                    <Wallet className="w-4 h-4" /> Fee due reminder
                  </div>
                  <div className="text-2xl font-extrabold text-[#0B1F4B] mt-1">{inr(m.feeDue?.totalPending)}</div>
                  {m.feeDue?.overdue > 0 && <div className="text-xs font-semibold text-rose-700">{inr(m.feeDue.overdue)} is past the due date</div>}
                  <div className="mt-2 divide-y divide-slate-100">
                    {(m.feeDue?.items || []).slice(0, 4).map((it: any, i: number) => (
                      <div key={i} className="flex justify-between text-xs py-1">
                        <span className="text-slate-700 truncate">{it.label}</span>
                        <span className="font-semibold text-slate-900">{inr(it.amount)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-slate-600 mt-2">{m.text}</p>
                  <div className="text-[10px] text-slate-400 mt-1 text-right">{timeOf(m.createdAt)}{m.senderName ? ` · ${m.senderName}` : ''}</div>
                </div>
              ) : (
                <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 ${mine ? 'bg-[#123B8C] text-white rounded-br-md' : 'bg-white border border-slate-200 text-slate-900 rounded-bl-md'}`}>
                    {!mine && m.senderName && <div className="text-[11px] font-semibold text-blue-700 mb-0.5">{m.senderName}</div>}
                    <div className="text-sm whitespace-pre-wrap break-words">{m.text}</div>
                    <div className={`text-[10px] mt-1 flex items-center justify-end gap-1 ${mine ? 'text-blue-100' : 'text-slate-400'}`}>
                      {timeOf(m.createdAt)}
                      {mine && ((side === 'SCHOOL' ? m.readByParentAt : m.readBySchoolAt) ? <CheckCheck className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />)}
                    </div>
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
        <div ref={endRef} />
      </div>

      {error && (
        <button type="button" onClick={() => { setError(null); load(); }} className="text-xs text-rose-700 bg-rose-50 py-1.5">
          {error}
        </button>
      )}
      <form
        className="flex items-end gap-2 p-3 bg-white border-t border-slate-200"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          maxLength={2000}
          placeholder="Type a message (Enter to send, Shift+Enter for a new line)"
          aria-label="Message"
          className="flex-1 resize-none max-h-32 min-h-[44px] rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button type="submit" disabled={!text.trim() || sending} className="w-11 h-11 rounded-full bg-[#123B8C] text-white flex items-center justify-center disabled:opacity-50" aria-label="Send">
          {sending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Parent
// ---------------------------------------------------------------------------

const ParentMessages: React.FC<{ currentUser: User }> = ({ currentUser }) => {
  const { children, activeChild, state: childState, reload, selectChild, switchError } = useParentChildren(currentUser);
  const [contacts, setContacts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<any | null>(null);

  const load = useCallback(async () => {
    if (!activeChild) return;
    const r = await getJson(`/api/parent-chat/contacts?studentId=${encodeURIComponent(activeChild.id)}`);
    if (r.ok) {
      setContacts(listOf(r.data));
      setError(null);
    } else setError(r.data?.error || 'Could not load.');
    setLoading(false);
  }, [activeChild?.id]);

  useEffect(() => {
    setOpen(null);
    setLoading(true);
    void load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  if (childState === 'loading') return <ParentStateBlock kind="loading" title="Loading your children" />;
  if (childState === 'error') return <ParentStateBlock kind="error" title="Your children could not be loaded" onRetry={reload} />;
  if (!activeChild) return <ParentStateBlock kind="empty" title="No child linked to this account" />;

  const groups: Array<{ title: string; items: any[] }> = [
    { title: `${activeChild.name.split(' ')[0]}'s teachers`, items: contacts.filter((c) => c.group === 'TEACHER') },
    { title: 'School management', items: contacts.filter((c) => c.group !== 'TEACHER') },
  ];

  return (
    <div className="space-y-4">
      <ParentChildSwitcher items={children} activeChildId={activeChild.id} onSelect={selectChild} switchError={switchError} />
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden grid lg:grid-cols-[340px_1fr] h-[calc(100vh-220px)] min-h-[520px]">
        <div className={`border-r border-slate-200 overflow-y-auto ${open ? 'hidden lg:block' : ''}`}>
          {loading ? (
            <div className="w-7 h-7 mx-auto mt-10 rounded-full border-2 border-blue-200 border-t-blue-600 animate-spin" />
          ) : error ? (
            <p className="p-4 text-sm text-rose-700">{error}</p>
          ) : (
            groups.map((g) => (
              <div key={g.title}>
                <div className="px-4 pt-4 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{g.title}</div>
                {g.items.length === 0 && <p className="px-4 py-2 text-xs text-slate-500">No one available.</p>}
                {g.items.map((c) => (
                  <button
                    key={c.threadId}
                    type="button"
                    onClick={() => setOpen(c)}
                    className={`w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-slate-50 ${open?.threadId === c.threadId ? 'bg-blue-50' : ''}`}
                  >
                    <span className="w-10 h-10 rounded-full bg-[#0B1F4B] text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">{initials(c.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-2">
                        <span className={`text-sm truncate ${c.unread ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'}`}>{c.name}</span>
                        <span className="text-[11px] text-slate-400 shrink-0">{relTime(c.lastAt)}</span>
                      </span>
                      <span className="flex justify-between gap-2 items-center">
                        <span className="text-xs text-slate-500 truncate">{c.lastText || c.title}</span>
                        {c.unread > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-blue-700 text-white text-[11px] font-bold flex items-center justify-center">{c.unread}</span>}
                      </span>
                      {c.lastText && <span className="block text-[11px] text-blue-700 truncate">{c.title}</span>}
                    </span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
        <div className={`min-h-0 ${open ? '' : 'hidden lg:flex'} lg:flex flex-col`}>
          {open ? (
            <Conversation key={open.threadId} threadId={open.threadId} side="PARENT" title={open.name} subtitle={`${open.title} · about ${activeChild.name}`} onBack={() => { setOpen(null); load(); }} onRead={load} />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-sm p-8 text-center">
              <MessageCircle className="w-10 h-10 mb-2 text-slate-300" />
              Choose a teacher or a member of the school management to start a conversation.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

const FeeDues: React.FC<{ onOpenChat: (s: { id: string; name: string }) => void }> = ({ onOpenChat }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cls, setCls] = useState('All');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const [sms, setSms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await getJson('/api/fee-dues/summary');
    if (r.ok) {
      setRows(listOf(r.data));
      setError(null);
    } else setError(r.data?.error || 'Fee dues could not be loaded.');
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const classes = useMemo(() => ['All', ...Array.from(new Set(rows.map((r) => r.className).filter(Boolean))).sort((a: any, b: any) => String(a).localeCompare(String(b), 'en', { numeric: true }))], [rows]);
  const list = rows.filter((r) => (cls === 'All' || r.className === cls) && (!onlyOverdue || r.overdue > 0));
  const allOn = list.length > 0 && list.every((r) => sel.has(r.studentId));
  const total = list.reduce((s, r) => s + r.totalPending, 0);
  const overdue = list.reduce((s, r) => s + r.overdue, 0);

  const send = async () => {
    const ids = list.filter((r) => sel.has(r.studentId)).map((r) => r.studentId);
    if (!ids.length || !window.confirm(`Send a fee reminder to the parents of ${ids.length} student(s)?${sms ? ' An SMS will also be sent.' : ''}`)) return;
    setBusy(true);
    const r = await getJson('/api/fee-dues/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ studentIds: ids, sendSms: sms, note: note.trim() || undefined }) });
    setBusy(false);
    if (!r.ok) return setResult(r.data?.error || 'Not sent.');
    let msg = `Reminder sent to ${r.data.sent} parent(s).`;
    if (r.data.skipped) msg += ` ${r.data.skipped} skipped (no dues).`;
    if (r.data.sms?.requested) msg += r.data.sms.configured ? ` SMS: ${r.data.sms.sent} sent, ${r.data.sms.failed} failed.` : ' SMS is not set up on the server, so only app alerts went out.';
    setResult(msg);
    setSel(new Set());
    setNote('');
    load();
  };

  if (loading) return <ParentStateBlock kind="loading" title="Loading fee dues" />;
  if (error) return <ParentStateBlock kind="error" title="Fee dues unavailable" message={error} onRetry={load} />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#0B1F4B] text-white p-4">
          <div className="text-xs text-blue-200">Total pending</div>
          <div className="text-2xl font-extrabold">{inr(total)}</div>
          <div className="text-xs text-blue-200">{list.length} students</div>
        </div>
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4">
          <div className="text-xs text-rose-700">Overdue</div>
          <div className="text-2xl font-extrabold text-rose-700">{inr(overdue)}</div>
          <div className="text-xs text-rose-600">past due date</div>
        </div>
      </div>
      {result && <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm p-3">{result}</div>}
      <div className="flex flex-wrap gap-2">
        {classes.map((c) => (
          <button key={c} type="button" onClick={() => setCls(c)} className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${cls === c ? 'bg-[#123B8C] text-white border-[#123B8C]' : 'bg-white border-slate-200 text-slate-700'}`}>
            {c === 'All' ? 'All classes' : `Class ${c}`}
          </button>
        ))}
        <button type="button" onClick={() => setOnlyOverdue((x) => !x)} className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${onlyOverdue ? 'bg-rose-700 text-white border-rose-700' : 'bg-white border-slate-200 text-slate-700'}`}>
          Overdue only
        </button>
      </div>
      {list.length === 0 ? (
        <ParentStateBlock kind="empty" title="No pending fee here" />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="p-3 w-10 text-left">
                  <input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(list.map((r) => r.studentId)))} aria-label="Select all" />
                </th>
                <th className="p-3 text-left">Student</th>
                <th className="p-3 text-left hidden sm:table-cell">Last reminder</th>
                <th className="p-3 text-right">Pending</th>
                <th className="p-3 w-12" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((r) => (
                <tr key={r.studentId} className="hover:bg-slate-50">
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={sel.has(r.studentId)}
                      onChange={() => setSel((s) => { const n = new Set(s); n.has(r.studentId) ? n.delete(r.studentId) : n.add(r.studentId); return n; })}
                      aria-label={`Select ${r.studentName}`}
                    />
                  </td>
                  <td className="p-3">
                    <div className="font-semibold text-slate-900">{r.studentName}</div>
                    <div className="text-xs text-slate-500">{[r.className && `Class ${r.className}${r.section ? `-${r.section}` : ''}`, r.admissionNumber].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="p-3 text-xs text-slate-500 hidden sm:table-cell">{r.lastAlertAt ? `${relTime(r.lastAlertAt)} ago` : '—'}</td>
                  <td className="p-3 text-right">
                    <div className="font-bold text-[#0B1F4B]">{inr(r.totalPending)}</div>
                    {r.overdue > 0 && <div className="text-[11px] font-semibold text-rose-700">{inr(r.overdue)} overdue</div>}
                  </td>
                  <td className="p-3">
                    <button type="button" onClick={() => onOpenChat({ id: r.studentId, name: r.studentName })} className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center" aria-label={`Chat with parent of ${r.studentName}`}>
                      <MessageCircle className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sel.size > 0 && (
        <div className="sticky bottom-0 bg-white rounded-2xl border border-slate-200 shadow-lg p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Add a note (optional), e.g. Last date 30 Oct" className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={sms} onChange={(e) => setSms(e.target.checked)} /> Also send SMS
          </label>
          <button type="button" onClick={send} disabled={busy} className="px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-semibold text-sm flex items-center gap-2 disabled:opacity-60">
            <IndianRupee className="w-4 h-4" /> {busy ? 'Sending…' : `Send reminder to ${sel.size}`}
          </button>
        </div>
      )}
    </div>
  );
};

const StaffMessages: React.FC<{ currentUser: User }> = ({ currentUser }) => {
  const mayFees = FEE_ROLES.includes(currentUser.role);
  const [tab, setTab] = useState<'CHATS' | 'FEES'>('CHATS');
  const [threads, setThreads] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<{ threadId: string; name: string; sub?: string } | null>(null);
  const [picker, setPicker] = useState(false);
  const [students, setStudents] = useState<any[]>([]);
  const [pq, setPq] = useState('');

  const load = useCallback(async () => {
    const r = await getJson('/api/parent-chat/threads');
    if (r.ok) {
      setThreads(listOf(r.data));
      setUnread(Number(r.data?.unreadTotal) || 0);
      setError(null);
    } else setError(r.data?.error || 'Chats could not be loaded.');
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  const startWith = async (st: { id: string; name: string; sub?: string }) => {
    const r = await getJson(`/api/parent-chat/start?studentId=${encodeURIComponent(st.id)}`);
    if (!r.ok || !r.data?.threadId) return setError(r.data?.error || 'This chat could not be opened.');
    setTab('CHATS');
    setPicker(false);
    setOpen({ threadId: r.data.threadId, name: st.name, sub: st.sub });
  };

  const openPicker = async () => {
    setPicker(true);
    setPq('');
    if (students.length) return;
    const r = await getJson('/api/students?limit=2000');
    setStudents(listOf(r.data).filter((s: any) => String(s.status || 'ACTIVE').toUpperCase() === 'ACTIVE'));
  };

  const shown = threads.filter((t) => !q.trim() || [t.studentName, t.parentName, t.className, t.admissionNumber].some((x) => String(x || '').toLowerCase().includes(q.trim().toLowerCase())));
  const pick = students.filter((s) => !pq.trim() || [s.name, s.admissionNumber, s.className, s.fatherName].some((x) => String(x || '').toLowerCase().includes(pq.trim().toLowerCase()))).slice(0, 50);

  return (
    <div className="space-y-4">
      {mayFees && (
        <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1">
          {(['CHATS', 'FEES'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 ${tab === t ? 'bg-[#0B1F4B] text-white' : 'text-slate-600'}`}>
              {t === 'CHATS' ? 'Chats' : 'Fee dues'}
              {t === 'CHATS' && unread > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center">{unread}</span>}
            </button>
          ))}
        </div>
      )}

      {tab === 'FEES' ? (
        <FeeDues onOpenChat={(s) => startWith({ id: s.id, name: s.name })} />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden grid lg:grid-cols-[360px_1fr] h-[calc(100vh-230px)] min-h-[520px]">
          <div className={`border-r border-slate-200 flex flex-col min-h-0 ${open ? 'hidden lg:flex' : 'flex'}`}>
            <div className="p-3 flex gap-2 border-b border-slate-100">
              <div className="flex-1 flex items-center gap-2 rounded-xl border border-slate-200 px-3">
                <Search className="w-4 h-4 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student or parent" className="flex-1 py-2 text-sm focus:outline-none" />
              </div>
              <button type="button" onClick={openPicker} className="px-3 rounded-xl bg-[#123B8C] text-white text-sm font-semibold flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" /> New
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {loading ? (
                <div className="w-7 h-7 mx-auto mt-10 rounded-full border-2 border-blue-200 border-t-blue-600 animate-spin" />
              ) : error ? (
                <p className="p-4 text-sm text-rose-700">{error}</p>
              ) : shown.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  <MessageCircle className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                  Parents' messages to you appear here. Click New to message the parents of a student.
                </div>
              ) : (
                shown.map((t) => (
                  <button
                    key={t.threadId}
                    type="button"
                    onClick={() => setOpen({ threadId: t.threadId, name: t.studentName, sub: [t.parentName, t.className && `Class ${t.className}${t.section ? `-${t.section}` : ''}`].filter(Boolean).join(' · ') })}
                    className={`w-full text-left flex items-center gap-3 px-4 py-3 border-b border-slate-100 hover:bg-slate-50 ${open?.threadId === t.threadId ? 'bg-blue-50' : ''}`}
                  >
                    <span className="w-10 h-10 rounded-full bg-[#0B1F4B] text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">{initials(t.studentName)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-2">
                        <span className={`text-sm truncate ${t.unread ? 'font-bold' : 'font-semibold'} text-slate-900`}>{t.studentName}</span>
                        <span className="text-[11px] text-slate-400 shrink-0">{relTime(t.lastAt)}</span>
                      </span>
                      <span className="block text-[11px] text-slate-500 truncate">{[t.parentName, t.className && `Class ${t.className}${t.section ? `-${t.section}` : ''}`, t.staffId === 'SCHOOL' ? 'School office' : null].filter(Boolean).join(' · ')}</span>
                      <span className="flex justify-between gap-2 items-center">
                        <span className={`text-xs truncate ${t.unread ? 'text-slate-900 font-medium' : 'text-slate-500'}`}>{t.lastKind === 'FEE_DUE' ? 'Fee due reminder' : `${t.lastSide === 'SCHOOL' ? 'You: ' : ''}${t.lastText}`}</span>
                        {t.unread > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-blue-700 text-white text-[11px] font-bold flex items-center justify-center">{t.unread}</span>}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
          <div className={`min-h-0 ${open ? 'flex' : 'hidden lg:flex'} flex-col`}>
            {open ? (
              <Conversation key={open.threadId} threadId={open.threadId} side="SCHOOL" title={open.name} subtitle={open.sub ? `Parent chat · ${open.sub}` : 'Parent chat'} onBack={() => { setOpen(null); load(); }} onRead={load} />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-sm p-8 text-center">
                <MessageCircle className="w-10 h-10 mb-2 text-slate-300" />
                Select a conversation, or click New to message a parent.
              </div>
            )}
          </div>
        </div>
      )}

      {picker && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" onClick={() => setPicker(false)}>
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Message a parent</h3>
              <button type="button" onClick={() => setPicker(false)} className="text-sm font-semibold text-blue-700">Close</button>
            </div>
            <div className="p-4">
              <input autoFocus value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search student name, admission no. or class" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="overflow-y-auto px-4 pb-4 space-y-2">
              {students.length === 0 && <p className="text-sm text-slate-500">Loading students…</p>}
              {pick.map((s) => (
                <button key={s.id} type="button" onClick={() => startWith({ id: s.id, name: s.name, sub: s.fatherName })} className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-blue-300">
                  <div className="text-sm font-semibold text-slate-900">{s.name}</div>
                  <div className="text-xs text-slate-500">{[s.admissionNumber, s.className && `Class ${s.className}${s.section ? `-${s.section}` : ''}`, s.fatherName && `Father: ${s.fatherName}`].filter(Boolean).join(' · ')}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const MessagesView: React.FC<Props> = ({ currentUser }) => (
  <div className="space-y-4">
    <div>
      <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
        <MessageCircle className="w-6 h-6 text-blue-700" /> Messages
      </h1>
      <p className="text-sm text-slate-500">
        {currentUser.role === 'PARENT' ? 'Write to your child’s teachers, the Principal, the Super Admin or the Chairman.' : 'Conversations with parents. Each conversation is private to you and the parent.'}
      </p>
    </div>
    {currentUser.role === 'PARENT' ? <ParentMessages currentUser={currentUser} /> : <StaffMessages currentUser={currentUser} />}
  </div>
);
