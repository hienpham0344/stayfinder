import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiEnabled } from '../services/api';
import { useLiveState } from '../state/LiveState';
import { COLORS } from '../constants/tokens';
import { Support } from '../components/support/Support';

function LiveSupport() {
  const { token, user, isHydrating } = useLiveState();
  const params = useLocalSearchParams();
  const router = useRouter();
  if (isHydrating) return <ActivityIndicator />;
  if (!user || !token) return <Redirect href="/auth/demo?mode=login" />;
  const param = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };
  const route = { caseId: param('caseId'), bookingId: param('bookingId'), kind: param('kind'), targetId: param('targetId') };
  return <Support key={JSON.stringify([user.id, user.role, route])} route={route}
    admin={user.role === 'ADMIN'} token={token}
    close={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile')} />;
}

export default function SupportRoute() {
  const router = useRouter();
  return <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bgMain }}>
    <Stack.Screen options={{ headerShown: false }} />
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {apiEnabled ? <LiveSupport /> : <>
        <Text style={{ color: COLORS.textPrimary, padding: 24 }}>Hỗ trợ cần kết nối với máy chủ.</Text>
        <Text accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile')}
          style={{ color: COLORS.primary, padding: 24 }}>Đóng</Text>
      </>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
