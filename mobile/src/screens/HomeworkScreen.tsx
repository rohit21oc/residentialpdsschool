import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, RefreshControl, Modal, Alert } from 'react-native';
import { KeyboardFrame } from '../components/ui/KeyboardFrame';
import { KScrollView as ScrollView } from '../components/ui/KScrollView';
import { SafeAreaView } from 'react-native-safe-area-context';
import { User } from '../types';
import { SchoolHeader } from '../components/SchoolHeader';
import { BRAND_COLORS } from '../utils/branding';
import { apiService } from '../services/apiService';
import { createSubmitGuard } from '../utils/submitGuard';
import {
  HomeworkItem,
  HomeworkClassOption,
  HomeworkForm,
  HomeworkPage,
  HomeworkSummary,
  HOMEWORK_PAGE_SIZE,
  HomeworkTab,
  addDays,
  buildHomeworkPayload,
  canAssignHomework,
  cardStatus,
  formatDisplayDate,
  mergeHomeworkPages,
  pageQueryForTab,
  sectionsFor,
  subjectsFor,
  todayInIndia,
  validateHomeworkForm,
} from '../utils/homeworkRules';
import { Icon } from '../components/teacher-home/Icon';
import { AttachmentRow, DateRow, GOLD, HomeworkDetailsModal, NAVY, ROYAL, STATUS_UI, StatTile, StatusPill, SubjectTile, TabChips } from '../components/homework/HomeworkParts';

interface Props {
  user: User;
  onBack: () => void;
  onOpenMenu?: () => void;
  onOpenProfile?: () => void;
}

const TABS: { id: HomeworkTab; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'ARCHIVED', label: 'Archived' },
];
const EMPTY_SUMMARY: HomeworkSummary = { total: 0, active: 0, pending: 0, dueToday: 0, completed: 0, archived: 0 };

const emptyForm = (today: string): HomeworkForm => ({
  classId: '',
  section: '',
  subjectId: '',
  title: '',
  instructions: '',
  assignedDate: today,
  dueDate: '',
});

const Chip: React.FC<{ label: string; active: boolean; onPress: () => void; disabled?: boolean }> = ({ label, active, onPress, disabled }) => (
  <TouchableOpacity
    style={[styles.chip, active && styles.chipActive, disabled && { opacity: 0.5 }]}
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.7}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: active }}
  >
    <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
  </TouchableOpacity>
);

type ShownHomework = HomeworkItem & { status: ReturnType<typeof cardStatus> };

/**
 * One homework card (design: subject tile, class chip, status pill, dates, Edit / View Details / Delete).
 * Memoised so typing in the homework form (same screen) does not redraw every card in the list.
 * There is no View Submissions anywhere: homework is not submitted online.
 */
const HomeworkCard = React.memo(function HomeworkCard({
  h,
  canWrite,
  onEdit,
  onDelete,
  onView,
  onMenu,
}: {
  h: ShownHomework;
  canWrite: boolean;
  onEdit: (h: HomeworkItem) => void;
  onDelete: (h: HomeworkItem) => void;
  onView: (h: HomeworkItem) => void;
  onMenu: (h: ShownHomework) => void;
}) {
  const ui = STATUS_UI[h.status];
  const manage = canWrite && h.canManage;
  return (
    <View style={[styles.card, { borderLeftColor: ui.edge }]}>
      <View style={styles.cardTop}>
        <SubjectTile name={h.subjectName} />
        <View style={{ flex: 1 }}>
          <View style={styles.cardHead}>
            <View style={styles.cardHeadLeft}>
              <Text style={styles.subject} numberOfLines={1}>{h.subjectName}</Text>
              <View style={styles.classChip}><Text style={styles.classChipText}>{h.className} {h.section}</Text></View>
            </View>
            <StatusPill status={h.status} />
            {manage && (
              <TouchableOpacity onPress={() => onMenu(h)} style={styles.dots} accessibilityRole="button" accessibilityLabel={`More actions for ${h.title}`}>
                <Icon name="ellipsis-vertical" size={20} color="#344054" />
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.title}>{h.title}</Text>
          {!!h.instructions && <Text style={styles.body} numberOfLines={2}>{h.instructions}</Text>}
        </View>
      </View>
      <DateRow h={h} />
      <AttachmentRow h={h} />
      {h.state === 'ARCHIVED' && !!h.autoDeleteOn && <Text style={styles.meta}>Removed on {formatDisplayDate(h.autoDeleteOn)}</Text>}
      <View style={styles.actionRow}>
        {manage && (
          <TouchableOpacity style={styles.actBtn} onPress={() => onEdit(h)} accessibilityRole="button" accessibilityLabel={`Edit ${h.title}`}>
            <Icon name="pencil" size={16} color={ROYAL} />
            <Text style={[styles.actText, { color: ROYAL }]}>Edit</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.actBtn} onPress={() => onView(h)} accessibilityRole="button" accessibilityLabel={`View details of ${h.title}`}>
          <Icon name="eye" size={16} color="#142440" />
          <Text style={[styles.actText, { color: '#142440' }]}>View Details</Text>
        </TouchableOpacity>
        {manage && (
          <TouchableOpacity style={styles.actBtn} onPress={() => onDelete(h)} accessibilityRole="button" accessibilityLabel={`Delete ${h.title}`}>
            <Icon name="trash-2" size={16} color={BRAND_COLORS.error} />
            <Text style={[styles.actText, { color: BRAND_COLORS.error }]}>Delete</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
});

export const HomeworkScreen: React.FC<Props> = ({ user, onBack, onOpenMenu, onOpenProfile }) => {
  const canWrite = canAssignHomework(user.role);
  const today = todayInIndia();
  const submitGuard = useRef(createSubmitGuard()).current;
  const loadSeq = useRef(0);

  const [items, setItems] = useState<HomeworkItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [summary, setSummary] = useState<HomeworkSummary>(EMPTY_SUMMARY);
  const [options, setOptions] = useState<HomeworkClassOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [tab, setTab] = useState<HomeworkTab>('ALL');
  const [fClass, setFClass] = useState('');
  const [fSection, setFSection] = useState('');
  const [fSubject, setFSubject] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [detail, setDetail] = useState<HomeworkItem | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<HomeworkItem | null>(null);
  const [form, setForm] = useState<HomeworkForm>(() => emptyForm(today));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Debounce the search box: one request after the person stops typing, not one per key.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchPage = useCallback(
    async (nextPage: number, fresh = false) => {
      const seq = ++loadSeq.current;
      const q = pageQueryForTab(tab);
      const res = await apiService.getHomeworkPage({ page: nextPage, pageSize: HOMEWORK_PAGE_SIZE, when: q.when, status: q.status, search, classId: fClass || undefined, section: fSection || undefined, subjectId: fSubject || undefined }, { fresh });
      if (seq !== loadSeq.current) return false; // a newer request (tab / search change) superseded this one
      if (!res.ok || !res.data) {
        if (nextPage === 1) {
          setItems([]);
          setError(res.error || 'Homework could not be loaded. Please check your connection and try again.');
        } else {
          setNotice({ type: 'error', text: res.error || 'Could not load more homework.' });
        }
        return false;
      }
      const d = res.data as HomeworkPage;
      setError(null);
      setItems((prev) => (nextPage === 1 ? d.items : mergeHomeworkPages(prev, d.items)));
      setPage(d.page);
      setTotal(d.total);
      setHasMore(d.hasMore);
      setSummary(d.summary || EMPTY_SUMMARY);
      return true;
    },
    [tab, search, fClass, fSection, fSubject]
  );

  // First page (and the form options) whenever the tab or the search text changes.
  const load = useCallback(
    async (fresh = false) => {
      setError(null);
      await fetchPage(1, fresh);
      setLoading(false);
      setRefreshing(false);
    },
    [fetchPage, canWrite]
  );

  useEffect(() => {
    load();
  }, [load]);

  const loadOptions = useCallback(async () => {
    if (!canWrite) return;
    const opt = await apiService.getHomeworkOptions();
    setOptions(opt.classes as HomeworkClassOption[]);
    setOptionsError(opt.ok ? null : opt.error || 'Could not load your classes.');
  }, [canWrite]);
  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    await fetchPage(page + 1);
    setLoadingMore(false);
  };

  const shown = useMemo(() => items.map((h) => ({ ...h, status: cardStatus(h, today) })), [items, today]);

  // Filter panel choices (class -> section -> subject), from what the server says this teacher may use.
  const filterSections = sectionsFor(options, fClass);
  const filterSubjects = subjectsFor(options, fClass, fSection);
  const activeFilters = [fClass, fSection, fSubject].filter(Boolean).length;

  const formSections = sectionsFor(options, form.classId);
  const formSubjects = subjectsFor(options, form.classId, form.section);
  const selectedCount = formSections.find((x) => x.name === form.section)?.studentCount;

  const openCreate = () => {
    const first = options.length === 1 ? options[0] : undefined;
    const sec = first && first.sections.length === 1 ? first.sections[0] : undefined;
    setEditing(null);
    setForm({
      ...emptyForm(today),
      classId: first?.classId || '',
      section: sec?.name || '',
      subjectId: sec && sec.subjects.length === 1 ? sec.subjects[0].id : '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (h: HomeworkItem) => {
    setEditing(h);
    setForm({
      classId: h.classId,
      section: h.section,
      subjectId: h.subjectId || '',
      title: h.title,
      instructions: h.instructions || '',
      assignedDate: h.assignedDate,
      dueDate: h.dueDate,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditing(null);
  };

  const submit = async () => {
    const problem = validateHomeworkForm(form, options);
    if (problem) {
      setFormError(problem);
      return;
    }
    if (!submitGuard.tryEnter()) return;
    setFormError(null);
    setSaving(true);
    try {
      const res = await apiService.saveHomework(buildHomeworkPayload(form), editing?.id);
      if (!res.ok || !res.success) {
        setFormError(res.error || 'Could not save homework. Please try again.');
        return;
      }
      setFormOpen(false);
      setEditing(null);
      setNotice({ type: 'success', text: editing ? 'Homework updated.' : 'Homework assigned.' });
      load(true);
    } catch {
      setFormError('Network error. Please try again.');
    } finally {
      submitGuard.leave();
      setSaving(false);
    }
  };

  const confirmDelete = (h: HomeworkItem) => {
    Alert.alert('Delete homework?', `“${h.title}” will be removed for all students of ${h.className} ${h.section}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const res = await apiService.deleteHomework(h.id);
          if (res.ok && res.success) {
            setNotice({ type: 'success', text: 'Homework deleted.' });
            load(true);
          } else {
            setNotice({ type: 'error', text: res.error || 'Could not delete homework.' });
          }
        },
      },
    ]);
  };

  // Archive / restore from the card menu. A homework past its due time cannot be restored as it is:
  // edit it and set a new due date.
  const openMenu = (h: ShownHomework) => {
    const byHand = h.archived === true && !h.completed;
    if (h.status === 'COMPLETED') {
      Alert.alert(h.title, 'This homework was completed automatically at its due time. Edit it and set a new due date to bring it back.', [{ text: 'OK' }]);
      return;
    }
    Alert.alert(h.title, undefined, [
      {
        text: byHand ? 'Restore' : 'Archive',
        onPress: async () => {
          const res = await apiService.setHomeworkArchived(h.id, !byHand);
          if (res.ok && res.success) {
            setNotice({ type: 'success', text: byHand ? 'Homework restored.' : 'Homework archived. It is kept for 30 days, then removed.' });
            load(true);
          } else {
            setNotice({ type: 'error', text: res.error || 'Could not update homework.' });
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // Stable handlers for the memoised cards. They always call the newest version of the functions above, so a card
  // never acts on an old tab/search state, but their identity does not change when the form is typed into.
  const cardHandlers = useRef({ openEdit, confirmDelete, openMenu });
  cardHandlers.current = { openEdit, confirmDelete, openMenu };
  const onEditCard = useCallback((h: HomeworkItem) => cardHandlers.current.openEdit(h), []);
  const onDeleteCard = useCallback((h: HomeworkItem) => cardHandlers.current.confirmDelete(h), []);
  const onMenuCard = useCallback((h: ShownHomework) => cardHandlers.current.openMenu(h), []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <SchoolHeader
        user={user}
        showBack
        onBack={onBack}
        onOpenMenu={onOpenMenu}
        onOpenProfile={onOpenProfile}
        title="Homework"
        subtitle="Manage your class assignments"
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadOptions();
              load(true);
            }}
            colors={[BRAND_COLORS.primaryBright]}
          />
        }
      >
        {canWrite && (
          <TouchableOpacity
            style={[styles.assignBtn, options.length === 0 && { opacity: 0.5 }]}
            onPress={openCreate}
            disabled={options.length === 0}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Assign homework"
          >
            <Text style={styles.assignBtnText}>+  Assign Homework</Text>
          </TouchableOpacity>
        )}
        {canWrite && optionsError && (
          <View style={[styles.banner, styles.bannerWarn]}>
            <Text style={[styles.bannerText, { color: BRAND_COLORS.warning }]}>{optionsError}</Text>
          </View>
        )}
        {canWrite && !optionsError && !loading && options.length === 0 && (
          <View style={[styles.banner, styles.bannerWarn]}>
            <Text style={[styles.bannerText, { color: BRAND_COLORS.warning }]}>No classes are assigned to you yet, so homework cannot be created.</Text>
          </View>
        )}
        {notice && (
          <View style={[styles.banner, notice.type === 'success' ? styles.bannerOk : styles.bannerErr]}>
            <Text style={[styles.bannerText, { color: notice.type === 'success' ? BRAND_COLORS.success : BRAND_COLORS.error }]}>{notice.text}</Text>
          </View>
        )}

        {/* Statistics (counts for every page, from the server; they follow the 5:00 PM India-time rule) */}
        <View style={styles.summaryRow}>
          <StatTile label="Active Homework" value={summary.active} accent="#12B76A" bg="#E8F8EE" icon="circle-check" active={tab === 'ACTIVE'} onPress={() => { setTab('ACTIVE'); setLoading(true); }} />
          <StatTile label="Due Today" value={summary.dueToday} accent={GOLD} bg="#FFF1D6" icon="clock" active={tab === 'DUE_TODAY'} onPress={() => { setTab('DUE_TODAY'); setLoading(true); }} />
          <StatTile label="Archived" value={summary.archived} accent={NAVY} bg="#EEF1F6" icon="archive" active={tab === 'ARCHIVED'} onPress={() => { setTab('ARCHIVED'); setLoading(true); }} />
        </View>

        <TabChips tabs={TABS} value={tab} onChange={(t) => { setTab(t); setLoading(true); }} />

        <View style={styles.searchRow}>
          <View style={styles.searchWrap}>
            <Icon name="search" size={18} color={BRAND_COLORS.textMuted} />
            <TextInput
              style={styles.searchInput}
              value={searchInput}
              onChangeText={(t) => { setSearchInput(t); setLoading(true); }}
              placeholder="Search homework..."
              placeholderTextColor={BRAND_COLORS.textMuted}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Search homework"
            />
          </View>
          <TouchableOpacity
            style={[styles.filterBtn, activeFilters > 0 && { borderColor: ROYAL, backgroundColor: '#EAF0FC' }]}
            onPress={() => setFilterOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Filter homework${activeFilters ? `, ${activeFilters} active` : ''}`}
          >
            <Icon name="funnel" size={16} color={ROYAL} />
            <Text style={styles.filterBtnText}>Filter{activeFilters ? ` (${activeFilters})` : ''}</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={BRAND_COLORS.primaryRoyal} />
            <Text style={styles.muted}>Loading homework...</Text>
          </View>
        ) : error ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>Homework could not be loaded</Text>
            <Text style={styles.muted}>{error}</Text>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => { setLoading(true); load(true); }}>
              <Text style={styles.secondaryBtnText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : shown.length === 0 ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>{search ? 'No homework matches your search' : tab === 'ALL' ? 'No homework assigned yet' : tab === 'ARCHIVED' ? 'No archived homework' : tab === 'COMPLETED' ? 'No completed homework' : 'Nothing here'}</Text>
            <Text style={styles.muted}>
              {search
                ? 'Try a different word.'
                : tab === 'ALL'
                ? canWrite
                  ? 'Tap “Assign Homework” to post the first task.'
                  : 'Homework posted for your class will appear here.'
                : 'Switch to “All” to see everything.'}
            </Text>
          </View>
        ) : (
          <>
            {shown.map((h) => (
              <HomeworkCard key={h.id} h={h} canWrite={canWrite} onEdit={onEditCard} onDelete={onDeleteCard} onView={setDetail} onMenu={onMenuCard} />
            ))}
            <View style={styles.footerRow}>
              <Text style={styles.muted}>Showing {shown.length} of {total}</Text>
              {hasMore && (
                <TouchableOpacity
                  style={[styles.loadMoreBtn, loadingMore && { opacity: 0.6 }]}
                  onPress={loadMore}
                  disabled={loadingMore}
                  accessibilityRole="button"
                  accessibilityLabel="Load more homework"
                >
                  {loadingMore ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.primaryBtnText}>Load more</Text>}
                </TouchableOpacity>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <HomeworkDetailsModal h={detail} status={detail ? cardStatus(detail, today) : undefined} showClass onClose={() => setDetail(null)} />

      <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)} statusBarTranslucent>
        <View style={styles.filterBack}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setFilterOpen(false)} accessibilityLabel="Close filters" />
          <View style={styles.filterSheet}>
            <Text style={styles.formTitle}>Filter homework</Text>
            <ScrollView contentContainerStyle={{ paddingVertical: 12 }}>
              <Text style={styles.label}>Class</Text>
              <View style={styles.chipWrap}>
                <Chip label="All" active={!fClass} onPress={() => { setFClass(''); setFSection(''); setFSubject(''); setLoading(true); }} />
                {options.map((c) => (
                  <Chip key={c.classId} label={c.className} active={fClass === c.classId} onPress={() => { setFClass(c.classId); setFSection(''); setFSubject(''); setLoading(true); }} />
                ))}
              </View>
              {!!fClass && (
                <>
                  <Text style={styles.label}>Section</Text>
                  <View style={styles.chipWrap}>
                    <Chip label="All" active={!fSection} onPress={() => { setFSection(''); setFSubject(''); setLoading(true); }} />
                    {filterSections.map((x) => (
                      <Chip key={x.name} label={x.name} active={fSection === x.name} onPress={() => { setFSection(x.name); setFSubject(''); setLoading(true); }} />
                    ))}
                  </View>
                </>
              )}
              {!!fClass && !!fSection && (
                <>
                  <Text style={styles.label}>Subject</Text>
                  <View style={styles.chipWrap}>
                    <Chip label="All" active={!fSubject} onPress={() => { setFSubject(''); setLoading(true); }} />
                    {filterSubjects.map((x) => (
                      <Chip key={x.id} label={x.name} active={fSubject === x.id} onPress={() => { setFSubject(x.id); setLoading(true); }} />
                    ))}
                  </View>
                </>
              )}
            </ScrollView>
            <View style={styles.formFooter}>
              <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={() => { setFClass(''); setFSection(''); setFSubject(''); setLoading(true); }}>
                <Text style={styles.secondaryBtnText}>Clear</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginTop: 0, marginBottom: 0 }]} onPress={() => setFilterOpen(false)}>
                <Text style={styles.primaryBtnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={formOpen} animationType="slide" onRequestClose={closeForm} statusBarTranslucent navigationBarTranslucent>
        <SafeAreaView style={styles.safeArea}>
          <KeyboardFrame own>
            <View style={styles.formHeader}>
              <Text style={styles.formTitle}>{editing ? 'Edit Homework' : 'Assign Homework'}</Text>
              <TouchableOpacity onPress={closeForm} accessibilityRole="button" accessibilityLabel="Close form" style={styles.closeBtn}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
              {!!formError && (
                <View style={[styles.banner, styles.bannerErr]}>
                  <Text style={[styles.bannerText, { color: BRAND_COLORS.error }]}>{formError}</Text>
                </View>
              )}

              <Text style={styles.label}>Class *</Text>
              <View style={styles.chipWrap}>
                {options.map((c) => (
                  <Chip key={c.classId} label={c.className} active={form.classId === c.classId} onPress={() => setForm({ ...form, classId: c.classId, section: '', subjectId: '' })} />
                ))}
              </View>

              <Text style={styles.label}>Section *</Text>
              <View style={styles.chipWrap}>
                {form.classId === '' && <Text style={styles.muted}>Select a class first.</Text>}
                {formSections.map((s) => (
                  <Chip key={s.name} label={s.name} active={form.section === s.name} onPress={() => setForm({ ...form, section: s.name, subjectId: '' })} />
                ))}
              </View>

              <Text style={styles.label}>Subject *</Text>
              <View style={styles.chipWrap}>
                {form.section === '' && <Text style={styles.muted}>Select a section first.</Text>}
                {formSubjects.map((s) => (
                  <Chip key={s.id} label={s.name} active={form.subjectId === s.id} onPress={() => setForm({ ...form, subjectId: s.id })} />
                ))}
              </View>

              {!!form.classId && !!form.section && typeof selectedCount === 'number' && (
                <Text style={[styles.muted, { marginBottom: 10 }]}>
                  👥 {selectedCount} {selectedCount === 1 ? 'student' : 'students'} in this class and section will see this homework.
                </Text>
              )}

              <Text style={styles.label}>Title *</Text>
              <TextInput
                style={styles.input}
                value={form.title}
                onChangeText={(t) => setForm({ ...form, title: t })}
                placeholder="e.g. Chapter 4 exercise questions"
                placeholderTextColor={BRAND_COLORS.textMuted}
                maxLength={150}
                accessibilityLabel="Homework title"
              />

              <Text style={styles.label}>Instructions *</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={form.instructions}
                onChangeText={(t) => setForm({ ...form, instructions: t })}
                placeholder="What should students do?"
                placeholderTextColor={BRAND_COLORS.textMuted}
                multiline
                maxLength={5000}
                accessibilityLabel="Homework instructions"
              />

              <Text style={styles.label}>Assigned date * (YYYY-MM-DD)</Text>
              <TextInput
                style={styles.input}
                value={form.assignedDate}
                onChangeText={(t) => setForm({ ...form, assignedDate: t })}
                placeholder="2026-10-21"
                placeholderTextColor={BRAND_COLORS.textMuted}
                keyboardType="numeric"
                maxLength={10}
                accessibilityLabel="Assigned date"
              />

              <Text style={styles.label}>Due date * (YYYY-MM-DD)</Text>
              <TextInput
                style={styles.input}
                value={form.dueDate}
                onChangeText={(t) => setForm({ ...form, dueDate: t })}
                placeholder="2026-10-24"
                placeholderTextColor={BRAND_COLORS.textMuted}
                keyboardType="numeric"
                maxLength={10}
                accessibilityLabel="Due date"
              />
              <View style={styles.chipWrap}>
                <Chip label="Tomorrow" active={false} onPress={() => setForm({ ...form, dueDate: addDays(today, 1) })} />
                <Chip label="In 3 days" active={false} onPress={() => setForm({ ...form, dueDate: addDays(today, 3) })} />
                <Chip label="In 1 week" active={false} onPress={() => setForm({ ...form, dueDate: addDays(today, 7) })} />
              </View>

              {editing?.attachmentName ? (
                <Text style={styles.muted}>Attachment “{editing.attachmentName}” stays as it is. Attachments are added or replaced from the web.</Text>
              ) : (
                <Text style={styles.muted}>Attachments can be added from the web version.</Text>
              )}
            </ScrollView>
            <View style={styles.formFooter}>
              <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={closeForm} disabled={saving}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 2, marginTop: 0 }, saving && { opacity: 0.6 }]} onPress={submit} disabled={saving} accessibilityRole="button">
                {saving ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.primaryBtnText}>{editing ? 'Save Changes' : 'Assign Homework'}</Text>}
              </TouchableOpacity>
            </View>
          </KeyboardFrame>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: BRAND_COLORS.surfaceSoft },
  content: { padding: 16, paddingBottom: 40 },
  assignBtn: { minHeight: 54, borderRadius: 14, backgroundColor: ROYAL, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  assignBtnText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  searchRow: { flexDirection: 'row', gap: 8, marginVertical: 12 },
  filterBtn: { minHeight: 46, flexDirection: 'row', gap: 6, borderRadius: 12, borderWidth: 1, borderColor: BRAND_COLORS.borderColor, backgroundColor: '#FFFFFF', paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  filterBtnText: { fontSize: 14, fontWeight: '800', color: ROYAL },
  filterBack: { flex: 1, backgroundColor: 'rgba(11,31,75,0.5)', justifyContent: 'flex-end' },
  filterSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '80%' },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  cardHeadLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  classChip: { backgroundColor: '#DCE8FB', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  classChipText: { fontSize: 11, fontWeight: '800', color: ROYAL },
  dots: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  dotsText: { fontSize: 20, fontWeight: '800', color: '#344054' },
  actBtn: { flex: 1, minHeight: 44, flexDirection: 'row', gap: 6, borderRadius: 12, backgroundColor: '#F4F6FA', borderWidth: 1, borderColor: BRAND_COLORS.borderColor, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  actText: { fontSize: 13, fontWeight: '800' },
  primaryBtn: { minHeight: 48, borderRadius: 12, backgroundColor: BRAND_COLORS.primaryRoyal, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginBottom: 12 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryBtn: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: BRAND_COLORS.borderDark, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  secondaryBtnText: { color: BRAND_COLORS.textSecondary, fontSize: 14, fontWeight: '700' },
  dangerBtn: { borderColor: '#FDA29B', backgroundColor: BRAND_COLORS.errorLight },
  banner: { borderRadius: 10, padding: 12, marginBottom: 12, borderWidth: 1 },
  bannerOk: { backgroundColor: BRAND_COLORS.successLight, borderColor: '#A6F4C5' },
  bannerErr: { backgroundColor: BRAND_COLORS.errorLight, borderColor: '#FECDCA' },
  bannerWarn: { backgroundColor: BRAND_COLORS.warningLight, borderColor: '#FEDF89' },
  bannerText: { fontSize: 13, fontWeight: '600' },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 10, paddingRight: 8 },
  summaryRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  summaryCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: BRAND_COLORS.borderColor, paddingVertical: 10, alignItems: 'center' },
  summaryValue: { fontSize: 22, fontWeight: '800' },
  summaryLabel: { fontSize: 11, fontWeight: '700', color: BRAND_COLORS.textSecondary, marginTop: 2 },
  searchWrap: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, borderColor: BRAND_COLORS.borderColor, backgroundColor: '#FFFFFF', paddingHorizontal: 12 },
  searchInput: { flex: 1, fontSize: 14, color: BRAND_COLORS.textPrimary, paddingVertical: 8 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  smallBtn: { minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: BRAND_COLORS.borderDark, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  loadMoreBtn: { minHeight: 44, borderRadius: 10, backgroundColor: BRAND_COLORS.primaryRoyal, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: BRAND_COLORS.borderDark, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: BRAND_COLORS.primaryRoyal, borderColor: BRAND_COLORS.primaryRoyal },
  chipText: { fontSize: 13, fontWeight: '600', color: BRAND_COLORS.textSecondary },
  chipTextActive: { color: '#FFFFFF' },
  center: { alignItems: 'center', paddingVertical: 40, gap: 10 },
  muted: { fontSize: 12, color: BRAND_COLORS.textMuted, lineHeight: 18 },
  stateCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: BRAND_COLORS.borderColor, padding: 20, alignItems: 'center', gap: 8 },
  stateTitle: { fontSize: 15, fontWeight: '700', color: BRAND_COLORS.textPrimary, textAlign: 'center' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderLeftWidth: 4, borderColor: BRAND_COLORS.borderColor, padding: 12, marginBottom: 10, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  subject: { fontSize: 14, fontWeight: '800', color: NAVY },
  title: { fontSize: 15, fontWeight: '700', color: BRAND_COLORS.textPrimary, marginTop: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  pillText: { fontSize: 10, fontWeight: '800' },
  body: { fontSize: 13, color: BRAND_COLORS.textSecondary, marginTop: 4, lineHeight: 18 },
  meta: { fontSize: 12, color: BRAND_COLORS.textMuted },
  attachRow: { minHeight: 36, justifyContent: 'center', marginTop: 4 },
  attachText: { fontSize: 13, fontWeight: '600', color: BRAND_COLORS.primaryBright },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  formHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: BRAND_COLORS.borderColor, backgroundColor: '#FFFFFF' },
  formTitle: { fontSize: 17, fontWeight: '800', color: BRAND_COLORS.textPrimary },
  closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 18, color: BRAND_COLORS.textSecondary },
  formContent: { padding: 16, paddingBottom: 24 },
  formFooter: { flexDirection: 'row', gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: BRAND_COLORS.borderColor, backgroundColor: '#FFFFFF' },
  label: { fontSize: 12, fontWeight: '700', color: BRAND_COLORS.textSecondary, marginBottom: 6, marginTop: 4 },
  input: { minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: BRAND_COLORS.borderDark, backgroundColor: '#FFFFFF', paddingHorizontal: 12, fontSize: 15, color: BRAND_COLORS.textPrimary, marginBottom: 12 },
  textArea: { minHeight: 120, paddingTop: 12 },
});
