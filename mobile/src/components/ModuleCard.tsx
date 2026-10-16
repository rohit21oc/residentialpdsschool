import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { MobileModule } from '../types';
import { BRAND_COLORS } from '../utils/branding';

interface ModuleCardProps {
  module: MobileModule;
  titleOverride?: string;
  onPress: (module: MobileModule) => void;
  disabled?: boolean;
}

export const ModuleCard: React.FC<ModuleCardProps> = ({
  module,
  titleOverride,
  onPress,
  disabled = false,
}) => {
  const displayTitle = titleOverride || module.title;

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={() => onPress(module)}
      disabled={disabled}
      activeOpacity={0.7}
    >
      <View style={styles.topRow}>
        {/* Color Accent Indicator with Icon */}
        <View style={[styles.iconBox, { backgroundColor: module.color }]}>
          <Text style={styles.iconEmoji}>{module.iconName || '📄'}</Text>
        </View>

        {/* Action Indicator */}
        <View style={styles.arrowPill}>
          <Text style={styles.arrowText}>→</Text>
        </View>
      </View>

      <Text style={styles.title} numberOfLines={1}>
        {displayTitle}
      </Text>
      <Text style={styles.description} numberOfLines={2}>
        {module.description}
      </Text>

      <View style={styles.footerRow}>
        <Text style={styles.tapPrompt}>Open Module</Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
    marginBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEmoji: {
    fontSize: 20,
  },
  arrowPill: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '700',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  description: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
    minHeight: 32,
  },
  footerRow: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  tapPrompt: {
    fontSize: 11,
    color: BRAND_COLORS.primaryBright,
    fontWeight: '600',
  },
});
