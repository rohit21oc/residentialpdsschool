import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { BRAND_COLORS } from '../utils/branding';
import { User } from '../types';

import { TeacherBottomNav } from './teacher-home/TeacherBottomNav';


interface BottomNavBarProps {
  user: User;
  currentScreenId: string;
  onNavigate: (screenId: string) => void;
  onOpenDrawer: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  user,
  currentScreenId,
  onNavigate,
  onOpenDrawer,
}) => {
  // Teachers use the four-tab bar from the Figma design (Home, My Students, Attendance, Profile).
  if (user.role === 'TEACHER') {
    return <TeacherBottomNav currentScreenId={currentScreenId} onNavigate={onNavigate} />;
  }
  // Determine role-relevant primary 3rd tab
  let primaryTab = { id: 'student-attendance', label: 'Attendance', icon: '📋' };
  if (['ACCOUNTANT', 'HOSTEL_WARDEN', 'TRANSPORT_MANAGER', 'HR_STAFF'].includes(user.role)) {
    primaryTab = { id: 'my-payroll', label: 'Payroll', icon: '💵' };
  } else if (user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN' || user.role === 'PRINCIPAL') {
    primaryTab = { id: 'staff-attendance', label: 'Staff Att.', icon: '👥' };
  }

  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: '📊' },
    { id: 'timetable', label: 'Timetable', icon: '📅' },
    primaryTab,
    { id: 'profile', label: 'Profile', icon: '👤' },
  ];

  return (
    <View style={styles.container}>
      {tabs.map((tab) => {
        const isActive = currentScreenId === tab.id;
        return (
          <TouchableOpacity
            key={tab.id}
            style={styles.tabButton}
            onPress={() => onNavigate(tab.id)}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabIcon, isActive && styles.tabIconActive]}>
              {tab.icon}
            </Text>
            <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]} numberOfLines={1}>
              {tab.label}
            </Text>
            {isActive && <View style={styles.activeIndicator} />}
          </TouchableOpacity>
        );
      })}

      {/* Menu / Drawer Tab */}
      <TouchableOpacity
        style={styles.tabButton}
        onPress={onOpenDrawer}
        activeOpacity={0.7}
      >
        <Text style={styles.tabIcon}>☰</Text>
        <Text style={styles.tabLabel}>More</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingVertical: 6,
    paddingHorizontal: 8,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  tabIcon: {
    fontSize: 18,
    color: '#64748B',
  },
  tabIconActive: {
    transform: [{ scale: 1.1 }],
  },
  tabLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 2,
  },
  tabLabelActive: {
    color: BRAND_COLORS.primaryRoyal,
    fontWeight: '800',
  },
  activeIndicator: {
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: BRAND_COLORS.accentGold,
    marginTop: 3,
  },
});
