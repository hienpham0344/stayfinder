import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from './components/ui/AppText';
import { COLORS } from './constants/tokens';

/**
 * Legacy entry component preserved for Expo tooling compatibility.
 * Active application routing uses `expo-router/entry` (`app/_layout.tsx`).
 */
export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>StayFinder</Text>
      <Text style={styles.subtitle}>Khởi chạy ứng dụng qua Expo Router (app/_layout.tsx).</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bgMain,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  title: {
    fontSize: 22,
    color: COLORS.primary,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
});
