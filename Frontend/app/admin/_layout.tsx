import React from 'react';
import { KeyboardAvoidingView, Platform, View, StyleSheet } from 'react-native';
import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { Redirect, Slot } from 'expo-router';
import { apiEnabled } from '../../services/api';
import { DemoLiveStateProvider, useLiveState } from '../../state/LiveState';
import { DashboardSidebar, NavItem } from '../../components/dashboard/DashboardSidebar';
import { DashboardHeader } from '../../components/dashboard/DashboardHeader';
import { OfflineDemoRoleBanner, OfflineDemoRoleGate } from '../../components/dashboard/OfflineDemoRoleBanner';
import { LoadingSkeleton } from '../../components/ui/AsyncFeedback';
import { CreditCard, LayoutDashboard, ShieldAlert, Users } from '../../constants/icons';

const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Tổng quan', href: '/admin', icon: LayoutDashboard },
  { label: 'Người dùng và đối tác', href: '/admin/users', icon: Users },
  { label: 'Đơn đặt & Thanh toán', href: '/admin/bookings', icon: CreditCard },
  { label: 'Hàng đợi kiểm duyệt', href: '/admin/moderation', icon: ShieldAlert },
];

function LiveAdminLayout() {
  const { user, isHydrating, isOfflineDemo } = useLiveState();
  const { width, fontScale, insets } = useScreenLayout();
  const compact = width < 1024 || fontScale >= 1.3;
  if (isHydrating) return <View style={{ flex: 1, padding: 24 }}><LoadingSkeleton light label="Đang khôi phục phiên quản trị…" /></View>;
  if (!user) return <Redirect href="/auth/demo?mode=login" />;
  if (user.role !== 'ADMIN') {
    if (isOfflineDemo) return <OfflineDemoRoleGate requiredRole="ADMIN" />;
    return <Redirect href="/(tabs)/profile" />;
  }
  return (
    <View style={[styles.container, compact && styles.compact, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }]}>
      <DashboardSidebar role="admin" compact={compact} brandTitle="StayFinder" items={ADMIN_NAV_ITEMS} />
      <KeyboardAvoidingView style={styles.main} enabled={Platform.OS !== 'web'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <OfflineDemoRoleBanner />
        <DashboardHeader role="admin" userName={user.fullName} />
        <View style={styles.content}>
          <Slot key={user.id} />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export default function AdminLayout() {
  if (apiEnabled) return <LiveAdminLayout />;
  return (
    <DemoLiveStateProvider role="ADMIN">
      <LiveAdminLayout />
    </DemoLiveStateProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    height: '100%',
    backgroundColor: '#F9FAFB',
  },
  compact: { flexDirection: 'column' },
  main: {
    flex: 1,
    flexDirection: 'column',
    overflow: 'hidden',
  },
  content: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
});
