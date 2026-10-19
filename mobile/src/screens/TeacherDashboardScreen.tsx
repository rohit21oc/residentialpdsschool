import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { View, ScrollView, StyleSheet, SafeAreaView, RefreshControl, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { User, MobileModule } from '../types';
import type { TeacherDashboardSummary, TeacherAuthorizedAssignments } from '../types/teacher';
import { StateView } from '../components/ui/StateView';
import { apiService } from '../services/apiService';
import { getAuthorizedModulesForUser } from '../utils/rbac';
import { BRAND_COLORS, SCHOOL_INFO, resolveFileUrl } from '../utils/branding';
import { buildAssignmentIndex } from '../utils/teacherAssignments';
import {
  buildPendingTasks,
  buildSummaryCards,
  buildTimetableView,
  firstNameOf,
  formatHeaderDate,
  formatNoticeDate,
  greetingForHour,
  initialsOf,
} from '../utils/teacherHomeModel';
import { TH, FONT } from '../theme/teacherHome';
import { T } from '../components/teacher-home/T';
import { TeacherHomeHeader } from '../components/teacher-home/TeacherHomeHeader';
import { TimetableCard } from '../components/teacher-home/TimetableCard';
import { QuickActions, QuickActionItem } from '../components/teacher-home/QuickActions';
import { SummaryRow } from '../components/teacher-home/SummaryRow';
import { SectionHeading, Card, InfoRow, CardMessage } from '../components/teacher-home/ListParts';
=======
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  RefreshControl,
  Image,
} from 'react-native';
import { User, MobileModule } from '../types';
import type {
  TeacherDashboardSummary,
  TeacherAuthorizedAssignments,
  TeacherTodaySlot,
  TeacherSlotStatus,
} from '../types/teacher';
import { SchoolHeader } from '../components/SchoolHeader';
import { SectionCard } from '../components/ui/SectionCard';
import { StatTile } from '../components/ui/StatTile';
import { StateView } from '../components/ui/StateView';
import { apiService } from '../services/apiService';
import { getAuthorizedModulesForUser } from '../utils/rbac';
import { BRAND_COLORS, resolveFileUrl } from '../utils/branding';
import { buildAssignmentIndex } from '../utils/teacherAssignments';


interface TeacherDashboardScreenProps {
  user: User;
  onOpenMenu: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  onNavigateModule: (moduleId: string) => void;
}


/** Quick actions in design order. Only modules the signed-in user may open are shown. */
const QUICK_ACTIONS: { id: string; label: string; icon: QuickActionItem['icon'] }[] = [
  { id: 'student-attendance', label: 'Mark\nAttendance', icon: 'clipboard' },
  { id: 'marks-entry', label: 'Enter\nMarks', icon: 'notebook' },
  { id: 'students', label: 'My\nStudents', icon: 'users' },
  { id: 'timetable', label: 'View\nTimetable', icon: 'calendar' },
];

/** Most recent notices shown on Home; the full list lives in the communication module. */
const HOME_NOTICE_LIMIT = 2;

/**
 * The backend uses its own module keys for dashboard tasks. Map them to the
 * mobile module IDs defined in utils/rbac.ts.
 */
const TASK_MODULE_MAP: Record<string, string> = {
  attendance: 'student-attendance',
  exams: 'marks-entry',
};

const QUICK_ACTIONS: { id: string; label: string }[] = [
  { id: 'student-attendance', label: 'Attendance' },
  { id: 'marks-entry', label: 'Marks Entry' },
  { id: 'timetable', label: 'Timetable' },
  { id: 'students', label: 'My Students' },
  { id: 'my-id-card', label: 'ID Card' },
];

const formatLongDate = (isoDate?: string): string => {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00`);
  if (isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const formatShortDate = (value?: string): string => {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const initialsOf = (name?: string): string =>
  (name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'T';

const SLOT_TONE: Record<TeacherSlotStatus, { label: string; bg: string; fg: string }> = {
  ACTIVE: { label: 'Now', bg: BRAND_COLORS.successLight, fg: BRAND_COLORS.success },
  COMPLETED: { label: 'Done', bg: BRAND_COLORS.surfaceSoft, fg: BRAND_COLORS.textMuted },
  UPCOMING: { label: 'Upcoming', bg: BRAND_COLORS.infoLight, fg: BRAND_COLORS.info },
};

const Pill: React.FC<{ label: string; bg: string; fg: string }> = ({ label, bg, fg }) => (
  <View style={[styles.pill, { backgroundColor: bg }]}>
    <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
  </View>
);


export const TeacherDashboardScreen: React.FC<TeacherDashboardScreenProps> = ({
  user,
  onOpenMenu,
  onOpenProfile,
  onLogout,
  onNavigateModule,
}) => {
  const [summary, setSummary] = useState<TeacherDashboardSummary | null>(null);
  const [assignments, setAssignments] = useState<TeacherAuthorizedAssignments | null>(null);
  const [assignmentError, setAssignmentError] = useState<string>('');
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);
  const [isWaking, setIsWaking] = useState(false);

  // Guards against out-of-order responses and updates after unmount.
  const requestSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = apiService.subscribeColdStart((waking) => {
      if (mounted.current) setIsWaking(waking);
    });
    return () => {
      mounted.current = false;
      unsubscribe();
    };
  }, []);

  const loadDashboard = useCallback(
    async (isRefresh = false) => {
      const seq = ++requestSeq.current;
      if (!isRefresh) setLoadState('loading');

      const [summaryRes, assignmentsRes] = await Promise.all([
        apiService.getTeacherDashboardSummary(),
        apiService.getTeacherAuthorizedAssignments(),
      ]);

      if (!mounted.current || seq !== requestSeq.current) return;

      if (summaryRes.ok && summaryRes.data) {
        setSummary(summaryRes.data);
        setLoadError('');
        setLoadState('ready');
      } else if (summary) {
        // Keep the last good data on screen and surface the failure as a banner.
        setLoadError(summaryRes.error || 'Could not refresh the dashboard.');
        setLoadState('ready');
      } else {
        setLoadError(summaryRes.error || 'Could not load your dashboard.');
        setLoadState('error');
      }

      if (assignmentsRes.ok && assignmentsRes.data) {
        setAssignments(assignmentsRes.data);
        setAssignmentError('');
      } else {
        setAssignments(null);
        setAssignmentError(assignmentsRes.error || 'Assignment details are unavailable right now.');
      }
      setRefreshing(false);
    },
    // summary is read only to decide between "keep stale data" and "show error state"
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [summary]
  );

  useEffect(() => {
    loadDashboard(false);
    // Reload only when the signed-in teacher changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadDashboard(true);
  };

  const permittedModuleIds = useMemo(
    () => new Set(getAuthorizedModulesForUser(user).map((m: MobileModule) => m.id)),
    [user]
  );

  const assignmentIndex = useMemo(() => buildAssignmentIndex(assignments), [assignments]);

  // Only show sections the server reports as assigned. If the assignment call
  // failed, fall back to the summary's own (server-scoped) sections and say so.
  const visibleSections = useMemo(() => {
    const list = summary?.assignedClasses ?? [];
    if (!assignments) return list;
    return list.filter((s) => assignmentIndex.isSectionAssigned(s.classId || s.className, s.section));
  }, [summary, assignments, assignmentIndex]);


  const timetableView = useMemo(() => buildTimetableView(summary?.todayTimetable), [summary]);
  const pendingTasks = useMemo(
    () => buildPendingTasks(visibleSections, summary?.pendingMarksTasks),
    [visibleSections, summary]
  );

  const canOpen = (moduleId: string) => permittedModuleIds.has(moduleId);
  const openModule = (moduleId: string) => {
    if (canOpen(moduleId)) onNavigateModule(moduleId);
  };

  const teacherName = summary?.teacher.name || user.name;
  const avatarKey = summary?.teacher.avatar || user.avatar;
  const noticeCount = summary?.recentNotices?.length ?? 0;

  const renderHeader = () => (
    <TeacherHomeHeader
      schoolName={SCHOOL_INFO.name}
      teacherName={teacherName}
      avatarUri={avatarKey ? resolveFileUrl(avatarKey) : undefined}
      initials={initialsOf(teacherName)}
      noticeCount={noticeCount}
      onOpenNotifications={() => openModule('communication')}
      onOpenProfile={onOpenProfile}
      onOpenMenu={onOpenMenu}
    />
  );

  const renderShell = (body: React.ReactNode) => (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" backgroundColor={TH.bg} translucent={false} />
      {renderHeader()}
      {body}
    </SafeAreaView>
  );

  if (loadState === 'loading' && !summary) {
    return renderShell(
      <StateView
        variant="loading"
        title="Loading your dashboard"
        message={isWaking ? 'The school server is waking up. This can take up to a minute.' : undefined}
      />

  const openModule = (moduleId: string) => {
    if (permittedModuleIds.has(moduleId)) onNavigateModule(moduleId);
  };

  const renderHeader = () => (
    <SchoolHeader
      user={user}
      onOpenMenu={onOpenMenu}
      onOpenProfile={onOpenProfile}
      onLogout={onLogout}
      onOpenNotifications={() => openModule('communication')}
      unreadCount={summary?.recentNotices?.length ?? 0}
    />
  );

  if (loadState === 'loading' && !summary) {
    return (
      <SafeAreaView style={styles.safeArea}>
        {renderHeader()}
        <StateView
          variant="loading"
          title="Loading your dashboard"
          message={isWaking ? 'The school server is waking up. This can take up to a minute.' : undefined}
        />
      </SafeAreaView>

    );
  }

  if (loadState === 'error' || !summary) {

    return renderShell(
      <StateView
        variant="error"
        title="Dashboard unavailable"
        message={loadError || 'Please check your connection and try again.'}
        onRetry={() => loadDashboard(false)}
      />

    return (
      <SafeAreaView style={styles.safeArea}>
        {renderHeader()}
        <StateView
          variant="error"
          title="Dashboard unavailable"
          message={loadError || 'Please check your connection and try again.'}
          onRetry={() => loadDashboard(false)}
        />
      </SafeAreaView>

    );
  }

  const t = summary.teacher;

  const notices = (summary.recentNotices ?? []).slice(0, HOME_NOTICE_LIMIT);
  const subtitle = [t.designation, t.classTeacherOf ? `Class Teacher ${t.classTeacherOf}` : '']
    .filter(Boolean)
    .join(' \u00B7 ');

  const quickActions: QuickActionItem[] = QUICK_ACTIONS.filter((a) => canOpen(a.id)).map((a) => ({
    id: a.id,
    label: a.label,
    icon: a.icon,
    onPress: () => openModule(a.id),
  }));

  return renderShell(
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[BRAND_COLORS.primaryBright]} />
      }
    >
      {!!loadError && (
        <View style={styles.banner} accessibilityRole="alert">
          <T style={styles.bannerText}>{loadError} Showing the last loaded data.</T>
        </View>
      )}
      {!!assignmentError && (
        <View style={styles.banner} accessibilityRole="alert">
          <T style={styles.bannerText}>{assignmentError} Showing the classes reported by the server.</T>
        </View>
      )}

      <View style={styles.greeting}>
        <T style={styles.dateLine}>{formatHeaderDate(summary.todayDate, summary.academicSession)}</T>
        <T style={styles.greetingTitle} numberOfLines={2}>
          {greetingForHour(new Date().getHours())}, {firstNameOf(t.name)}
        </T>
        {!!subtitle && <T style={styles.greetingSubtitle}>{subtitle}</T>}
      </View>

      <TimetableCard view={timetableView} onOpenTimetable={canOpen('timetable') ? () => openModule('timetable') : undefined} />

      {quickActions.length > 0 && <QuickActions actions={quickActions} />}

      <SummaryRow cards={buildSummaryCards(summary.quickStats)} />

      <SectionHeading
        title="Pending academic tasks"
        action={pendingTasks.length > 0 ? `${pendingTasks.length} ${pendingTasks.length === 1 ? 'task' : 'tasks'}` : undefined}
      />
      <Card>
        {pendingTasks.length === 0 ? (
          <CardMessage text="You're all caught up. No attendance or marks entry is pending." />
        ) : (
          pendingTasks.map((task) => (
            <InfoRow
              key={task.id}
              icon={task.kind === 'ATTENDANCE' ? 'clipboard' : 'notebook'}
              title={task.title}
              subtitle={task.subtitle}
              badge={task.badge}
              onPress={canOpen(task.moduleId) ? () => openModule(task.moduleId) : undefined}
            />
          ))
        )}
      </Card>

      <SectionHeading
        title="Notices & Circulars"
        action={canOpen('communication') ? 'View all' : undefined}
        onActionPress={canOpen('communication') ? () => openModule('communication') : undefined}
      />
      {notices.length === 0 ? (
        <Card>
          <CardMessage text="No notices right now." />
        </Card>
      ) : (
        notices.map((n) => (
          <TouchableNotice key={n.id} onPress={canOpen('communication') ? () => openModule('communication') : undefined}>
            <T style={styles.noticeDate}>{formatNoticeDate(n.createdAt)}</T>
            <T style={styles.noticeTitle} numberOfLines={2}>
              {n.title || 'Notice'}
            </T>
            {!!n.content && (
              <T style={styles.noticeBody} numberOfLines={2}>
                {n.content}
              </T>
            )}
          </TouchableNotice>
        ))
      )}

      <Card>
        <InfoRow icon="grid" title="More Modules" subtitle="All your teaching tools, in one place" onPress={onOpenMenu} />
      </Card>
    </ScrollView>
  );
};

/** Notice card: tappable when the user may open the communication module. */
const TouchableNotice: React.FC<{ onPress?: () => void; children: React.ReactNode }> = ({ onPress, children }) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={!onPress}
    activeOpacity={0.7}
    accessibilityRole={onPress ? 'button' : undefined}
  >
    <Card gap={8}>{children}</Card>
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: TH.bg },
  content: { gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  banner: { backgroundColor: TH.goldSoft, borderRadius: 12, padding: 12 },
  bannerText: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, color: TH.goldInk },
  greeting: { gap: 4 },
  dateLine: { fontFamily: FONT.regular, fontSize: 10, lineHeight: 14, color: TH.muted },
  greetingTitle: { fontFamily: FONT.heading, fontSize: 26, lineHeight: 36.4, color: TH.ink },
  greetingSubtitle: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16.8, color: TH.muted },
  noticeDate: { fontFamily: FONT.regular, fontSize: 10, lineHeight: 14, color: TH.muted },
  noticeTitle: { fontFamily: FONT.semibold, fontSize: 14, lineHeight: 19.6, color: TH.ink },
  noticeBody: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16.8, color: TH.muted },

  const stats = summary.quickStats;
  const avatarUrl = t.avatar ? resolveFileUrl(t.avatar) : '';
  const tasks = summary.tasks ?? [];
  const timetable: TeacherTodaySlot[] = summary.todayTimetable ?? [];
  const pendingMarks = summary.pendingMarksTasks ?? [];
  const upcomingExams = summary.upcomingExams ?? [];
  const notices = summary.recentNotices ?? [];
  const leave = summary.leaveSummary;
  const quickActions = QUICK_ACTIONS.filter((a) => permittedModuleIds.has(a.id));

  return (
    <SafeAreaView style={styles.safeArea}>
      {renderHeader()}

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={[BRAND_COLORS.primaryBright]} />
        }
      >
        {!!loadError && (
          <View style={styles.banner} accessibilityRole="alert">
            <Text style={styles.bannerText}>{loadError} Showing the last loaded data.</Text>
          </View>
        )}

        {/* Identity */}
        <View style={styles.identityCard}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatar} accessibilityLabel="Profile photo" />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitials}>{initialsOf(t.name)}</Text>
            </View>
          )}
          <View style={styles.identityText}>
            <Text style={styles.welcomeLabel}>Welcome back</Text>
            <Text style={styles.teacherName} numberOfLines={1}>
              {t.name}
            </Text>
            <Text style={styles.identityMeta} numberOfLines={1}>
              {[t.designation, t.employeeId].filter(Boolean).join(' · ')}
            </Text>
            {!!t.classTeacherOf && (
              <Text style={styles.classTeacherText} numberOfLines={1}>
                Class teacher: {t.classTeacherOf}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.dateRow}>
          <Text style={styles.dateText}>{formatLongDate(summary.todayDate)}</Text>
          {!!summary.academicSession && <Text style={styles.sessionText}>Session {summary.academicSession}</Text>}
        </View>

        {/* Metrics: every value is from the backend */}
        <View style={styles.statsGrid}>
          <StatTile label="Assigned students" value={stats.totalAssignedStudents} />
          <StatTile label="Classes & sections" value={stats.assignedClassesCount} />
          <StatTile
            label="Periods today"
            value={`${stats.completedPeriodsToday}/${stats.scheduledPeriodsToday}`}
          />
          <StatTile
            label="Attendance pending"
            value={stats.pendingAttendanceCount}
            tone={stats.pendingAttendanceCount > 0 ? 'warning' : 'success'}
          />
          <StatTile
            label="Marks pending"
            value={stats.pendingMarksCount}
            tone={stats.pendingMarksCount > 0 ? 'warning' : 'success'}
          />
          <StatTile label="Subjects" value={stats.assignedSubjectsCount} />
        </View>

        {/* Quick actions only for modules the user is authorized to open */}
        {quickActions.length > 0 && (
          <View style={styles.quickRow}>
            {quickActions.map((a) => (
              <TouchableOpacity
                key={a.id}
                style={styles.quickChip}
                onPress={() => openModule(a.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={a.label}
              >
                <Text style={styles.quickChipText}>{a.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Pending tasks from the server */}
        {tasks.length > 0 && (
          <SectionCard title="Action required" subtitle="Tasks waiting for you today">
            {tasks.map((task) => {
              const target = TASK_MODULE_MAP[task.module] ?? task.module;
              const urgent = task.urgency === 'HIGH';
              return (
                <TouchableOpacity
                  key={task.id}
                  style={styles.listRow}
                  onPress={() => openModule(target)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={task.title}
                >
                  <View style={styles.listText}>
                    <Text style={styles.rowTitle}>{task.title}</Text>
                    <Text style={styles.rowMeta}>{task.description}</Text>
                  </View>
                  <Pill
                    label={urgent ? 'High' : task.urgency === 'MEDIUM' ? 'Medium' : 'Low'}
                    bg={urgent ? BRAND_COLORS.errorLight : BRAND_COLORS.warningLight}
                    fg={urgent ? BRAND_COLORS.error : BRAND_COLORS.warning}
                  />
                </TouchableOpacity>
              );
            })}
          </SectionCard>
        )}

        {/* Today's schedule */}
        <SectionCard title="Today's timetable" subtitle={`${timetable.length} period(s) scheduled`}>
          {timetable.length === 0 ? (
            <Text style={styles.emptyText}>No periods scheduled for today.</Text>
          ) : (
            timetable.map((slot) => {
              const tone = SLOT_TONE[slot.status] ?? SLOT_TONE.UPCOMING;
              return (
                <View key={slot.id} style={styles.slotRow}>
                  <View style={styles.slotTime}>
                    <Text style={styles.slotTimeText}>{slot.startTime || '--'}</Text>
                    <Text style={styles.slotPeriod}>P{slot.periodNumber}</Text>
                  </View>
                  <View style={styles.listText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {slot.subjectName || 'Period'}
                    </Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {[slot.className, slot.section ? `Sec ${slot.section}` : '', slot.roomNumber ? `Room ${slot.roomNumber}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <Pill label={tone.label} bg={tone.bg} fg={tone.fg} />
                </View>
              );
            })
          )}
        </SectionCard>

        {/* Assigned classes, with today's attendance status from the server */}
        <SectionCard
          title="My classes"
          subtitle={
            assignmentError
              ? 'Assignment details unavailable'
              : `${visibleSections.length} section(s) assigned`
          }
        >
          {!!assignmentError && <Text style={styles.warnText}>{assignmentError}</Text>}
          {visibleSections.length === 0 ? (
            <Text style={styles.emptyText}>No class sections are assigned to you yet.</Text>
          ) : (
            visibleSections.map((s) => (
              <View key={`${s.classId}-${s.section}`} style={styles.listRow}>
                <View style={styles.listText}>
                  <Text style={styles.rowTitle}>
                    {s.className} – {s.section}
                    {s.isClassTeacher ? '  (Class teacher)' : ''}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={2}>
                    {s.studentCount} student(s){s.subjects?.length ? ` · ${s.subjects.join(', ')}` : ''}
                  </Text>
                </View>
                {s.attendance?.isMarked ? (
                  <Pill
                    label={`Marked · P${s.attendance.present} A${s.attendance.absent}`}
                    bg={BRAND_COLORS.successLight}
                    fg={BRAND_COLORS.success}
                  />
                ) : (
                  <Pill label="Pending" bg={BRAND_COLORS.warningLight} fg={BRAND_COLORS.warning} />
                )}
              </View>
            ))
          )}
        </SectionCard>

        {/* Pending marks entry */}
        {pendingMarks.length > 0 && (
          <SectionCard title="Marks pending" subtitle="Entries still missing for your subjects">
            {pendingMarks.map((m) => (
              <TouchableOpacity
                key={`${m.examId}-${m.classId}-${m.section}-${m.subjectId}`}
                style={styles.listRow}
                onPress={() => openModule('marks-entry')}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <View style={styles.listText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {m.subjectName} · {m.className}-{m.section}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {m.examTitle} · {m.missingCount} of {m.totalStudents} missing
                  </Text>
                </View>
                <Pill
                  label={m.status === 'IN_PROGRESS' ? 'In progress' : 'Pending'}
                  bg={BRAND_COLORS.warningLight}
                  fg={BRAND_COLORS.warning}
                />
              </TouchableOpacity>
            ))}
          </SectionCard>
        )}

        {/* Upcoming exams */}
        <SectionCard title="Upcoming exams" subtitle="For your assigned classes">
          {upcomingExams.length === 0 ? (
            <Text style={styles.emptyText}>No upcoming exams.</Text>
          ) : (
            upcomingExams.map((ex) => (
              <View key={ex.id} style={styles.listRow}>
                <View style={styles.listText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {ex.name || ex.title || 'Examination'}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[ex.examType, formatShortDate(ex.startDate), ex.venue].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </View>
            ))
          )}
        </SectionCard>

        {/* Leave summary: values from the backend */}
        {!!leave && (
          <SectionCard title="Leave" subtitle={`Annual quota ${leave.totalAnnualQuota} day(s)`}>
            <View style={styles.leaveRow}>
              <Text style={styles.leaveItem}>Balance: {leave.remainingBalance}</Text>
              <Text style={styles.leaveItem}>Approved: {leave.totalApprovedDays}</Text>
              <Text style={styles.leaveItem}>Pending: {leave.pendingRequests}</Text>
            </View>
          </SectionCard>
        )}

        {/* Notices */}
        <SectionCard title="Notices" subtitle="Published for staff and teachers">
          {notices.length === 0 ? (
            <Text style={styles.emptyText}>No notices right now.</Text>
          ) : (
            notices.map((n) => (
              <TouchableOpacity
                key={n.id}
                style={styles.listRow}
                onPress={() => openModule('communication')}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <View style={styles.listText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {n.title || 'Notice'}
                  </Text>
                  <Text style={styles.rowMeta}>{formatShortDate(n.createdAt)}</Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </SectionCard>

        <View style={{ height: 24 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: BRAND_COLORS.surfaceSoft },
  content: { padding: 16, paddingBottom: 32 },
  banner: {
    backgroundColor: BRAND_COLORS.warningLight,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  bannerText: { color: BRAND_COLORS.warning, fontSize: 13, lineHeight: 18 },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.primary,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
  },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF' },
  avatarFallback: {
    backgroundColor: BRAND_COLORS.primaryBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  identityText: { flex: 1, marginLeft: 14 },
  welcomeLabel: { color: BRAND_COLORS.accentGoldLight, fontSize: 12, fontWeight: '600' },
  teacherName: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 2 },
  identityMeta: { color: '#C7D2E8', fontSize: 12, marginTop: 2 },
  classTeacherText: { color: BRAND_COLORS.accentGoldLight, fontSize: 12, marginTop: 4, fontWeight: '600' },
  dateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  dateText: { fontSize: 13, color: BRAND_COLORS.textSecondary, fontWeight: '600', flexShrink: 1 },
  sessionText: { fontSize: 12, color: BRAND_COLORS.textMuted },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  quickChip: {
    backgroundColor: BRAND_COLORS.surface,
    borderWidth: 1,
    borderColor: BRAND_COLORS.borderDark,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: 'center',
  },
  quickChipText: { color: BRAND_COLORS.primaryRoyal, fontSize: 13, fontWeight: '700' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BRAND_COLORS.borderColor,
    minHeight: 44,
  },
  listText: { flex: 1, paddingRight: 8 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: BRAND_COLORS.textPrimary },
  rowMeta: { fontSize: 12, color: BRAND_COLORS.textMuted, marginTop: 2 },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BRAND_COLORS.borderColor,
  },
  slotTime: { width: 72 },
  slotTimeText: { fontSize: 13, fontWeight: '700', color: BRAND_COLORS.primaryRoyal },
  slotPeriod: { fontSize: 11, color: BRAND_COLORS.textMuted, marginTop: 2 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 11, fontWeight: '700' },
  emptyText: { fontSize: 13, color: BRAND_COLORS.textMuted, paddingVertical: 8 },
  warnText: { fontSize: 12, color: BRAND_COLORS.warning, marginBottom: 8 },
  leaveRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  leaveItem: { fontSize: 13, color: BRAND_COLORS.textSecondary, fontWeight: '600' },

});
