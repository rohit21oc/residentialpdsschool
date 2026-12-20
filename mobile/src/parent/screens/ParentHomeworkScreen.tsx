import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, RefreshControl, Modal, FlatList, AppState } from 'react-native';
import { KScrollView as ScrollView } from '../../components/ui/KScrollView';
import { SchoolHeader } from '../../components/SchoolHeader';
import { BRAND_COLORS } from '../../utils/branding';
import { apiService } from '../../services/apiService';
import { User } from '../../types';
import { useParentChildren, NoActiveChild } from '../ParentChildContext';
import { PortalChromeContext, SkeletonList, StateBlock } from '../ui';
import { Icon } from '../../components/teacher-home/Icon';
import { classSectionLabel } from '../../utils/parentRules';
import {
  HomeworkItem,
  HomeworkPage,
  HomeworkSummary,
  HomeworkTab,
  HOMEWORK_PAGE_SIZE,
  cardStatus,
  formatDisplayDate,
  mergeHomeworkPages,
  pageQueryForTab,
  todayInIndia,
} from '../../utils/homeworkRules';
import {
  AttachmentRow,
  DateRow,
  GOLD,
  HomeworkDetailsModal,
  NAVY,
  ROYAL,
  STATUS_UI,
  StatTile,
  StatusPill,
  SubjectTile,
  TabChips,
} from '../../components/homework/HomeworkParts';

// Active (open homework, newest first) opens first; All sits beside it.
const TABS: { id: HomeworkTab; label: string }[] = [
  { id: 'ACTIVE', label: 'Active' },
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'DUE_TODAY', label: 'Due Today' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'ARCHIVED', label: 'Archived' },
];
const EMPTY: HomeworkSummary = { total: 0, active: 0, pending: 0, dueToday: 0, completed: 0, archived: 0 };

interface Props {
  onBack: () => void;
  onOpenChildren: () => void;
  /** Signed-in user, for the school header (bell). */
  user?: User;
}

/**
 * Read-only homework dashboard for STUDENTS and PARENTS (one screen for both: the student portal reuses it).
 * It only reads. There is no submit, upload or submission control, and the server refuses writes from these roles.
 * Status is worked out by the server in India time: Due Today until 5:00 PM on the due date, then Completed
 * (kept in the archive for 30 days).
 */
export const ParentHomeworkScreen: React.FC<Props> = ({ onBack, user }) => {
  const chrome = useContext(PortalChromeContext);
  const isStudent = chrome.variant === 'student';
  const { children, activeChild, status: childStatus, selectChild, switchError, reload } = useParentChildren();

  const [tab, setTab] = useState<HomeworkTab>('ACTIVE');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [subjects, setSubjects] = useState<Record<string, string>>({});
  const [items, setItems] = useState<HomeworkItem[]>([]);
  const [summary, setSummary] = useState<HomeworkSummary>(EMPTY);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<HomeworkItem | null>(null);
  const [childPicker, setChildPicker] = useState(false);
  const [subjectPicker, setSubjectPicker] = useState(false);
  const [today, setToday] = useState(todayInIndia());
  const seq = useRef(0);
  const childId = activeChild?.id || '';

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchPage = useCallback(
    async (nextPage: number, fresh = false) => {
      const mine = ++seq.current;
      const q = pageQueryForTab(tab);
      const res = await apiService.getHomeworkPage(
        { page: nextPage, pageSize: HOMEWORK_PAGE_SIZE, when: q.when, status: q.status, search, subjectId: subject || undefined, studentId: childId || undefined },
        { fresh }
      );
      if (mine !== seq.current) return false; // a newer request (tab, search, child) replaced this one
      if (!res.ok || !res.data) {
        if (nextPage === 1) {
          setItems([]);
          setError(res.error || 'Homework could not be loaded. Please check your connection and try again.');
        }
        return false;
      }
      const d = res.data as HomeworkPage;
      setError(null);
      setItems((prev) => (nextPage === 1 ? d.items : mergeHomeworkPages(prev, d.items)));
      setPage(d.page);
      setTotal(d.total);
      setHasMore(d.hasMore);
      setSummary(d.summary || EMPTY);
      if (d.today) setToday(d.today);
      setSubjects((prev) => {
        const next = { ...prev };
        d.items.forEach((h) => h.subjectName && (next[String(h.subjectId || h.subjectName)] = h.subjectName));
        return next;
      });
      return true;
    },
    [tab, search, subject, childId]
  );

  const load = useCallback(
    async (fresh = false) => {
      if (!childId) return;
      await fetchPage(1, fresh);
      setLoading(false);
      setRefreshing(false);
    },
    [fetchPage, childId]
  );

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  // A different child has different subjects.
  useEffect(() => {
    setSubjects({});
    setSubject('');
  }, [childId]);

  // Due Today -> Completed happens at 5:00 PM India time, and a new day starts at midnight:
  // reload when the app comes back to the front or the India-time clock crosses either moment.
  useEffect(() => {
    const key = () => {
      const t = new Date(Date.now() + 5.5 * 3600 * 1000);
      return `${t.toISOString().slice(0, 10)}|${t.getUTCHours() >= 17 ? 'after' : 'before'}`;
    };
    let last = key();
    const check = () => {
      const now = key();
      if (now !== last) {
        last = now;
        load(true);
      }
    };
    const timer = setInterval(check, 30 * 1000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && (check(), load(true)));
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    await fetchPage(page + 1);
    setLoadingMore(false);
  };

  const subjectList = useMemo(() => (Object.entries(subjects) as [string, string][]).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)), [subjects]);
  const subjectLabel = subject ? subjects[subject] || 'Subject' : 'Subject';

  const body = () => {
    if (childStatus === 'loading' && !activeChild) return <SkeletonList rows={3} height={96} />;
    if (childStatus === 'error' && !activeChild) return <StateBlock kind="error" title="Could not load your details" onRetry={reload} />;
    if (!activeChild) return <NoActiveChild />;
    return (
      <>
        {/* Student card / child selector */}
        <TouchableOpacity
          activeOpacity={!isStudent && children.length > 1 ? 0.8 : 1}
          disabled={isStudent || children.length < 2}
          onPress={() => setChildPicker(true)}
          accessibilityRole={!isStudent && children.length > 1 ? 'button' : undefined}
          accessibilityLabel={`${activeChild.name}, ${classSectionLabel(activeChild.className, activeChild.section)}${!isStudent && children.length > 1 ? '. Change child' : ''}`}
          style={s.identity}
        >
          <View style={s.identityIcon}><Icon name={isStudent ? 'user' : 'graduation-cap'} size={22} color={ROYAL} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.identityName} numberOfLines={1}>{activeChild.name}</Text>
            <Text style={s.identityMeta} numberOfLines={1}>
              {classSectionLabel(activeChild.className, activeChild.section)}
              {activeChild.academicSession ? `  |  Session: ${activeChild.academicSession}` : ''}
            </Text>
          </View>
          {!isStudent && children.length > 1 && <Icon name="chevron-down" size={20} color={ROYAL} />}
        </TouchableOpacity>
        {!!switchError && <Text style={s.err}>{switchError}</Text>}

        {/* Statistics (from the server, so they follow the 5:00 PM India-time rule) */}
        <View style={s.statRow}>
          <StatTile label="Active Homework" value={summary.active ?? 0} accent={ROYAL} bg="#EAF0FC" icon="book-open" active={tab === 'ACTIVE'} onPress={() => setTab('ACTIVE')} />
          <StatTile label="Due Today" value={summary.dueToday} accent={GOLD} bg="#FFF1D6" icon="clock" active={tab === 'DUE_TODAY'} onPress={() => setTab('DUE_TODAY')} />
          <StatTile label="Completed" value={summary.completed ?? 0} accent="#12B76A" bg="#E8F8EE" icon="check" active={tab === 'COMPLETED'} onPress={() => setTab('COMPLETED')} />
        </View>

        <TabChips tabs={TABS} value={tab} onChange={setTab} />

        <View style={s.searchRow}>
          <View style={s.searchWrap}>
            <Icon name="search" size={18} color={BRAND_COLORS.textMuted} />
            <TextInput
              style={s.searchInput}
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Search homework..."
              placeholderTextColor={BRAND_COLORS.textMuted}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Search homework"
            />
          </View>
          <TouchableOpacity style={s.subjectBtn} onPress={() => setSubjectPicker(true)} accessibilityRole="button" accessibilityLabel={`Filter by subject: ${subjectLabel}`}>
            <Icon name="graduation-cap" size={16} color={ROYAL} />
            <Text style={s.subjectBtnText} numberOfLines={1}>{subjectLabel}</Text>
            <Icon name="chevron-down" size={14} color={ROYAL} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={s.center}>
            <ActivityIndicator size="large" color={ROYAL} />
            <Text style={s.muted}>Loading homework...</Text>
          </View>
        ) : error ? (
          <StateBlock kind="error" title="Homework could not be loaded" message={error} onRetry={() => { setLoading(true); load(true); }} />
        ) : items.length === 0 ? (
          <StateBlock
            kind="empty"
            icon="book-open"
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
          <>
            {items.map((h) => {
              const st = cardStatus(h, today);
              return (
                <View key={h.id} style={[s.card, { borderLeftColor: STATUS_UI[st].edge }]}>
                  <View style={s.cardTop}>
                    <SubjectTile name={h.subjectName} solid />
                    <View style={{ flex: 1 }}>
                      <View style={s.cardHead}>
                        <Text style={s.subject} numberOfLines={1}>{h.subjectName || 'Subject'}</Text>
                        <StatusPill status={st} />
                      </View>
                      <Text style={s.title}>{h.title || 'Untitled homework'}</Text>
                      {!!h.instructions && <Text style={s.body} numberOfLines={2}>{h.instructions}</Text>}
                    </View>
                  </View>
                  {!!h.teacherName && (
                    <View style={s.teacherRow}>
                      <Icon name="user" size={14} color="#142440" />
                      <Text style={s.teacher}>{h.teacherName}</Text>
                    </View>
                  )}
                  <DateRow h={h} stacked />
                  <AttachmentRow h={h} />
                  {!isStudent && <View style={s.forBar}><Text style={s.forText}>For: {activeChild.name}</Text></View>}
                  {st === 'COMPLETED' && (
                    <View style={[s.forBar, { backgroundColor: '#E8F8EE' }]}>
                      <Text style={[s.forText, { color: BRAND_COLORS.success }]}>Completed on {formatDisplayDate(h.dueDate)}</Text>
                    </View>
                  )}
                  <TouchableOpacity style={s.viewBtn} onPress={() => setDetail(h)} accessibilityRole="button" accessibilityLabel={`View details of ${h.title}`}>
                    <Icon name="eye" size={18} color={ROYAL} />
                    <Text style={s.viewBtnText}>{isStudent ? 'View Homework' : 'View Details'}</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
            <View style={s.footerRow}>
              <Text style={s.muted}>Showing {items.length} of {total}</Text>
              {hasMore && (
                <TouchableOpacity style={[s.moreBtn, loadingMore && { opacity: 0.6 }]} onPress={loadMore} disabled={loadingMore} accessibilityRole="button" accessibilityLabel="Show more homework">
                  {loadingMore ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={s.moreBtnText}>Show more</Text>}
                </TouchableOpacity>
              )}
            </View>
          </>
        )}
        <Text style={s.note}>Homework is view-only. It becomes Completed at 5:00 PM (India time) on its due date and is kept for 30 days.</Text>
      </>
    );
  };

  return (
    <View style={s.safe}>
      <SchoolHeader user={user} showBack onBack={onBack} title="Homework" subtitle={isStudent ? 'View your homework' : "Track Your Child's Homework"} />
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); reload(); load(true); }} colors={[BRAND_COLORS.primaryBright]} />}
      >
        {body()}
      </ScrollView>

      <HomeworkDetailsModal h={detail} status={detail ? cardStatus(detail, today) : undefined} onClose={() => setDetail(null)} />

      {/* Child picker (parents with more than one child) */}
      <Modal visible={childPicker} transparent animationType="fade" onRequestClose={() => setChildPicker(false)} statusBarTranslucent>
        <TouchableOpacity style={s.pickerBack} activeOpacity={1} onPress={() => setChildPicker(false)}>
          <View style={s.picker}>
            <Text style={s.pickerTitle}>Select child</Text>
            <FlatList
              data={children}
              keyExtractor={(c) => c.id}
              renderItem={({ item: c }) => (
                <TouchableOpacity
                  style={[s.pickerRow, c.id === childId && { backgroundColor: '#EAF0FC' }]}
                  onPress={async () => {
                    setChildPicker(false);
                    await selectChild(c.id);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: c.id === childId }}
                >
                  <Text style={s.pickerName}>{c.name}</Text>
                  <Text style={s.pickerMeta}>{classSectionLabel(c.className, c.section)}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Subject picker */}
      <Modal visible={subjectPicker} transparent animationType="fade" onRequestClose={() => setSubjectPicker(false)} statusBarTranslucent>
        <TouchableOpacity style={s.pickerBack} activeOpacity={1} onPress={() => setSubjectPicker(false)}>
          <View style={s.picker}>
            <Text style={s.pickerTitle}>Subject</Text>
            <TouchableOpacity style={[s.pickerRow, !subject && { backgroundColor: '#EAF0FC' }]} onPress={() => { setSubject(''); setSubjectPicker(false); }}>
              <Text style={s.pickerName}>All subjects</Text>
            </TouchableOpacity>
            <FlatList
              data={subjectList}
              keyExtractor={(x) => x.id}
              renderItem={({ item: x }) => (
                <TouchableOpacity style={[s.pickerRow, subject === x.id && { backgroundColor: '#EAF0FC' }]} onPress={() => { setSubject(x.id); setSubjectPicker(false); }}>
                  <Text style={s.pickerName}>{x.name}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BRAND_COLORS.surfaceSoft },
  content: { padding: 14, paddingBottom: 40, gap: 12 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#E6EEFB', borderRadius: 14, padding: 12 },
  identityIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  identityName: { fontSize: 16, fontWeight: '800', color: NAVY },
  identityMeta: { fontSize: 12, color: '#344054', marginTop: 2 },
  err: { fontSize: 12, color: BRAND_COLORS.error },
  statRow: { flexDirection: 'row', gap: 8 },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchWrap: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, borderColor: BRAND_COLORS.borderColor, backgroundColor: '#FFFFFF', paddingHorizontal: 12 },
  searchInput: { flex: 1, fontSize: 14, color: BRAND_COLORS.textPrimary, paddingVertical: 8 },
  subjectBtn: { minHeight: 46, maxWidth: 150, flexDirection: 'row', gap: 6, borderRadius: 12, borderWidth: 1, borderColor: BRAND_COLORS.borderColor, backgroundColor: '#FFFFFF', paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  subjectBtnText: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: ROYAL },
  center: { alignItems: 'center', paddingVertical: 36, gap: 10 },
  muted: { fontSize: 12, color: BRAND_COLORS.textMuted },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderLeftWidth: 4, borderColor: BRAND_COLORS.borderColor, padding: 12, gap: 8 },
  cardTop: { flexDirection: 'row', gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  subject: { flexShrink: 1, fontSize: 14, fontWeight: '800', color: ROYAL },
  title: { fontSize: 15, fontWeight: '800', color: '#101828', marginTop: 2 },
  body: { fontSize: 13, color: '#344054', marginTop: 2, lineHeight: 18 },
  teacherRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teacher: { fontSize: 12, fontWeight: '700', color: '#142440' },
  forBar: { borderRadius: 8, backgroundColor: '#E6EEFB', paddingVertical: 7, alignItems: 'center' },
  forText: { fontSize: 12, fontWeight: '700', color: ROYAL },
  viewBtn: { minHeight: 46, flexDirection: 'row', gap: 8, borderRadius: 12, borderWidth: 1.5, borderColor: ROYAL, alignItems: 'center', justifyContent: 'center' },
  viewBtnText: { fontSize: 14, fontWeight: '800', color: ROYAL },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  moreBtn: { minHeight: 44, borderRadius: 10, backgroundColor: ROYAL, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  moreBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  note: { fontSize: 11, color: BRAND_COLORS.textMuted, textAlign: 'center' },
  pickerBack: { flex: 1, backgroundColor: 'rgba(11,31,75,0.5)', justifyContent: 'center', padding: 24 },
  picker: { backgroundColor: '#FFFFFF', borderRadius: 16, maxHeight: '70%', overflow: 'hidden' },
  pickerTitle: { fontSize: 15, fontWeight: '800', color: NAVY, padding: 16, paddingBottom: 8 },
  pickerRow: { paddingHorizontal: 16, paddingVertical: 13, minHeight: 48, justifyContent: 'center' },
  pickerName: { fontSize: 15, fontWeight: '700', color: '#101828' },
  pickerMeta: { fontSize: 12, color: BRAND_COLORS.textMuted, marginTop: 2 },
});
