import React from 'react';
import { View, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { AppNavigator } from './src/navigation/AppNavigator';
import { BRAND_COLORS } from './src/utils/branding';
import { FONT_ASSETS } from './src/theme/teacherHome';

export default function App() {
  // Bundled Outfit / Plus Jakarta Sans. If loading fails the app still renders with system fonts.
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);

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
