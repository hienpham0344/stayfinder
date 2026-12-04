import { AppText as Text } from '../ui/AppText';
import React from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { Bell, Search, SlidersHorizontal } from '../../constants/icons';
import { useRouter } from 'expo-router';
import { useScreenLayout } from '../ui/useScreenLayout';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';

interface HomeHeaderProps {
  locationName?: string;
  onSearchPress?: () => void;
  onLocationPress?: () => void;
  onFilterPress?: () => void;
  onNotificationPress?: () => void;
  notificationsOpen?: boolean;
}

export function HomeHeader({ locationName, onSearchPress, onLocationPress, onFilterPress, onNotificationPress, notificationsOpen }: HomeHeaderProps) {
  const router = useRouter();
  const { gutter, fontScale } = useScreenLayout();
  const stackedBrand = fontScale > 1.6;
  const openSearch = onSearchPress ?? (() => router.push('/search'));
  return <View style={[s.header, { paddingHorizontal: gutter }]}>
    <View style={[s.top, stackedBrand && s.topStacked]}>
      <Pressable onPress={onLocationPress ?? openSearch} style={[s.brandRow, stackedBrand && s.brandStacked]} accessibilityRole="button" accessibilityLabel="StayFinder, chọn điểm đến">
        <View style={s.brandCopy}><Text style={s.brand}>StayFinder</Text>{locationName && <Text style={s.tagline}>{locationName}</Text>}</View>
      </Pressable>
      {onNotificationPress && <Pressable onPress={onNotificationPress} style={[s.bell, stackedBrand && { alignSelf: 'flex-end' }]} accessibilityRole="button" accessibilityLabel="Thông báo" accessibilityState={{ expanded: notificationsOpen }}><Bell size={21} strokeWidth={1.5} color={COLORS.primary} /></Pressable>}
    </View>
    <View style={s.search}>
      <Pressable onPress={openSearch} style={s.searchMain} accessibilityRole="button" accessibilityLabel="Tìm chỗ ở"><Search size={20} color={COLORS.primary} strokeWidth={1.5} /><Text style={s.placeholder}>Bạn muốn đi đâu?</Text></Pressable>
      <Pressable onPress={onFilterPress ?? openSearch} style={s.filter} accessibilityRole="button" accessibilityLabel="Bộ lọc"><SlidersHorizontal size={19} color={COLORS.primary} strokeWidth={1.5} /></Pressable>
    </View>
  </View>;
}

const s = StyleSheet.create({
  topStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 0 },
  brandStacked: { flex: 0, width: '100%' },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24, backgroundColor: COLORS.bgMain },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12 },
  brandRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandCopy: { flex: 1, minWidth: 0 },
  brand: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 23, lineHeight: 32 },
  tagline: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  bell: { flexShrink: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.bgSurface, borderWidth: 1, borderColor: COLORS.borderControl, borderRadius: 12, minHeight: 56 },
  searchMain: { flex: 1, minWidth: 0, paddingLeft: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  placeholder: { flex: 1, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24, color: COLORS.textSecondary },
  filter: { flexShrink: 0, width: 48, height: 48, borderLeftWidth: 1, borderColor: COLORS.borderLight, alignItems: 'center', justifyContent: 'center' },
});
