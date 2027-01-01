import { StyleSheet } from 'react-native-css-interop';
(StyleSheet as unknown as { setFlag?: (name: string, value: string) => void }).setFlag?.('darkMode', 'class');

import '../global.css';
import { useEffect, useState } from 'react';
import { Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FontDisplay, useFonts } from 'expo-font';
import { ActivityIndicator, Text, View } from 'react-native';
import { COLORS } from '../constants/tokens';
import { AppStateProvider } from '../state/AppState';
import { LiveStateProvider } from '../state/LiveState';
import { apiEnabled } from '../services/api';
import { PerformanceProbe } from '../components/ui/PerformanceProbe';
import { MotionPreferenceProvider, useReducedMotion } from '../components/ui/useReducedMotion';
import { AppNoticeProvider } from '../components/ui/AppNotice';
import { FontAvailability } from '../components/ui/AppText';
import { ScreenError } from '../components/ui/AsyncFeedback';

function RootNavigator() {
  const reduced = useReducedMotion();
  const segments = useSegments();
  const firstSegment = segments[0] as string | undefined;
  const isDashboard = firstSegment === 'admin' || firstSegment === 'partner';
  const isAuth = firstSegment === 'auth';
  const isLightSurface = isDashboard || isAuth;

  return (
    <View dataSet={{ theme: isLightSurface ? 'light' : 'dark' }} style={{ flex: 1, backgroundColor: isAuth ? '#F8F6F2' : isDashboard ? (firstSegment === 'admin' ? '#F9FAFB' : '#F8FAFC') : COLORS.canvas }}>
      <StatusBar style={isLightSurface ? 'dark' : 'light'} />
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: !isDashboard ? 600 : undefined,
          alignSelf: 'center',
          backgroundColor: isAuth ? '#F8F6F2' : isDashboard ? 'transparent' : COLORS.bgMain,
        }}
      >
        <Stack
          unstable_screenErrorBoundary={ScreenError}
          screenOptions={{
            headerShown: false,
            animation: reduced ? 'none' : 'default',
            contentStyle: { backgroundColor: isAuth ? '#F8F6F2' : isDashboard ? 'transparent' : COLORS.bgMain },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="admin" options={{ headerShown: false }} />
          <Stack.Screen name="partner" options={{ headerShown: false }} />
          <Stack.Screen name="room/[id]" options={{ headerShown: false, presentation: 'card' }} />
          <Stack.Screen name="booking/checkout" options={{ headerShown: false, presentation: 'modal' }} />
        </Stack>
      </View>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'DMSerifDisplay-Regular': { uri: require('../assets/fonts/DMSerifDisplay-Regular.ttf'), display: FontDisplay.SWAP },
    'PlusJakartaSans-Regular': { uri: require('../assets/fonts/PlusJakartaSans-Regular.ttf'), display: FontDisplay.SWAP },
    'PlusJakartaSans-Medium': { uri: require('../assets/fonts/PlusJakartaSans-Medium.ttf'), display: FontDisplay.SWAP },
    'PlusJakartaSans-SemiBold': { uri: require('../assets/fonts/PlusJakartaSans-SemiBold.ttf'), display: FontDisplay.SWAP },
    'PlusJakartaSans-Bold': { uri: require('../assets/fonts/PlusJakartaSans-Bold.ttf'), display: FontDisplay.SWAP },
  });

  const [fontDeadline, setFontDeadline] = useState(false);
  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timer = setTimeout(() => setFontDeadline(true), 3000);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  const app = (
    <FontAvailability.Provider value={fontsLoaded}>
    <AppNoticeProvider>
      <PerformanceProbe />
      {fontsLoaded || fontError || fontDeadline ? <RootNavigator /> : (
        <View accessibilityState={{ busy: true }} style={{ flex: 1, gap: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bgMain }}>
          <ActivityIndicator color={COLORS.primary} />
          <Text accessibilityLiveRegion="polite" style={{ color: COLORS.textPrimary }}>Đang mở StayFinder…</Text>
        </View>
      )}
    </AppNoticeProvider>
    </FontAvailability.Provider>
  );

  return (
    <MotionPreferenceProvider>
      {apiEnabled ? <LiveStateProvider>{app}</LiveStateProvider> : <AppStateProvider>{app}</AppStateProvider>}
    </MotionPreferenceProvider>
  );
}
