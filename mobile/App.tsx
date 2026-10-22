import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as Updates from 'expo-updates';
import { AppNavigator } from './src/navigation/AppNavigator';
import { BRAND_COLORS } from './src/utils/branding';
import { FONT_ASSETS } from './src/theme/teacherHome';

export default function App() {
  // Bundled Outfit / Plus Jakarta Sans. If loading fails the app still renders with system fonts.
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);

  // OTA updates (EAS Update): on launch, check for a newer JS bundle and apply it right away.
  // Skipped in dev; any failure is ignored so the app still opens normally.
  useEffect(() => {
    if (__DEV__) return;
    (async () => {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch (e) {
        console.log('Update check failed', e);
      }
    })();
  }, []);

  if (!fontsLoaded && !fontError) {
    return <View style={styles.loading} />;
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor={BRAND_COLORS.primary} translucent={false} />
      <AppNavigator />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: BRAND_COLORS.primary,
  },
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
});
