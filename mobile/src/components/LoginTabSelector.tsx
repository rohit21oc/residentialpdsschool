import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { BRAND_COLORS } from '../utils/branding';
import { LoginTabType } from '../types';

interface LoginTabSelectorProps {
  activeTab: LoginTabType;
  onSelectTab: (tab: LoginTabType) => void;
  disabled?: boolean;
}

export const LoginTabSelector: React.FC<LoginTabSelectorProps> = ({
  activeTab,
  onSelectTab,
  disabled = false,
}) => {
  const tabs: Array<{ id: LoginTabType; title: string; subtitle: string }> = [
    { id: 'staff', title: 'Admin / Staff', subtitle: 'Faculty & Office' },
    { id: 'student', title: 'Student', subtitle: 'Learner Portal' },
    { id: 'parent', title: 'Parent', subtitle: 'Guardian Portal' },
  ];

  return (
    <View style={styles.container}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <TouchableOpacity
            key={tab.id}
            style={[
              styles.tabButton,
              isActive && styles.tabButtonActive,
            ]}
            onPress={() => onSelectTab(tab.id)}
            disabled={disabled}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.tabTitle,
                isActive && styles.tabTitleActive,
              ]}
              numberOfLines={1}
            >
              {tab.title}
            </Text>
            <Text
              style={[
                styles.tabSubtitle,
                isActive && styles.tabSubtitleActive,
              ]}
              numberOfLines={1}
            >
              {tab.subtitle}
            </Text>
            {isActive && <View style={styles.activeIndicator} />}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#EEF2F6',
    borderRadius: 14,
    padding: 4,
    marginHorizontal: 16,
    marginVertical: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    position: 'relative',
  },
  tabButtonActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  tabTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    textAlign: 'center',
  },
  tabTitleActive: {
    color: BRAND_COLORS.primaryRoyal,
    fontWeight: '700',
  },
  tabSubtitle: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 2,
    textAlign: 'center',
  },
  tabSubtitleActive: {
    color: '#475569',
  },
  activeIndicator: {
    position: 'absolute',
    bottom: 2,
    width: 16,
    height: 2.5,
    backgroundColor: BRAND_COLORS.accentGold,
    borderRadius: 2,
  },
});
