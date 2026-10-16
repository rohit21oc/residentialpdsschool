import React, { useState, useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet, SafeAreaView, Text } from 'react-native';
import { User, MobileModule } from '../types';
import { authStorage } from '../services/authStorage';
import { apiService } from '../services/apiService';
import { LoginScreen } from '../screens/LoginScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { StudentDashboardScreen } from '../screens/StudentDashboardScreen';
import { ParentDashboardScreen } from '../screens/ParentDashboardScreen';
import { ModuleDetailScreen } from '../screens/ModuleDetailScreen';
import { BRAND_COLORS, SCHOOL_INFO } from '../utils/branding';

type ScreenState =
  | { name: 'AUTH_LOGIN' }
  | { name: 'STAFF_DASHBOARD'; user: User }
  | { name: 'STUDENT_DASHBOARD'; user: User }
  | { name: 'PARENT_DASHBOARD'; user: User }
  | { name: 'MODULE_DETAIL'; user: User; module: MobileModule; previousScreen: 'STAFF_DASHBOARD' | 'STUDENT_DASHBOARD' | 'PARENT_DASHBOARD' };

export const AppNavigator: React.FC = () => {
  const [screenState, setScreenState] = useState<ScreenState>({ name: 'AUTH_LOGIN' });
  const [isInitializing, setIsInitializing] = useState(true);

  // Check stored session on mount
  useEffect(() => {
    const bootstrap = async () => {
      try {
        const storedUser = authStorage.getUser();
        const storedToken = authStorage.getToken();

        if (storedToken && storedUser) {
          // Navigate to appropriate dashboard based on authenticated role
          routeUserToDashboard(storedUser);

          // Verify session in background
          apiService.verifyCurrentSession().then((res) => {
            if (!res.valid) {
              setScreenState({ name: 'AUTH_LOGIN' });
            }
          }).catch(() => {});
        } else {
          setScreenState({ name: 'AUTH_LOGIN' });
        }
      } catch {
        setScreenState({ name: 'AUTH_LOGIN' });
      } finally {
        setIsInitializing(false);
      }
    };

    bootstrap();
  }, []);

  const routeUserToDashboard = (user: User) => {
    if (user.role === 'STUDENT') {
      setScreenState({ name: 'STUDENT_DASHBOARD', user });
    } else if (user.role === 'PARENT') {
      setScreenState({ name: 'PARENT_DASHBOARD', user });
    } else {
      // All 10 Staff/Admin roles route to the Admin/Staff Dashboard
      setScreenState({ name: 'STAFF_DASHBOARD', user });
    }
  };

  const handleLoginSuccess = (user: User) => {
    routeUserToDashboard(user);
  };

  const handleLogout = async () => {
    await apiService.logout();
    setScreenState({ name: 'AUTH_LOGIN' });
  };

  const handleOpenModule = (
    module: MobileModule,
    currentScreen: 'STAFF_DASHBOARD' | 'STUDENT_DASHBOARD' | 'PARENT_DASHBOARD',
    user: User
  ) => {
    setScreenState({
      name: 'MODULE_DETAIL',
      user,
      module,
      previousScreen: currentScreen,
    });
  };

  const handleBackToDashboard = (
    previousScreen: 'STAFF_DASHBOARD' | 'STUDENT_DASHBOARD' | 'PARENT_DASHBOARD',
    user: User
  ) => {
    switch (previousScreen) {
      case 'STAFF_DASHBOARD':
        setScreenState({ name: 'STAFF_DASHBOARD', user });
        break;
      case 'STUDENT_DASHBOARD':
        setScreenState({ name: 'STUDENT_DASHBOARD', user });
        break;
      case 'PARENT_DASHBOARD':
        setScreenState({ name: 'PARENT_DASHBOARD', user });
        break;
    }
  };

  if (isInitializing) {
    return (
      <SafeAreaView style={styles.splashContainer}>
        <ActivityIndicator size="large" color={BRAND_COLORS.accentGold} />
        <Text style={styles.splashText}>{SCHOOL_INFO.name}</Text>
        <Text style={styles.splashSubtext}>Initializing Digital Campus...</Text>
      </SafeAreaView>
    );
  }

  switch (screenState.name) {
    case 'AUTH_LOGIN':
      return <LoginScreen onLoginSuccess={handleLoginSuccess} />;

    case 'STAFF_DASHBOARD':
      return (
        <DashboardScreen
          user={screenState.user}
          onLogout={handleLogout}
          onOpenModule={(mod) => handleOpenModule(mod, 'STAFF_DASHBOARD', screenState.user)}
        />
      );

    case 'STUDENT_DASHBOARD':
      return (
        <StudentDashboardScreen
          user={screenState.user}
          onLogout={handleLogout}
          onOpenModule={(mod) => handleOpenModule(mod, 'STUDENT_DASHBOARD', screenState.user)}
        />
      );

    case 'PARENT_DASHBOARD':
      return (
        <ParentDashboardScreen
          user={screenState.user}
          onLogout={handleLogout}
          onOpenModule={(mod) => handleOpenModule(mod, 'PARENT_DASHBOARD', screenState.user)}
        />
      );

    case 'MODULE_DETAIL':
      return (
        <ModuleDetailScreen
          module={screenState.module}
          user={screenState.user}
          onBack={() => handleBackToDashboard(screenState.previousScreen, screenState.user)}
        />
      );

    default:
      return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }
};

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: BRAND_COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  splashText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 18,
    textAlign: 'center',
  },
  splashSubtext: {
    color: BRAND_COLORS.accentGoldLight,
    fontSize: 12,
    marginTop: 6,
    textAlign: 'center',
  },
});
