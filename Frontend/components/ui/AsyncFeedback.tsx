import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from './AppText';
import type { ErrorBoundaryProps } from 'expo-router';
import { CircleHelp } from '../../constants/icons';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { useReducedMotion } from './useReducedMotion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function ScreenError({ retry }: ErrorBoundaryProps) {
  const insets = useSafeAreaInsets();
  return <ScrollView style={{ flex: 1, backgroundColor: COLORS.bgMain }} contentContainerStyle={[styles.errorScreen, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
    <CircleHelp size={36} color={COLORS.primary} />
    <Text accessibilityRole="header" style={styles.title}>Không thể hiển thị màn hình này</Text>
    <Text style={styles.description}>Vui lòng thử mở lại màn hình.</Text>
    <Pressable accessibilityRole="button" onPress={() => void retry()} style={styles.retry}>
      <Text style={styles.retryText}>Thử lại</Text>
    </Pressable>
  </ScrollView>;
}

export function RefreshStatus({ label, light = false }: { label: string; light?: boolean }) {
  const reduced = useReducedMotion();
  return <View accessible accessibilityLabel={label} accessibilityLiveRegion="polite"
    accessibilityState={{ busy: true }} aria-busy style={styles.status}>
    {!reduced && <ActivityIndicator size="small" color={light ? '#475569' : COLORS.textSecondary} />}
    <Text style={[styles.label, light && styles.lightLabel]}>{label}</Text>
  </View>;
}

export function LoadingSkeleton({ label, variant = 'list', light = false }: { label: string; variant?: 'list' | 'detail' | 'compact'; light?: boolean }) {
  const rows = variant === 'list' ? 3 : 1;
  return <View style={styles.skeleton}>
    <RefreshStatus label={label} light={light} />
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={styles.skeleton}>
      {Array.from({ length: rows }, (_, index) => <View key={index} style={[styles.card, light && styles.lightCard, variant === 'detail' && styles.detail]}>
        {variant !== 'compact' && <View style={[variant === 'detail' ? styles.hero : styles.thumbnail, light && styles.lightPlaceholder]} />}
        <View style={styles.copy}><View style={[styles.line, light && styles.lightPlaceholder]} /><View style={[styles.line, styles.shortLine, light && styles.lightPlaceholder]} /></View>
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  errorScreen: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: SPACING.lg, padding: SPACING.xxl, backgroundColor: COLORS.bgMain },
  description: { color: COLORS.textSecondary, textAlign: 'center' },
  title: { fontFamily: TYPOGRAPHY.families.bold, fontSize: 22, color: COLORS.textPrimary, textAlign: 'center' },
  retry: { justifyContent: 'center', minHeight: 48, paddingHorizontal: SPACING.xxl, borderRadius: RADII.full, backgroundColor: COLORS.primary },
  retryText: { fontFamily: TYPOGRAPHY.families.semibold, color: COLORS.onPrimary },
  status: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center', paddingVertical: SPACING.sm },
  label: { fontFamily: TYPOGRAPHY.families.medium, fontSize: 13, lineHeight: 20,  color: COLORS.textSecondary, flexShrink: 1 },
  lightLabel: { color: '#475569' },
  lightCard: { backgroundColor: '#F1F5F9' },
  lightPlaceholder: { backgroundColor: '#CBD5E1' },
  skeleton: { gap: SPACING.md },
  card: { flexDirection: 'row', gap: SPACING.lg, padding: SPACING.md, backgroundColor: COLORS.bgSurface, borderRadius: RADII.lg },
  detail: { flexDirection: 'column' },
  thumbnail: { width: 80, height: 72, borderRadius: RADII.md, backgroundColor: COLORS.borderLight },
  hero: { height: 150, borderRadius: RADII.md, backgroundColor: COLORS.borderLight },
  copy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: SPACING.md, paddingVertical: SPACING.sm },
  line: { height: 10, width: '72%', borderRadius: RADII.full, backgroundColor: COLORS.borderLight },
  shortLine: { width: '44%' },
});
