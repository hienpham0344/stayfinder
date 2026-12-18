import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AppText as Text } from '../ui/AppText';
import { TYPOGRAPHY } from '../../constants/tokens';
import { useLiveState, type DemoRoleChoice } from '../../state/LiveState';

const ROLES: { id: DemoRoleChoice; label: string }[] = [
  { id: 'CUSTOMER', label: 'Khách hàng' },
  { id: 'PARTNER', label: 'Đối tác' },
  { id: 'ADMIN', label: 'Quản trị viên' },
];

export function OfflineDemoRoleBanner() {
  const { isOfflineDemo, demoRole = 'CUSTOMER', setDemoRole } = useLiveState();
  if (!isOfflineDemo || !setDemoRole) return null;
  return (
    <View style={s.banner}>
      <View style={s.copy}>
        <Text style={s.badge}>CHẾ ĐỘ DEMO NGOẠI TUYẾN</Text>
        <Text style={s.text}>Dữ liệu mô phỏng cục bộ (chưa kết nối Backend). Vai trò hiện tại:</Text>
      </View>
      <View style={s.pills}>
        {ROLES.map((item) => {
          const active = demoRole === item.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                setDemoRole(item.id);
                if (item.id === 'CUSTOMER') router.replace('/(tabs)/profile');
                else if (item.id === 'PARTNER') router.replace('/partner');
                else router.replace('/admin');
              }}
              style={[s.pill, active && s.pillActive]}
            >
              <Text style={[s.pillText, active && s.pillTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function OfflineDemoRoleGate({ requiredRole }: { requiredRole: 'PARTNER' | 'ADMIN' }) {
  const { demoRole = 'CUSTOMER', setDemoRole } = useLiveState();
  const label = requiredRole === 'ADMIN' ? 'Quản trị viên (ADMIN)' : 'Đối tác (PARTNER)';
  return (
    <View style={s.gateWrap}>
      <View style={s.gateCard}>
        <Text style={s.gateBadge}>CHẾ ĐỘ DEMO NGOẠI TUYẾN · YÊU CẦU CHUYỂN VAI TRÒ</Text>
        <Text style={s.gateTitle}>Xem trước cổng {label}</Text>
        <Text style={s.gateBody}>
          Ứng dụng đang chạy ở chế độ Demo ngoại tuyến (không có máy chủ Backend) với vai trò hiện tại là{' '}
          <Text style={s.bold}>{demoRole}</Text>. Để tránh giả mạo quyền ngầm, vui lòng xác nhận chuyển sang vai trò mô phỏng{' '}
          <Text style={s.bold}>{label}</Text>.
        </Text>
        <View style={s.gateActions}>
          <Pressable
            accessibilityRole="button"
            style={s.primaryBtn}
            onPress={() => setDemoRole?.(requiredRole)}
          >
            <Text style={s.primaryBtnText}>Chuyển sang vai trò Demo {label}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={s.secondaryBtn}
            onPress={() => router.replace('/(tabs)/profile')}
          >
            <Text style={s.secondaryBtnText}>Quay về trang Khách hàng</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  banner: { backgroundColor: '#FEF3C7', borderBottomWidth: 1, borderBottomColor: '#F59E0B', paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  copy: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, flexShrink: 1 },
  badge: { backgroundColor: '#B45309', color: '#FFFFFF', fontFamily: TYPOGRAPHY.families.bold, fontSize: 11, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  text: { color: '#78350F', fontFamily: TYPOGRAPHY.families.medium, fontSize: 13 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { minHeight: 44, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: '#D97706', backgroundColor: '#FFFBEB', alignItems: 'center', justifyContent: 'center' },
  pillActive: { backgroundColor: '#B45309', borderColor: '#B45309' },
  pillText: { color: '#92400E', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12 },
  pillTextActive: { color: '#FFFFFF' },
  gateWrap: { flex: 1, backgroundColor: '#F9FAFB', alignItems: 'center', justifyContent: 'center', padding: 24 },
  gateCard: { maxWidth: 520, width: '100%', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#F59E0B', padding: 24, gap: 12 },
  gateBadge: { alignSelf: 'flex-start', backgroundColor: '#FEF3C7', color: '#B45309', fontFamily: TYPOGRAPHY.families.bold, fontSize: 11, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  gateTitle: { color: '#111827', fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 28 },
  gateBody: { color: '#4B5563', fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 21 },
  bold: { fontFamily: TYPOGRAPHY.families.bold, color: '#111827' },
  gateActions: { gap: 10, marginTop: 6 },
  primaryBtn: { minHeight: 48, borderRadius: 12, backgroundColor: '#B45309', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primaryBtnText: { color: '#FFFFFF', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  secondaryBtn: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: '#D1D5DB', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  secondaryBtnText: { color: '#374151', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
});
