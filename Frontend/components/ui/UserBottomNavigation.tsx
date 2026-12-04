import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { CalendarCheck, Heart, Home, Search, User } from '../../constants/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/tokens';
import { AppText as Text } from './AppText';

const ITEMS = [
  { label: 'Home', title: 'Trang chủ', route: '/', icon: Home },
  { label: 'Search', title: 'Tìm kiếm', route: '/(tabs)/search', icon: Search },
  { label: 'Bookings', title: 'Đơn đặt', route: '/(tabs)/bookings', icon: CalendarCheck },
  { label: 'Wishlist', title: 'Đã lưu', route: '/(tabs)/wishlist', icon: Heart },
  { label: 'Profile', title: 'Cá nhân', route: '/(tabs)/profile', icon: User },
] as const;

export function UserBottomNavigation({ active = 'Profile', onSelect }: {
  active?: typeof ITEMS[number]['label']; variant?: 'fullFrame' | 'component'; onSelect?: (index: number) => void;
}) {
  const insets = useSafeAreaInsets();
  return <View accessibilityRole="tablist" style={[styles.container, { paddingBottom: 8 + insets.bottom }]}>
    {ITEMS.map(({ label, title, route, icon: Icon }, index) => {
      const selected = active === label;
      return <Pressable key={label} style={[styles.item, selected && styles.active]} onPress={() => onSelect ? onSelect(index) : router.dismissTo(route as never)}
        accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected }} aria-selected={selected}>
        <Icon size={24} color={selected ? COLORS.primary : COLORS.textSecondary} />
        <Text variant="caption" style={[styles.label, selected && styles.selectedLabel]}>{title}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', minHeight: 72, paddingTop: 8, paddingHorizontal: 4, backgroundColor: COLORS.bgMain, borderTopWidth: 1, borderColor: COLORS.borderLight },
  item: { flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 2, paddingVertical: 4, alignItems: 'center', justifyContent: 'flex-start', gap: 4, borderRadius: 8 },
  active: { backgroundColor: COLORS.primarySoft },
  label: { color: COLORS.textSecondary, textAlign: 'center' },
  selectedLabel: { color: COLORS.primary },
});
