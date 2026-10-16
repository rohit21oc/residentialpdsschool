import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { MobileModule } from '../types';
import { BRAND_COLORS } from '../utils/branding';

interface ModuleCardProps {
  module: MobileModule;
  onPress: (module: MobileModule) => void;
  disabled?: boolean;
}

export const ModuleCard: React.FC<ModuleCardProps> = ({
  module,
  onPress,
  disabled = false,
}) => {
  return (
    <TouchableOpacity
      style={[
        styles.card,
        !module.isImplementedInPhase1 && styles.cardPhase2,
      ]}
      onPress={() => onPress(module)}
      disabled={disabled}
      activeOpacity={0.7}
    >
      <View style={styles.topRow}>
        {/* Color Accent Indicator */}
        <View style={[styles.iconBox, { backgroundColor: module.color }]}>
          <Text style={styles.iconLetter}>
            {module.title.charAt(0).toUpperCase()}
          </Text>
        </View>

        {/* Status / Phase Tag */}
        {module.isImplementedInPhase1 ? (
          <View style={styles.activeTag}>
            <Text style={styles.activeTagText}>Active</Text>
          </View>
        ) : (
          <View style={styles.phase2Tag}>
            <Text style={styles.phase2TagText}>Phase 2</Text>
          </View>
        )}
      </View>

      <Text style={styles.title} numberOfLines={1}>
        {module.title}
      </Text>
      <Text style={styles.description} numberOfLines={2}>
        {module.description}
      </Text>

      <View style={styles.footerRow}>
        <Text style={styles.tapPrompt}>
          {module.isImplementedInPhase1 ? 'Open Module →' : 'Roadmap'}
        </Text>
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
  cardPhase2: {
    backgroundColor: '#FAFAFA',
    borderColor: '#E5E7EB',
    opacity: 0.85,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLetter: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  activeTag: {
    backgroundColor: '#ECFDF3',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A6F4C5',
  },
  activeTagText: {
    color: '#027A48',
    fontSize: 10,
    fontWeight: '700',
  },
  phase2Tag: {
    backgroundColor: '#F2F4F7',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D0D5DD',
  },
  phase2TagText: {
    color: '#667085',
    fontSize: 10,
    fontWeight: '600',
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
