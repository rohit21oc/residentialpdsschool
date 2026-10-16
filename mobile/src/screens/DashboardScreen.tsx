import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { User, MobileModule, TimetableSlot } from '../types';
import { SchoolHeader } from '../components/SchoolHeader';
import { ModuleCard } from '../components/ModuleCard';
import { getAuthorizedModulesForUser, getModuleTitleForUser, formatRoleLabel } from '../utils/rbac';
import { BRAND_COLORS, SCHOOL_INFO } from '../utils/branding';
import { apiService } from '../services/apiService';

interface DashboardScreenProps {
  user: User;
  onLogout: () => void;
  onOpenMenu: () => void;
  onOpenProfile: () => void;
  onNavigateModule: (moduleId: string) => void;
}

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  user,
  onLogout,
  onOpenMenu,
  onOpenProfile,
  onNavigateModule,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const [todaySlots, setTodaySlots] = useState<TimetableSlot[]>([]);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [loadingSchedule, setLoadingSchedule] = useState(true);

  const roleName = formatRoleLabel(user.role);
  const authorizedModules = getAuthorizedModulesForUser(user).filter((m) => m.id !== 'dashboard');

  const todayDate = new Date();
  const dayName = DAYS_OF_WEEK[todayDate.getDay()];
  const formattedDate = todayDate.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const loadDashboardData = async () => {
    setLoadingSchedule(true);
    try {
      // 1. Fetch today's timetable slots
      const timetableRes = await apiService.getTimetables();
      if (timetableRes.ok && Array.isArray(timetableRes.data)) {
        const slotsForToday = timetableRes.data.filter(
          (t) => (t.dayOfWeek || '').trim().toLowerCase() === dayName.toLowerCase()
        );
        setTodaySlots(slotsForToday.sort((a, b) => (a.periodNumber || 0) - (b.periodNumber || 0)));
      }

      // 2. Fetch dashboard summary if admin or teacher
      const summaryRes = await apiService.getDashboardSummary();
      if (summaryRes.ok && summaryRes.data) {
        setDashboardData(summaryRes.data);
      }
    } catch (err) {
      console.warn('[Dashboard] Error loading dashboard data:', err);
    } finally {
      setLoadingSchedule(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, [user.id]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await apiService.verifyCurrentSession();
    await loadDashboardData();
  };

  const handleModuleClick = (module: MobileModule) => {
    onNavigateModule(module.id);
  };

  const isTeacher = user.role === 'TEACHER';
  const isAdmin = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'].includes(user.role);

  return (
    <SafeAreaView style={styles.safeArea}>
      <SchoolHeader
        user={user}
        onOpenMenu={onOpenMenu}
        onOpenProfile={onOpenProfile}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[BRAND_COLORS.primaryBright]}
          />
        }
      >
        {/* Welcome Greeting Card */}
        <View style={styles.welcomeCard}>
          <View style={styles.welcomeTop}>
            <View style={styles.welcomeTextCol}>
              <Text style={styles.greetingText}>Welcome back,</Text>
              <Text style={styles.userNameText} numberOfLines={1}>
                {user.name}
              </Text>
            </View>
            <View style={styles.roleTag}>
              <Text style={styles.roleTagText}>{roleName}</Text>
            </View>
          </View>

          <View style={styles.welcomeMetaRow}>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>TODAY</Text>
              <Text style={styles.metaValue}>{formattedDate}</Text>
            </View>
            <View style={styles.metaDivider} />
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>SESSION</Text>
              <Text style={styles.metaValue}>{SCHOOL_INFO.currentSession}</Text>
            </View>
            <View style={styles.metaDivider} />
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>AFFILIATION</Text>
              <Text style={styles.metaValue}>CBSE Board</Text>
            </View>
          </View>
        </View>

        {/* Today's Schedule Card */}
        <View style={styles.cardContainer}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderTitleRow}>
              <Text style={styles.cardSectionIcon}>📅</Text>
              <Text style={styles.cardSectionTitle}>
                {isTeacher ? 'My Schedule Today' : 'Today\'s Timetable'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => onNavigateModule('timetable')}
              activeOpacity={0.7}
            >
              <Text style={styles.viewAllLink}>Full Week →</Text>
            </TouchableOpacity>
          </View>

          {loadingSchedule ? (
            <View style={styles.scheduleLoadingBox}>
              <ActivityIndicator size="small" color={BRAND_COLORS.primaryRoyal} />
              <Text style={styles.scheduleLoadingText}>Loading today's schedule...</Text>
            </View>
          ) : todaySlots.length > 0 ? (
            <View style={styles.slotsList}>
              {todaySlots.slice(0, 3).map((slot) => (
                <View key={slot.id || `${slot.periodNumber}-${slot.dayOfWeek}`} style={styles.slotRow}>
                  <View style={styles.slotPeriodPill}>
                    <Text style={styles.slotPeriodNum}>P{slot.periodNumber}</Text>
                    <Text style={styles.slotPeriodTime}>{slot.startTime || '09:00'}</Text>
                  </View>
                  <View style={styles.slotDetails}>
                    <Text style={styles.slotSubject} numberOfLines={1}>
                      {slot.subjectName}
                    </Text>
                    <Text style={styles.slotClass}>
                      Class: {slot.className || slot.classId} {slot.section ? `(${slot.section})` : ''}
                      {slot.roomNumber ? ` • Room ${slot.roomNumber}` : ''}
                    </Text>
                  </View>
                </View>
              ))}

              {todaySlots.length > 3 && (
                <TouchableOpacity
                  style={styles.moreSlotsBtn}
                  onPress={() => onNavigateModule('timetable')}
                  activeOpacity={0.7}
                >
                  <Text style={styles.moreSlotsText}>
                    + {todaySlots.length - 3} more periods scheduled today
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={styles.emptyScheduleBox}>
              <Text style={styles.emptyScheduleText}>
                No scheduled periods for {dayName}. Tap to view full timetable.
              </Text>
            </View>
          )}
        </View>

        {/* Role-Specific Today's Attendance Summary Card */}
        {isAdmin && dashboardData?.attendance && (
          <View style={styles.cardContainer}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderTitleRow}>
                <Text style={styles.cardSectionIcon}>📊</Text>
                <Text style={styles.cardSectionTitle}>Campus Attendance Overview</Text>
              </View>
              <TouchableOpacity
                onPress={() => onNavigateModule('staff-attendance')}
                activeOpacity={0.7}
              >
                <Text style={styles.viewAllLink}>Staff Register →</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.statsMetricsRow}>
              <View style={[styles.statBox, { backgroundColor: '#ECFDF3' }]}>
                <Text style={[styles.statNum, { color: '#16803C' }]}>
                  {dashboardData.attendance.present || 0}
                </Text>
                <Text style={[styles.statLabel, { color: '#16803C' }]}>Students Present</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: '#FEF2F2' }]}>
                <Text style={[styles.statNum, { color: '#D92D20' }]}>
                  {dashboardData.attendance.absent || 0}
                </Text>
                <Text style={[styles.statLabel, { color: '#D92D20' }]}>Students Absent</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: '#EFF6FF' }]}>
                <Text style={[styles.statNum, { color: '#175CD3' }]}>
                  {dashboardData.staffAttendance?.present || 0}
                </Text>
                <Text style={[styles.statLabel, { color: '#175CD3' }]}>Staff On Duty</Text>
              </View>
            </View>
          </View>
        )}

        {isTeacher && (
          <View style={styles.actionBanner}>
            <View style={styles.actionBannerTextCol}>
              <Text style={styles.actionBannerTitle}>Daily Student Attendance</Text>
              <Text style={styles.actionBannerSub}>
                Mark & submit attendance for your assigned classes.
              </Text>
            </View>
            <TouchableOpacity
              style={styles.actionBannerBtn}
              onPress={() => onNavigateModule('student-attendance')}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBannerBtnText}>Take Attendance →</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Quick Actions & Permitted Modules Grid */}
        <View style={styles.modulesSection}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionHeaderTitle}>Authorized Campus Modules</Text>
            <Text style={styles.sectionHeaderSubtitle}>
              {authorizedModules.length} permitted areas for {roleName}
            </Text>
          </View>

          <View style={styles.modulesGrid}>
            {authorizedModules.map((module) => {
              const displayTitle = getModuleTitleForUser(module, user);
              return (
                <ModuleCard
                  key={module.id}
                  module={module}
                  titleOverride={displayTitle}
                  onPress={handleModuleClick}
                />
              );
            })}
          </View>
        </View>

        {/* Institutional IT Support Footer */}
        <View style={styles.supportBox}>
          <Text style={styles.supportTitle}>RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR</Text>
          <Text style={styles.supportSub}>
            Affiliated to CBSE, New Delhi (10030206405) • School Code: PDS-7821{'\n'}
            Campus Helpline: {SCHOOL_INFO.phone} • {SCHOOL_INFO.email}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F7F9FC',
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  welcomeCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  welcomeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  welcomeTextCol: {
    flex: 1,
    marginRight: 8,
  },
  greetingText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  userNameText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 1,
  },
  roleTag: {
    backgroundColor: '#EFF6FF',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  roleTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: BRAND_COLORS.primaryRoyal,
  },
  welcomeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  metaItem: {
    flex: 1,
    alignItems: 'center',
  },
  metaDivider: {
    width: 1,
    height: 20,
    backgroundColor: '#E2E8F0',
  },
  metaLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  metaValue: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    marginTop: 2,
  },
  cardContainer: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cardHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardSectionIcon: {
    fontSize: 16,
  },
  cardSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  viewAllLink: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND_COLORS.primaryRoyal,
  },
  scheduleLoadingBox: {
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  scheduleLoadingText: {
    fontSize: 11,
    color: '#64748B',
  },
  slotsList: {
    gap: 8,
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  slotPeriodPill: {
    backgroundColor: BRAND_COLORS.primary,
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  slotPeriodNum: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  slotPeriodTime: {
    color: BRAND_COLORS.accentGoldLight,
    fontSize: 8,
    marginTop: 1,
  },
  slotDetails: {
    flex: 1,
  },
  slotSubject: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  slotClass: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  moreSlotsBtn: {
    paddingVertical: 6,
    alignItems: 'center',
  },
  moreSlotsText: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND_COLORS.primaryBright,
  },
  emptyScheduleBox: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  emptyScheduleText: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
  },
  statsMetricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 8,
  },
  statNum: {
    fontSize: 16,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 9,
    fontWeight: '700',
    marginTop: 2,
    textAlign: 'center',
  },
  actionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0B1F4B',
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 14,
    padding: 14,
  },
  actionBannerTextCol: {
    flex: 1,
    marginRight: 10,
  },
  actionBannerTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  actionBannerSub: {
    color: '#94A3B8',
    fontSize: 10,
    marginTop: 2,
  },
  actionBannerBtn: {
    backgroundColor: BRAND_COLORS.accentGold,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  actionBannerBtnText: {
    color: '#0B1F4B',
    fontSize: 11,
    fontWeight: '800',
  },
  modulesSection: {
    marginHorizontal: 14,
    marginTop: 16,
  },
  sectionTitleRow: {
    marginBottom: 10,
  },
  sectionHeaderTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  sectionHeaderSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  modulesGrid: {
    marginTop: 4,
  },
  supportBox: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 14,
    marginTop: 16,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  supportTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: BRAND_COLORS.primaryRoyal,
    textAlign: 'center',
  },
  supportSub: {
    fontSize: 10,
    color: '#64748B',
    lineHeight: 14,
    textAlign: 'center',
    marginTop: 4,
  },
});
