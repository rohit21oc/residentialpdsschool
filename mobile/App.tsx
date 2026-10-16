import React from 'react';
import { View, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AppNavigator } from './src/navigation/AppNavigator';
import { BRAND_COLORS } from './src/utils/branding';

export default function App() {
  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor={BRAND_COLORS.primary} translucent={false} />
      <AppNavigator />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
});
