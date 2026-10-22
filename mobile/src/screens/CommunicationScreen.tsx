import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { User } from '../types';
import { SchoolHeader } from '../components/SchoolHeader';
import { T } from '../components/teacher-home/T';
import { FONT, TH } from '../theme/teacherHome';
import { Icon } from '../components/teacher-home/Icon';
import { ChatInbox } from '../components/comm/ChatInbox';
import { FeeDuesPanel } from '../components/comm/FeeDuesPanel';
import { apiService } from '../services/apiService';
import {
  AUDIENCES,
  CATEGORIES,
  NoticeDraft,
  NoticeFilter,
  NoticeLike,
  SMS_STATUS_LABEL,
  audienceLabel,
  canManageNotice,
  canPublishNotices,
  canViewSms,
  categoryLabel,
  countByStatus,
  draftFrom,
  filterNotices,
  formatDay,
  indiaToday,
  previewText,
  statusOf,
  validateDraft,
} from '../utils/noticeRules';

/**
 * Notices & SMS for staff.
 * - Notices: status filters, full view, write / edit / publish / unpublish / delete.
 * - Chats: one conversation per student with that child's parents.
 * - Fee dues: students with pending fee; send a fee-due reminder (app + optional SMS).
 * - SMS: real send history and whether SMS is set up.
 * Every change is confirmed first and only shown as done after the server agrees.
 */

interface Props {
  user: User;
  onBack: () => void;
  onOpenMenu?: () => void;
  onOpenProfile?: () => void;
}

const PAGE = 20;
const GREEN = '#067647';
const AMBER = '#B54708';
const RED = '#B42318';
const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  PUBLISHED: { bg: '#ECFDF3', fg: GREEN, label: 'Published' },
  DRAFT: { bg: '#F2F4F7', fg: '#344054', label: 'Draft' },
  EXPIRED: { bg: '#FFFAEB', fg: AMBER, label: 'Expired' },
};

const CHAT_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACCOUNTANT', 'ACADEMIC_COORDINATOR', 'TEACHER'];
const FEE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACCOUNTANT'];
type CommTab = 'NOTICES' | 'CHATS' | 'FEES' | 'SMS';

/** Accent per notice category, so the list is easy to scan. */
const CATEGORY_ACCENT: Record<string, { bar: string; bg: string; fg: string; icon: 'graduation-cap' | 'calendar' | 'wallet' | 'circle-alert' | 'megaphone' | 'book-open' }> = {
  EXAM: { bar: '#7A5AF8', bg: '#F4F3FF', fg: '#5925DC', icon: 'book-open' },
  RESULT: { bar: '#12B76A', bg: '#ECFDF3', fg: '#067647', icon: 'graduation-cap' },
  ACADEMIC: { bar: '#2E90FA', bg: '#EFF8FF', fg: '#175CD3', icon: 'graduation-cap' },
  HOLIDAY: { bar: '#F79009', bg: '#FFFAEB', fg: '#B54708', icon: 'calendar' },
  EVENT: { bar: '#EE46BC', bg: '#FDF2FA', fg: '#C11574', icon: 'calendar' },
  FEE: { bar: '#F04438', bg: '#FEF3F2', fg: '#B42318', icon: 'wallet' },
  EMERGENCY: { bar: '#D92D20', bg: '#FEF3F2', fg: '#B42318', icon: 'circle-alert' },
};
const accentOf = (n: any) => CATEGORY_ACCENT[String(n?.noticeType || n?.category || '').toUpperCase()] || { bar: TH.royal, bg: TH.tile, fg: TH.royal, icon: 'megaphone' as const };

const Chip: React.FC<{ label: string; on: boolean; onPress: () => void }> = ({ label, on, onPress }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
    <T style={[s.chipText, on && s.chipTextOn]}>{label}</T>
  </Pressable>
);

export const CommunicationScreen: React.FC<Props> = ({ user, onBack, onOpenMenu, onOpenProfile }) => {
  const mayPublish = canPublishNotices(user.role);
  const mayViewSms = canViewSms(user.role);
  const mayChat = CHAT_ROLES.includes(user.role);
  const mayFees = FEE_ROLES.includes(user.role);
  const tabs: CommTab[] = ['NOTICES', ...(mayChat ? (['CHATS'] as CommTab[]) : []), ...(mayFees ? (['FEES'] as CommTab[]) : []), ...(mayViewSms ? (['SMS'] as CommTab[]) : [])];
  const [tab, setTab] = useState<CommTab>('NOTICES');
  const [unread, setUnread] = useState(0);
  const [chatKey, setChatKey] = useState(0);
  const [openChat, setOpenChat] = useState<{ id: string; name?: string } | null>(null);

  // Notices
  const [notices, setNotices] = useState<NoticeLike[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<NoticeFilter>('ALL');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [detail, setDetail] = useState<NoticeLike | null>(null);
  const [form, setForm] = useState<{ id?: string; draft: NoticeDraft; originalExpiry?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string; sections: string[] }[]>([]);

  // SMS
  const [sms, setSms] = useState<{ todaySent: number | null; todayFailed: number | null; totalSent: number | null; configured: boolean } | null>(null);
  const [smsError, setSmsError] = useState<string | null>(null);
  const [smsLogs, setSmsLogs] = useState<any[]>([]);
  const [smsPage, setSmsPage] = useState(1);
  const [smsPages, setSmsPages] = useState(1);
  const [smsLoading, setSmsLoading] = useState(false);

  const loadNotices = useCallback(async (fresh = false) => {
    const res = await apiService.getStaffNotices({ fresh });
    if (res.ok) {
      setNotices(res.data);
      setError(null);
    } else {
      setError(res.error || 'Notices could not be loaded.');
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  const loadSms = useCallback(async (page = 1) => {
    setSmsLoading(true);
    const [st, hist] = await Promise.all([page === 1 ? apiService.getSmsStats() : Promise.resolve(null), apiService.getSmsHistory(page)]);
    if (st) {
      if (st.ok && st.data) setSms(st.data);
      else setSmsError(st.error || 'SMS figures could not be loaded.');
    }
    if (hist.ok) {
      setSmsLogs((prev) => (page === 1 ? hist.data : [...prev, ...hist.data]));
      setSmsPage(page);
      setSmsPages(hist.totalPages);
      if (page === 1 && st?.ok) setSmsError(null);
    } else {
      setSmsError(hist.error || 'SMS history could not be loaded.');
    }
    setSmsLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadNotices();
  }, [loadNotices]);
  useEffect(() => {
    if (tab === 'SMS' && !sms && !smsLoading) loadSms(1);
  }, [tab]);

  const counts = useMemo(() => countByStatus(notices), [notices]);
  const list = useMemo(() => filterNotices(notices, filter, query), [notices, filter, query]);

  const flash = (tone: 'ok' | 'error', text: string) => {
    setBanner({ tone, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const openForm = async (n?: NoticeLike) => {
    setFormError(null);
    setForm({ id: n?.id, draft: draftFrom(n), originalExpiry: n?.expiryDate || '' });
    if (classes.length === 0) {
      const res = await apiService.getClasses();
      if (res.ok) {
        setClasses(
          res.data.map((c: any) => ({
            id: c.id,
            name: c.name,
            sections: (Array.isArray(c.sections) ? c.sections : []).map((x: any) => (typeof x === 'string' ? x : x?.name)).filter(Boolean),
          }))
        );
      }
    }
  };

  const setDraft = (patch: Partial<NoticeDraft>) => {
    setFormError(null);
    setForm((f) => (f ? { ...f, draft: { ...f.draft, ...patch } } : f));
  };

  const submitForm = async () => {
    if (!form) return;
    const invalid = validateDraft(form.draft, indiaToday(), form.originalExpiry);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    setSaving(true);
    setFormError(null);
    const d = form.draft;
    const payload: Record<string, any> = {
      title: d.title.trim(),
      content: d.content.trim(),
      noticeType: d.noticeType,
      category: d.noticeType,
      targetAudience: d.targetAudience,
      targetClass: d.targetAudience === 'CLASS' ? d.targetClass : '',
      targetClassId: d.targetAudience === 'CLASS' ? classes.find((c) => c.name === d.targetClass)?.id || '' : '',
      targetSection: d.targetAudience === 'CLASS' ? d.targetSection : '',
      priority: d.priority,
      status: d.status,
      expiryDate: d.expiryDate.trim(),
    };
    const res = await apiService.saveNotice(payload, form.id);
    setSaving(false);
    if (!res.ok) {
      setFormError(res.error || 'The notice could not be saved.');
      return;
    }
    setForm(null);
    setDetail(null);
    flash('ok', form.id ? 'Notice saved.' : d.status === 'DRAFT' ? 'Draft saved.' : 'Notice published.');
    loadNotices(true);
  };

  const changeStatus = (n: NoticeLike, next: 'PUBLISHED' | 'DRAFT') => {
    const go = async () => {
      setActionBusy(true);
      const res = await apiService.saveNotice({ status: next }, n.id);
      setActionBusy(false);
      if (!res.ok) {
        flash('error', res.error || 'That did not work.');
        return;
      }
      setDetail(res.data || null);
      flash('ok', next === 'PUBLISHED' ? 'Notice published.' : 'Moved to drafts. Students and parents no longer see it.');
      loadNotices(true);
    };
    if (next === 'DRAFT') {
      Alert.alert('Move to drafts?', 'Students and parents will no longer see this notice. You can publish it again later.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Move to drafts', onPress: go },
      ]);
    } else {
      go();
    }
  };

  const remove = (n: NoticeLike) => {
    Alert.alert('Delete this notice?', `"${n.title}" will be removed for everyone. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setActionBusy(true);
          const res = await apiService.deleteNotice(n.id);
          setActionBusy(false);
          if (!res.ok) {
            flash('error', res.error || 'The notice could not be deleted.');
            return;
          }
          setDetail(null);
          flash('ok', 'Notice deleted.');
          loadNotices(true);
        },
      },
    ]);
  };

  const refresh = () => {
    if (tab === 'NOTICES') {
      setRefreshing(true);
      loadNotices(true);
    } else if (tab === 'SMS') {
      setRefreshing(true);
      loadSms(1);
    } else setChatKey((k) => k + 1);
  };
  const tabLabel = (t: CommTab) => (t === 'NOTICES' ? `Notices (${notices.length})` : t === 'CHATS' ? 'Chats' : t === 'FEES' ? 'Fee dues' : 'SMS');

  const renderNotice = (n: NoticeLike) => {
    const st = STATUS_STYLE[statusOf(n)];
    const pr = String(n.priority || 'NORMAL').toUpperCase();
    const ac = accentOf(n);
    const seen = Number((n as any).seenCount) || 0;
    return (
      <Pressable key={n.id} onPress={() => setDetail(n)} style={s.card} accessibilityRole="button" accessibilityLabel={`${st.label}. ${n.title}`}>
        <View style={[s.accent, { backgroundColor: ac.bar }]} />
        <View style={s.cardInner}>
          <View style={s.cardHead}>
            <View style={[s.catIcon, { backgroundColor: ac.bg }]}>
              <Icon name={ac.icon} size={16} color={ac.fg} />
            </View>
            <T style={[s.catText, { color: ac.fg }]} numberOfLines={1}>{categoryLabel(n.noticeType || n.category)}</T>
            <View style={{ flex: 1 }} />
            {pr === 'URGENT' && (
              <View style={[s.pill, { backgroundColor: '#FEF3F2' }]}>
                <T style={[s.pillText, { color: RED }]}>Urgent</T>
              </View>
            )}
            {pr === 'IMPORTANT' && (
              <View style={[s.pill, { backgroundColor: TH.goldSoft }]}>
                <T style={[s.pillText, { color: TH.goldInk }]}>Important</T>
              </View>
            )}
            <View style={[s.pill, { backgroundColor: st.bg }]}>
              <T style={[s.pillText, { color: st.fg }]}>{st.label}</T>
            </View>
          </View>
          <T style={s.title} numberOfLines={2}>{n.title}</T>
          <T style={s.preview} numberOfLines={2}>{previewText(n.content)}</T>
          <View style={s.cardFoot}>
            <T style={s.meta} numberOfLines={1}>{[audienceLabel(n), formatDay(n.publishDate || n.publishedDate || n.date)].filter(Boolean).join(' · ')}</T>
            {seen > 0 && <T style={s.meta}>👁 {seen}</T>}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={s.safe}>
      <SchoolHeader user={user} showBack onBack={onBack} onOpenMenu={onOpenMenu} onOpenProfile={onOpenProfile} title="Notices & SMS" />

      {tabs.length > 1 && (
        <View style={s.tabs}>
          {tabs.map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
              <T style={[s.tabText, tab === t && s.tabTextOn]} numberOfLines={1}>{tabLabel(t)}</T>
              {t === 'CHATS' && unread > 0 && (
                <View style={s.tabBadge}>
                  <T style={s.tabBadgeText}>{unread > 99 ? '99+' : unread}</T>
                </View>
              )}
            </Pressable>
          ))}
        </View>
      )}

      {banner && (
        <View style={[s.banner, { backgroundColor: banner.tone === 'ok' ? '#ECFDF3' : '#FEF3F2' }]} accessibilityLiveRegion="polite">
          <T style={{ fontFamily: FONT.medium, fontSize: 13, color: banner.tone === 'ok' ? GREEN : RED }}>{banner.text}</T>
        </View>
      )}

      <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {tab === 'CHATS' ? (
          <ChatInbox refreshKey={chatKey} onUnreadChange={setUnread} openStudent={openChat} onOpenedStudent={() => setOpenChat(null)} />
        ) : tab === 'FEES' ? (
          <FeeDuesPanel
            key={chatKey}
            onOpenChat={(st) => {
              setOpenChat(st);
              setTab('CHATS');
            }}
          />
        ) : tab === 'NOTICES' ? (
          <>
            <View style={s.statsRow}>
              {(['ALL', 'PUBLISHED', 'DRAFT', 'EXPIRED'] as NoticeFilter[]).map((f) => (
                <Pressable key={f} onPress={() => { setFilter(f); setShown(PAGE); }} style={[s.stat, filter === f && { borderColor: TH.royal, backgroundColor: TH.tile }]} accessibilityRole="button" accessibilityState={{ selected: filter === f }}>
                  <T style={s.statLabel} numberOfLines={1}>{f === 'ALL' ? 'All' : f === 'DRAFT' ? 'Drafts' : STATUS_STYLE[f].label}</T>
                  <T style={[s.statValue, { color: f === 'ALL' ? TH.navy : STATUS_STYLE[f].fg }]}>{counts[f]}</T>
                </Pressable>
              ))}
            </View>
            <View style={s.toolbar}>
              <TextInput value={query} onChangeText={setQuery} placeholder="🔍  Search notices" placeholderTextColor={TH.muted} style={s.search} accessibilityLabel="Search notices" returnKeyType="search" />
              {mayPublish && (
                <Pressable onPress={() => openForm()} style={s.primary} accessibilityRole="button">
                  <T style={s.primaryText}>+ New</T>
                </Pressable>
              )}
            </View>

            {loading ? (
              <ActivityIndicator color={TH.royal} style={{ marginTop: 32 }} />
            ) : error ? (
              <View style={s.empty}>
                <T style={[s.emptyTitle, { color: RED }]}>{error}</T>
                <Pressable onPress={() => loadNotices(true)} style={s.secondary}>
                  <T style={s.secondaryText}>Try again</T>
                </Pressable>
              </View>
            ) : list.length === 0 ? (
              <View style={s.empty}>
                <T style={s.emptyTitle}>{query || filter !== 'ALL' ? 'No notices match.' : 'No notices yet.'}</T>
              </View>
            ) : (
              <>
                {list.slice(0, shown).map(renderNotice)}
                {list.length > shown && (
                  <Pressable onPress={() => setShown((x) => x + PAGE)} style={s.secondary}>
                    <T style={s.secondaryText}>Show more ({list.length - shown})</T>
                  </Pressable>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {sms && !sms.configured && (
              <View style={[s.banner, { backgroundColor: '#FFFAEB', marginHorizontal: 0 }]}>
                <T style={{ fontFamily: FONT.semibold, fontSize: 13, color: AMBER }}>SMS is not set up yet</T>
                <T style={{ fontFamily: FONT.regular, fontSize: 12, color: AMBER, marginTop: 2 }}>No SMS can be delivered until an SMS provider is added on the server.</T>
              </View>
            )}
            <View style={s.statsRow}>
              {[
                { l: 'Sent today', v: sms?.todaySent },
                { l: 'Failed today', v: sms?.todayFailed },
                { l: 'Sent in total', v: sms?.totalSent },
              ].map((c) => (
                <View key={c.l} style={s.stat}>
                  <T style={s.statLabel}>{c.l}</T>
                  <T style={s.statValue}>{c.v ?? '—'}</T>
                </View>
              ))}
            </View>
            {smsError ? (
              <View style={s.empty}>
                <T style={[s.emptyTitle, { color: RED }]}>{smsError}</T>
                <Pressable onPress={() => loadSms(1)} style={s.secondary}>
                  <T style={s.secondaryText}>Try again</T>
                </Pressable>
              </View>
            ) : smsLoading && smsLogs.length === 0 ? (
              <ActivityIndicator color={TH.royal} style={{ marginTop: 24 }} />
            ) : smsLogs.length === 0 ? (
              <View style={s.empty}>
                <T style={s.emptyTitle}>No SMS has been sent yet.</T>
              </View>
            ) : (
              <>
                {smsLogs.map((l) => (
                  <View key={l.id} style={s.smsCard}>
                    <View style={[s.row, { justifyContent: 'space-between' }]}>
                      <T style={s.title} numberOfLines={1}>{l.recipientName || 'Recipient'}</T>
                      <T style={[s.meta, { color: l.status === 'FAILED' ? RED : TH.muted }]}>{SMS_STATUS_LABEL[l.status] || l.status}</T>
                    </View>
                    <T style={s.meta}>{l.recipientPhone}</T>
                    <T style={s.preview} numberOfLines={2}>{l.message}</T>
                    {l.status === 'FAILED' && l.errorReason ? <T style={[s.meta, { color: RED }]} numberOfLines={2}>{l.errorReason}</T> : null}
                  </View>
                ))}
                {smsPage < smsPages && (
                  <Pressable onPress={() => loadSms(smsPage + 1)} style={s.secondary} disabled={smsLoading}>
                    <T style={s.secondaryText}>{smsLoading ? 'Loading…' : 'Show more'}</T>
                  </Pressable>
                )}
              </>
            )}
            <T style={[s.meta, { marginTop: 12 }]}>SMS are sent from the website (Notices & SMS). Nothing is sent automatically.</T>
          </>
        )}
      </ScrollView>

      {/* Notice details */}
      <Modal visible={Boolean(detail) && !form} animationType="slide" onRequestClose={() => setDetail(null)}>
        {detail && (
          <SafeAreaView style={s.safe}>
            <View style={s.modalHead}>
              <T style={s.modalTitle} numberOfLines={1}>Notice</T>
              <Pressable onPress={() => setDetail(null)} style={s.closeBtn} accessibilityRole="button">
                <T style={s.secondaryText}>Close</T>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={s.content}>
              <View style={s.row}>
                <View style={[s.pill, { backgroundColor: STATUS_STYLE[statusOf(detail)].bg }]}>
                  <T style={[s.pillText, { color: STATUS_STYLE[statusOf(detail)].fg }]}>{STATUS_STYLE[statusOf(detail)].label}</T>
                </View>
              </View>
              <T style={[s.title, { fontSize: 18, lineHeight: 24 }]}>{detail.title}</T>
              <T style={s.meta}>
                {[categoryLabel(detail.noticeType || detail.category), audienceLabel(detail), formatDay(detail.publishDate || detail.date), detail.publishedBy].filter(Boolean).join(' · ')}
              </T>
              {detail.expiryDate ? <T style={s.meta}>{statusOf(detail) === 'EXPIRED' ? 'Expired' : 'Shown until'} {formatDay(detail.expiryDate)}</T> : null}
              <T style={s.body}>{detail.content}</T>
            </ScrollView>
            {canManageNotice(user.role, user.id, detail) && (
              <View style={s.actions}>
                {statusOf(detail) === 'DRAFT' && (
                  <Pressable onPress={() => changeStatus(detail, 'PUBLISHED')} style={s.primary} disabled={actionBusy}>
                    <T style={s.primaryText}>Publish</T>
                  </Pressable>
                )}
                {statusOf(detail) === 'PUBLISHED' && (
                  <Pressable onPress={() => changeStatus(detail, 'DRAFT')} style={s.secondary} disabled={actionBusy}>
                    <T style={s.secondaryText}>Move to drafts</T>
                  </Pressable>
                )}
                <Pressable onPress={() => openForm(detail)} style={s.secondary} disabled={actionBusy}>
                  <T style={s.secondaryText}>Edit</T>
                </Pressable>
                <Pressable onPress={() => remove(detail)} style={s.secondary} disabled={actionBusy}>
                  <T style={[s.secondaryText, { color: RED }]}>Delete</T>
                </Pressable>
                {actionBusy && <ActivityIndicator color={TH.royal} />}
              </View>
            )}
          </SafeAreaView>
        )}
      </Modal>

      {/* New / edit notice */}
      <Modal visible={Boolean(form)} animationType="slide" onRequestClose={() => !saving && setForm(null)}>
        {form && (
          <SafeAreaView style={s.safe}>
            <View style={s.modalHead}>
              <T style={s.modalTitle}>{form.id ? 'Edit notice' : 'New notice'}</T>
              <Pressable onPress={() => setForm(null)} style={s.closeBtn} disabled={saving} accessibilityRole="button">
                <T style={s.secondaryText}>Cancel</T>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={s.content}>
              <T style={s.label}>Title</T>
              <TextInput value={form.draft.title} onChangeText={(v) => setDraft({ title: v })} style={s.input} maxLength={200} placeholder="e.g. Sports Day schedule" placeholderTextColor={TH.muted} accessibilityLabel="Title" />
              <T style={s.label}>Notice text</T>
              <TextInput value={form.draft.content} onChangeText={(v) => setDraft({ content: v })} style={[s.input, { minHeight: 120 }]} multiline placeholder="Write the notice" placeholderTextColor={TH.muted} accessibilityLabel="Notice text" />

              <T style={s.label}>Category</T>
              <View style={s.wrap}>
                {CATEGORIES.map((c) => (
                  <Chip key={c.value} label={c.label} on={form.draft.noticeType === c.value} onPress={() => setDraft({ noticeType: c.value })} />
                ))}
              </View>
              <T style={s.label}>Audience</T>
              <View style={s.wrap}>
                {AUDIENCES.map((a) => (
                  <Chip key={a.value} label={a.label} on={form.draft.targetAudience === a.value} onPress={() => setDraft({ targetAudience: a.value })} />
                ))}
              </View>
              {form.draft.targetAudience === 'CLASS' && (
                <>
                  <T style={s.label}>Class</T>
                  <View style={s.wrap}>
                    {classes.length === 0 ? <T style={s.meta}>Loading classes…</T> : null}
                    {classes.map((c) => (
                      <Chip key={c.id} label={c.name} on={form.draft.targetClass === c.name} onPress={() => setDraft({ targetClass: c.name, targetSection: '' })} />
                    ))}
                  </View>
                  {(classes.find((c) => c.name === form.draft.targetClass)?.sections.length || 0) > 0 && (
                    <>
                      <T style={s.label}>Section</T>
                      <View style={s.wrap}>
                        <Chip label="All sections" on={!form.draft.targetSection} onPress={() => setDraft({ targetSection: '' })} />
                        {classes
                          .find((c) => c.name === form.draft.targetClass)!
                          .sections.map((sec) => (
                            <Chip key={sec} label={sec} on={form.draft.targetSection === sec} onPress={() => setDraft({ targetSection: sec })} />
                          ))}
                      </View>
                    </>
                  )}
                </>
              )}
              <T style={s.label}>Priority</T>
              <View style={s.wrap}>
                {[
                  { v: 'NORMAL', l: 'Normal' },
                  { v: 'IMPORTANT', l: 'Important' },
                  { v: 'URGENT', l: 'Urgent' },
                ].map((p) => (
                  <Chip key={p.v} label={p.l} on={form.draft.priority === p.v} onPress={() => setDraft({ priority: p.v })} />
                ))}
              </View>
              <T style={s.label}>Show until (optional, YYYY-MM-DD)</T>
              <TextInput value={form.draft.expiryDate} onChangeText={(v) => setDraft({ expiryDate: v })} style={s.input} placeholder="Leave empty to keep it" placeholderTextColor={TH.muted} maxLength={10} keyboardType="numeric" accessibilityLabel="Show until date" />
              {!form.id && (
                <>
                  <T style={s.label}>When</T>
                  <View style={s.wrap}>
                    <Chip label="Publish now" on={form.draft.status === 'PUBLISHED'} onPress={() => setDraft({ status: 'PUBLISHED' })} />
                    <Chip label="Save as draft" on={form.draft.status === 'DRAFT'} onPress={() => setDraft({ status: 'DRAFT' })} />
                  </View>
                </>
              )}
              {formError ? <T style={s.formError}>{formError}</T> : null}
            </ScrollView>
            <View style={s.actions}>
              <Pressable onPress={submitForm} style={[s.primary, { flex: 1 }]} disabled={saving} accessibilityRole="button">
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <T style={s.primaryText}>{form.id ? 'Save changes' : form.draft.status === 'DRAFT' ? 'Save draft' : 'Publish'}</T>}
              </Pressable>
            </View>
          </SafeAreaView>
        )}
      </Modal>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: TH.bg },
  content: { padding: 16, paddingBottom: 40, gap: 10 },
  tabs: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: TH.border },
  tab: { flex: 1, minHeight: 48, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent', paddingHorizontal: 4 },
  tabBadge: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#D92D20', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabBadgeText: { fontFamily: FONT.bold, fontSize: 10, color: '#FFFFFF' },
  accent: { width: 4 },
  cardInner: { flex: 1, padding: 14, gap: 6 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  catIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  catText: { fontFamily: FONT.semibold, fontSize: 12, flexShrink: 1 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  tabOn: { borderBottomColor: TH.royal },
  tabText: { fontFamily: FONT.semibold, fontSize: 13, color: TH.muted },
  tabTextOn: { color: TH.royal },
  banner: { marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 12 },
  toolbar: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  search: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: TH.border, backgroundColor: '#FFFFFF', paddingHorizontal: 12, fontFamily: FONT.regular, fontSize: 14, color: TH.ink },
  chips: { gap: 8, paddingVertical: 2 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: TH.border, backgroundColor: '#FFFFFF', justifyContent: 'center' },
  chipOn: { backgroundColor: TH.navy, borderColor: TH.navy },
  chipText: { fontFamily: FONT.medium, fontSize: 13, color: TH.ink },
  chipTextOn: { color: '#FFFFFF' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: TH.border, flexDirection: 'row', overflow: 'hidden' },
  smsCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: TH.border, padding: 14, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillText: { fontFamily: FONT.semibold, fontSize: 12 },
  title: { fontFamily: FONT.bold, fontSize: 15, lineHeight: 20, color: TH.ink, flexShrink: 1 },
  preview: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, color: '#475467' },
  meta: { fontFamily: FONT.regular, fontSize: 12, color: TH.muted },
  body: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 23, color: TH.ink, marginTop: 8 },
  empty: { alignItems: 'center', paddingVertical: 32, gap: 10 },
  emptyTitle: { fontFamily: FONT.semibold, fontSize: 14, color: TH.ink, textAlign: 'center' },
  primary: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: TH.royal, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: FONT.semibold, fontSize: 14, color: '#FFFFFF' },
  secondary: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: TH.border, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: FONT.semibold, fontSize: 14, color: TH.ink },
  statsRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: TH.border, padding: 12 },
  statLabel: { fontFamily: FONT.regular, fontSize: 12, color: TH.muted },
  statValue: { fontFamily: FONT.bold, fontSize: 18, color: TH.ink, marginTop: 2 },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 44, paddingBottom: 10, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: TH.border },
  modalTitle: { fontFamily: FONT.bold, fontSize: 17, color: TH.ink },
  closeBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 16, borderTopWidth: 1, borderTopColor: TH.border, backgroundColor: '#FFFFFF', alignItems: 'center' },
  label: { fontFamily: FONT.semibold, fontSize: 13, color: TH.ink, marginTop: 6 },
  input: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: TH.border, backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 10, fontFamily: FONT.regular, fontSize: 15, color: TH.ink, textAlignVertical: 'top' },
  formError: { fontFamily: FONT.medium, fontSize: 13, color: RED, marginTop: 8 },
});
