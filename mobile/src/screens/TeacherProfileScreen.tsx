import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Image,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { User, StaffAttendanceRecord } from '../types';
import type { TeacherDashboardSummary } from '../types/teacher';
import { SchoolHeader } from '../components/SchoolHeader';
import { SectionCard } from '../components/ui/SectionCard';
import { StatTile } from '../components/ui/StatTile';
import { StateView } from '../components/ui/StateView';
import { apiService } from '../services/apiService';
import { BRAND_COLORS, resolveFileUrl } from '../utils/branding';
import { getAuthorizedModulesForUser } from '../utils/rbac';
import { summarizeOwnAttendance, OwnAttendanceSummary } from '../utils/teacherProfileRules';

interface TeacherProfileScreenProps {
  user: User;
  onBack: () => void;
  onOpenMenu: () => void;
  onLogout: () => void;
  onNavigateModule: (moduleId: string) => void;
}

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthLabel = (d: Date) => d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const shortDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
const NOT_RECORDED = 'Not recorded';

const STATUS_LABEL: Record<StaffAttendanceRecord['status'], string> = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LEAVE: 'Leave',
  LATE: 'Late',
  HALF_DAY: 'Half day',
};

/**
 * Teacher's own profile, loaded from the teacher-scoped dashboard summary.
 * Own attendance comes from /api/staff-attendance, which the server filters to the
 * caller's own records for teacher tokens. The screen is read-only.
 */
export const TeacherProfileScreen: React.FC<TeacherProfileScreenProps> = ({
  user,
  onBack,
  onOpenMenu,
  onLogout,
  onNavigateModule,
}) => {
  const [summary, setSummary] = useState<TeacherDashboardSummary | null>(null);
  const [profileState, setProfileState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [profileError, setProfileError] = useState('');

  const [attendance, setAttendance] = useState<OwnAttendanceSummary | null>(null);
  const [attState, setAttState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attError, setAttError] = useState('');

  const [refreshing, setRefreshing] = useState(false);
  const requestSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const permittedModuleIds = useMemo(
    () => new Set(getAuthorizedModulesForUser(user).map((m) => m.id)),
    [user]
  );

  const load = useCallback(
    async (isRefresh = false) => {
      const seq = ++requestSeq.current;
      if (!isRefresh) {
        setProfileState('loading');
        setAttState('loading');
      }

      const now = new Date();
      const [profileRes, attRes] = await Promise.all([
        apiService.getTeacherDashboardSummary(),
        apiService.getStaffAttendance({}),
      ]);
      if (!mounted.current || seq !== requestSeq.current) return;

      if (profileRes.ok && profileRes.data) {
        setSummary(profileRes.data);
        setProfileError('');
        setProfileState('ready');
      } else if (summary) {
        setProfileError(profileRes.error || 'Could not refresh your profile.');
        setProfileState('ready');
      } else {
        setProfileError(profileRes.error || 'Could not load your profile.');
        setProfileState('error');
      }

      if (attRes.ok) {
        setAttendance(summarizeOwnAttendance(attRes.data, user, monthKey(now)));
        setAttError('');
        setAttState('ready');
      } else {
        setAttError(attRes.error || 'Attendance could not be loaded.');
        setAttState('error');
      }
      setRefreshing(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, summary]
  );

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const renderHeader = () => (
    <SchoolHeader
      user={user}
      showBack
      onBack={onBack}
      onOpenMenu={onOpenMenu}
      title="My Profile"
    />
  );

  if (profileState === 'loading' && !summary) {
    return (
      <SafeAreaView style={styles.safeArea}>
        {renderHeader()}
        <StateView variant="loading" title="Loading your profile" />
      </SafeAreaView>
    );
  }

  if (profileState === 'error' || !summary) {
    return (
      <SafeAreaView style={styles.safeArea}>
        {renderHeader()}
        <StateView
          variant="error"
          title="Profile unavailable"
          message={profileError || 'Please check your connection and try again.'}
          onRetry={() => load(false)}
        />
      </SafeAreaView>
    );
  }

  const t = summary.teacher;
  // Prefer the signed-in user's own employee ID; the server substitutes a default when it is missing.
  const employeeId = user.employeeId || t.employeeId || '';
  const avatarUrl = t.avatar ? resolveFileUrl(t.avatar) : '';
  const subjects = t.assignedSubjects ?? summary.assignedSubjects ?? [];
  const val = (v?: string) => (v && v.trim() ? v : NOT_RECORDED);
  const now = new Date();

  return (
    <SafeAreaView style={styles.safeArea}>
      {renderHeader()}
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load(true);
            }}
            colors={[BRAND_COLORS.primaryBright]}
          />
        }
      >
        {!!profileError && (
          <View style={styles.banner} accessibilityRole="alert">
            <Text style={styles.bannerText}>{profileError} Showing the last loaded data.</Text>
          </View>
        )}

        <View style={styles.identity}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatar} accessibilityLabel="Profile photo" />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitials}>{(t.name || 'T').charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <Text style={styles.name}>{t.name || user.name}</Text>
          <Text style={styles.role}>{val(t.designation)}</Text>
        </View>

        <SectionCard title="Profile details" subtitle="From your staff record">
          <DetailRow label="Employee ID" value={val(employeeId)} />
          <DetailRow label="Department" value={val(t.department)} />
          <DetailRow label="Class teacher of" value={val(t.classTeacherOf)} />
          <DetailRow label="Email" value={val(t.email)} />
          <DetailRow label="Phone" value={val(t.phone)} />
          <DetailRow label="Subjects" value={subjects.length ? subjects.join(', ') : NOT_RECORDED} />
        </SectionCard>

        <SectionCard title="Payroll & ID card" subtitle="Your own salary slips and staff ID card">
          {permittedModuleIds.has('my-payroll') && (
            <TouchableOpacity
              style={styles.linkButton}
              onPress={() => onNavigateModule('my-payroll')}
              accessibilityRole="button"
              accessibilityLabel="Open my payroll and payslips"
            >
              <Text style={styles.linkButtonText}>My Payroll & Payslips</Text>
            </TouchableOpacity>
          )}
          {permittedModuleIds.has('my-id-card') && (
            <TouchableOpacity
              style={styles.linkButton}
              onPress={() => onNavigateModule('my-id-card')}
              accessibilityRole="button"
              accessibilityLabel="Open my ID card"
            >
              <Text style={styles.linkButtonText}>My ID Card</Text>
            </TouchableOpacity>
          )}
        </SectionCard>

        <SectionCard
          title="My attendance"
          subtitle={`${monthLabel(now)} · your own records only`}
        >
          {attState === 'loading' && <StateView variant="loading" title="Loading attendance" />}
          {attState === 'error' && (
            <StateView
              variant="error"
              title="Attendance unavailable"
              message={attError}
              onRetry={() => load(false)}
            />
          )}
          {attState === 'ready' && attendance && attendance.total === 0 && (
            <StateView
              variant="empty"
              title="No attendance recorded"
              message={`No attendance has been recorded for ${monthLabel(now)} yet.`}
            />
          )}
          {attState === 'ready' && attendance && attendance.total > 0 && (
            <>
              <View style={styles.statsGrid}>
                <StatTile label="Present" value={attendance.present} tone="success" />
                <StatTile label="Absent" value={attendance.absent} tone={attendance.absent > 0 ? 'warning' : 'default'} />
                <StatTile label="Leave" value={attendance.leave} />
                <StatTile label="Late" value={attendance.late} />
              </View>
              {attendance.records.slice(0, 10).map((r, i) => (
                <View key={`${r.date}-${i}`} style={styles.attRow}>
                  <Text style={styles.attDate}>{shortDate(r.date)}</Text>
                  <Text style={styles.attStatus}>{STATUS_LABEL[r.status] || r.status}</Text>
                  {!!r.remarks && <Text style={styles.attRemarks} numberOfLines={1}>{r.remarks}</Text>}
                </View>
              ))}
            </>
          )}
        </SectionCard>

        <TouchableOpacity style={styles.logout} onPress={onLogout} accessibilityRole="button">
          <Text style={styles.logoutText}>Sign out from this device</Text>
        </TouchableOpacity>
        <View style={{ height: 24 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const DetailRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.detailRow}>
    <Text style={styles.detailLabel}>{label}</Text>
    <Text style={[styles.detailValue, value === NOT_RECORDED && styles.notRecorded]}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: BRAND_COLORS.surfaceSoft },
  content: { padding: 16, paddingBottom: 32 },
  banner: { backgroundColor: BRAND_COLORS.warningLight, borderRadius: 10, padding: 12, marginBottom: 12 },
  bannerText: { color: BRAND_COLORS.warning, fontSize: 13, lineHeight: 18 },
  identity: { alignItems: 'center', marginBottom: 16 },
  avatar: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#FFFFFF' },
  avatarFallback: { backgroundColor: BRAND_COLORS.primaryRoyal, alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' },
  name: { fontSize: 18, fontWeight: '800', color: BRAND_COLORS.textPrimary, marginTop: 10 },
  role: { fontSize: 13, color: BRAND_COLORS.textMuted, marginTop: 2 },
  detailRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BRAND_COLORS.borderColor,
  },
  detailLabel: { fontSize: 12, color: BRAND_COLORS.textMuted, fontWeight: '600' },
  detailValue: { fontSize: 14, color: BRAND_COLORS.textPrimary, marginTop: 2 },
  notRecorded: { color: BRAND_COLORS.textMuted, fontStyle: 'italic' },
  linkButton: {
    backgroundColor: BRAND_COLORS.surface,
    borderWidth: 1,
    borderColor: BRAND_COLORS.borderDark,
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  linkButtonText: { color: BRAND_COLORS.primaryRoyal, fontSize: 14, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  attRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: BRAND_COLORS.borderColor,
  },
  attDate: { width: 70, fontSize: 13, color: BRAND_COLORS.textSecondary, fontWeight: '600' },
  attStatus: { fontSize: 13, color: BRAND_COLORS.textPrimary, fontWeight: '600', width: 84 },
  attRemarks: { flex: 1, fontSize: 12, color: BRAND_COLORS.textMuted },
  logout: {
    marginTop: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: BRAND_COLORS.errorLight,
  },
  logoutText: { color: BRAND_COLORS.error, fontSize: 14, fontWeight: '700' },
});
