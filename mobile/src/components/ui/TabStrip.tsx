import React from 'react';
import { ScrollView, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { BRAND_COLORS } from '../../utils/branding';

interface Props { tabs: Array<{ id: string; label: string }>; active: string; onChange: (id: string) => void }

export const TabStrip: React.FC<Props> = ({ tabs, active, onChange }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.content}>
    {tabs.map((t) => (
      <TouchableOpacity key={t.id} style={[styles.tab, active === t.id && styles.tabActive]} onPress={() => onChange(t.id)} activeOpacity={0.7} accessibilityRole="tab" accessibilityState={{ selected: active === t.id }}>
        <Text style={[styles.text, active === t.id && styles.textActive]}>{t.label}</Text>
      </TouchableOpacity>
    ))}
  </ScrollView>
);

const styles = StyleSheet.create({
  strip: { flexGrow: 0, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: BRAND_COLORS.borderColor },
  content: { paddingHorizontal: 12 },
  tab: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: BRAND_COLORS.accentGold },
  text: { fontSize: 13, fontWeight: '600', color: BRAND_COLORS.textMuted },
  textActive: { color: BRAND_COLORS.primary, fontWeight: '800' },
});
