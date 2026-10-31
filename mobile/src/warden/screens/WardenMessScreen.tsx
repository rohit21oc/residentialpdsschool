import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { TH, FONT } from '../../theme/teacherHome';
import { T } from '../../components/teacher-home/T';
import { Icon } from '../../components/teacher-home/Icon';
import { Banner, Screen, SkeletonList, SPACE, StateBlock } from '../../parent/ui';
import { MessMenu, wardenApi } from '../wardenApi';
import { indiaDate, MEAL_LABEL, MEALS, MealKind, nightLabel, parseItems, shiftDate } from '../wardenRules';
import { PrimaryButton, WardenHeader } from '../wardenUi';

type Form = Record<MealKind, { time: string; items: string }>;

const emptyForm = (): Form => ({ BREAKFAST: { time: '', items: '' }, LUNCH: { time: '', items: '' }, DINNER: { time: '', items: '' } });

const formFrom = (m: MessMenu | undefined): Form => {
  const f = emptyForm();
  for (const meal of m?.menu?.meals || []) f[meal.meal] = { time: meal.time || '', items: meal.items.join(', ') };
  return f;
};

const dayLabel = (iso: string, today: string) => (iso === today ? 'Today' : iso === shiftDate(today, 1) ? 'Tomorrow' : nightLabel(iso, today));

/** Daily mess menu (Breakfast / Lunch / Dinner with timings). The warden can set it; no billing here. */
export const WardenMessScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const today = indiaDate();
  const [date, setDate] = useState(today);
  const [menus, setMenus] = useState<MessMenu[]>([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Form>(emptyForm());
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    async (pull = false) => {
      if (pull) setRefreshing(true);
      const r = await wardenApi.mess(date);
      if (r.ok) {
        setMenus(r.data || []);
        setError(null);
      } else setError(r.error || 'The mess menu could not be loaded.');
      setLoading(false);
      setRefreshing(false);
    },
    [date]
  );
  useEffect(() => {
    setLoading(true);
    setEditing(false);
    void load();
  }, [load]);

  const cur = menus[idx] || menus[0];

  const startEdit = () => {
    setForm(formFrom(cur));
    setNotice(cur?.menu?.notice || '');
    setEditing(true);
  };

  const save = async () => {
    if (!cur) return;
    const meals = MEALS.map((m) => ({ meal: m, time: form[m].time.trim() || undefined, items: parseItems(form[m].items) })).filter((m) => m.items.length || m.time);
    setSaving(true);
    const r = await wardenApi.saveMess({ hostelId: cur.hostelId, date, meals, notice: notice.trim() });
    setSaving(false);
    if (!r.ok) return Alert.alert('Menu not saved', r.error || 'Please try again.');
    setEditing(false);
    void load();
  };

  const remove = () => {
    if (!cur) return;
    Alert.alert('Delete menu?', `The mess menu for ${date} will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const r = await wardenApi.deleteMess(cur.hostelId, date);
          if (!r.ok) Alert.alert('Not deleted', r.error || 'Please try again.');
          void load();
        },
      },
    ]);
  };

  return (
    <Screen header={<WardenHeader title="Mess Menu" subtitle={cur?.hostelName} onBack={onBack} />} refreshing={refreshing} onRefresh={() => load(true)}>
      <View style={styles.dateRow}>
        <TouchableOpacity style={styles.dBtn} onPress={() => setDate(shiftDate(date, -1))} accessibilityRole="button" accessibilityLabel="Previous day">
          <Icon name="chevron-left" size={20} color={TH.navy} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T style={styles.dTitle}>{dayLabel(date, today)}</T>
          <T style={styles.dSub}>{date}</T>
        </View>
        <TouchableOpacity style={styles.dBtn} onPress={() => setDate(shiftDate(date, 1))} accessibilityRole="button" accessibilityLabel="Next day">
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="chevron-left" size={20} color={TH.navy} />
          </View>
        </TouchableOpacity>
      </View>

      {menus.length > 1 && (
        <View style={styles.hostelRow}>
          {menus.map((m, i) => (
            <TouchableOpacity key={m.hostelId} onPress={() => setIdx(i)} style={[styles.hChip, i === idx && styles.hChipOn]} accessibilityRole="button" accessibilityState={{ selected: i === idx }}>
              <T style={[styles.hChipText, i === idx && { color: '#FFFFFF' }]}>{m.hostelName}</T>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {loading ? (
        <SkeletonList rows={3} height={110} />
      ) : !cur ? (
        <StateBlock kind={error ? 'error' : 'empty'} icon="utensils" title={error ? 'Menu not available' : 'No hostel assigned'} message={error || undefined} onRetry={() => load()} />
      ) : editing ? (
        <>
          {MEALS.map((m) => (
            <View key={m} style={styles.card}>
              <T style={styles.mealTitle}>{MEAL_LABEL[m]}</T>
              <TextInput
                value={form[m].time}
                onChangeText={(v) => setForm((f) => ({ ...f, [m]: { ...f[m], time: v } }))}
                placeholder="Time (e.g. 7:30 AM – 8:15 AM)"
                placeholderTextColor={TH.muted}
                style={styles.input}
                accessibilityLabel={`${MEAL_LABEL[m]} time`}
              />
              <TextInput
                value={form[m].items}
                onChangeText={(v) => setForm((f) => ({ ...f, [m]: { ...f[m], items: v } }))}
                placeholder="Items, separated by commas"
                placeholderTextColor={TH.muted}
                style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                multiline
                accessibilityLabel={`${MEAL_LABEL[m]} items`}
              />
            </View>
          ))}
          <TextInput value={notice} onChangeText={setNotice} placeholder="Note for students (optional)" placeholderTextColor={TH.muted} style={styles.input} accessibilityLabel="Note" />
          <View style={{ flexDirection: 'row', gap: SPACE.sm }}>
            <View style={{ flex: 1 }}>
              <PrimaryButton label="Cancel" tone="outline" onPress={() => setEditing(false)} />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton label="Save menu" busy={saving} onPress={save} />
            </View>
          </View>
        </>
      ) : (
        <>
          {!!error && <Banner text={error} onRetry={() => load()} />}
          {!cur.menu ? (
            <StateBlock kind="empty" icon="utensils" title="No menu set for this day" message="Set the breakfast, lunch and dinner menu so students and staff know what is served." />
          ) : (
            <>
              {!!cur.carriedFrom && <Banner text={`No menu saved for this day yet. Showing the menu from ${cur.carriedFrom}.`} />}
              {MEALS.map((m) => {
                const meal = cur.menu!.meals.find((x) => x.meal === m);
                return (
                  <View key={m} style={styles.card}>
                    <View style={styles.mealHead}>
                      <View style={styles.mealIcon}>
                        <Icon name="utensils" size={18} color={TH.gold} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <T style={styles.mealTitle}>{MEAL_LABEL[m]}</T>
                        <T style={styles.mealTime}>{meal?.time || 'Time not set'}</T>
                      </View>
                    </View>
                    {meal?.items.length ? (
                      <View style={styles.items}>
                        {meal.items.map((it, i) => (
                          <View key={`${it}-${i}`} style={styles.item}>
                            <T style={styles.itemText}>{it}</T>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <T style={styles.mealTime}>Not set</T>
                    )}
                  </View>
                );
              })}
              {!!cur.menu.notice && <Banner text={cur.menu.notice} />}
              {!!cur.menu.updatedByName && !cur.carriedFrom && <T style={styles.updated}>Updated by {cur.menu.updatedByName}</T>}
            </>
          )}
          <PrimaryButton label={cur.menu && !cur.carriedFrom ? 'Edit menu' : 'Set menu for this day'} icon="utensils" tone="gold" onPress={startEdit} />
          {!!cur.menu && !cur.carriedFrom && <PrimaryButton label="Delete menu" tone="outline" icon="x" onPress={remove} />}
        </>
      )}
    </Screen>
  );
};

const styles = StyleSheet.create({
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, padding: SPACE.sm, borderRadius: 16, backgroundColor: TH.surface, borderWidth: 1, borderColor: TH.border },
  dBtn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: TH.tile },
  dTitle: { fontFamily: FONT.heading, fontSize: 18, color: TH.navy },
  dSub: { fontFamily: FONT.regular, fontSize: 12, color: TH.muted },
  hostelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  hChip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: TH.border, backgroundColor: TH.surface },
  hChipOn: { backgroundColor: TH.navy, borderColor: TH.navy },
  hChipText: { fontFamily: FONT.medium, fontSize: 13, color: TH.ink },
  card: { gap: SPACE.md, padding: SPACE.lg, borderRadius: 18, backgroundColor: TH.surface, borderWidth: 1, borderColor: TH.border },
  mealHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  mealIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: TH.navy, alignItems: 'center', justifyContent: 'center' },
  mealTitle: { fontFamily: FONT.heading, fontSize: 17, color: TH.navy },
  mealTime: { fontFamily: FONT.regular, fontSize: 13, color: TH.muted },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  item: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: TH.goldSoft },
  itemText: { fontFamily: FONT.medium, fontSize: 13, color: TH.goldInk },
  updated: { fontFamily: FONT.regular, fontSize: 12, color: TH.muted, textAlign: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderColor: TH.border, borderRadius: 12, paddingHorizontal: SPACE.md, paddingVertical: 10, fontFamily: FONT.regular, fontSize: 14, color: TH.ink, backgroundColor: TH.surface },
});
