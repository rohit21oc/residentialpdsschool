import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { User, MobileModule } from '../types';
import { SchoolHeader } from '../components/SchoolHeader';
import { UserProfileCard } from '../components/UserProfileCard';
import { ModuleCard } from '../components/ModuleCard';
import { getAuthorizedModulesForUser, formatRoleLabel } from '../utils/rbac';
import { BRAND_COLORS, SCHOOL_INFO } from '../utils/branding';
import { apiService } from '../services/apiService';

interface DashboardScreenProps {
  user: User;
  onLogout: () => void;
  onOpenModule: (module: MobileModule) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  user,
  onLogout,
  onOpenModule,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const authorizedModules = getAuthorizedModulesForUser(user);
  const roleName = formatRoleLabel(user.role);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await apiService.verifyCurrentSession();
    } catch {}
    setRefreshing(false);
  };

  const handleModuleClick = (module: MobileModule) => {
    if (module.isImplementedInPhase1) {
      onOpenModule(module);
    } else {
      Alert.alert(
        `${module.title}`,
        `${module.description}\n\nThis operational module is scheduled for full mobile workflow in Phase 2. Please use the School Web ERP on desktop for advanced administration.`,
        [{ text: 'Got It' }]
      );
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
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
        {/* Header */}
        <SchoolHeader compact subtitle="Administrative & Faculty Portal" />

        {/* User Profile Card */}
        <UserProfileCard
          user={user}
          onLogout={onLogout}
          onRefreshSession={handleRefresh}
        />

        {/* Authorized Modules Section */}
        <View style={styles.modulesSection}>
          <View style={styles.sectionHeaderRow}>
            <View>
              <Text style={styles.sectionTitle}>Authorized Modules</Text>
              <Text style={styles.sectionSubtitle}>
                Role: {roleName} ({authorizedModules.length} permitted areas)
              </Text>
            </View>
            <View style={styles.rbacBadge}>
              <Text style={styles.rbacBadgeText}>RBAC Enforced</Text>
            </View>
          </View>

          {/* Module Grid */}
          <View style={styles.gridContainer}>
            {authorizedModules.map((module) => (
              <ModuleCard
                key={module.id}
                module={module}
                onPress={handleModuleClick}
              />
            ))}
          </View>

          {authorizedModules.length === 0 && (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No Authorized Modules</Text>
              <Text style={styles.emptySubtitle}>
                Your role does not have assigned operational permissions. Please contact the Super Administrator.
              </Text>
            </View>
          )}
        </View>

        {/* School Support Info */}
        <View style={styles.supportBox}>
          <Text style={styles.supportTitle}>Institutional IT Support</Text>
          <Text style={styles.supportText}>
            For role updates, permission changes, or technical inquiries:
          </Text>
          <Text style={styles.supportContact}>
            📞 {SCHOOL_INFO.phone} | ✉️ {SCHOOL_INFO.email}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 28,
  },
  modulesSection: {
    paddingHorizontal: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  sectionSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  rbacBadge: {
    backgroundColor: '#EEF2FF',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  rbacBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND_COLORS.primaryBright,
  },
  gridContainer: {
    marginTop: 4,
  },
  emptyContainer: {
    backgroundColor: '#FFFFFF',
    padding: 24,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  emptySubtitle: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  supportBox: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 18,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  supportTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  supportText: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },
  supportContact: {
    fontSize: 11,
    fontWeight: '600',
    color: BRAND_COLORS.primaryRoyal,
    marginTop: 4,
  },
});
