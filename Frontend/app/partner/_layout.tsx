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
import { BedDouble, Building2, CalendarDays, LayoutDashboard, MessageSquare, Tag } from '../../constants/icons';

const PARTNER_NAV_ITEMS: NavItem[] = [
  { label: 'Tổng quan', href: '/partner', icon: LayoutDashboard },
  { label: 'Chỗ nghỉ của tôi', href: '/partner/properties', icon: Building2 },
  { label: 'Phòng và bảng giá', href: '/partner/rooms', icon: BedDouble },
  { label: 'Đơn đặt phòng', href: '/partner/bookings', icon: CalendarDays },
  { label: 'Đánh giá từ khách', href: '/partner/reviews', icon: MessageSquare },
  { label: 'Mã khuyến mãi', href: '/partner/promotions', icon: Tag },
];

function LivePartnerLayout() {
  const { user, isHydrating, isOfflineDemo } = useLiveState();
  const { width, fontScale, insets } = useScreenLayout();
  const compact = width < 1024 || fontScale >= 1.3;
  if (isHydrating) return <View style={{ flex: 1, padding: 24 }}><LoadingSkeleton light label="Đang khôi phục phiên đối tác…" /></View>;
  if (!user) return <Redirect href="/auth/demo?mode=login" />;
  if (user.role !== 'PARTNER') {
    if (isOfflineDemo) return <OfflineDemoRoleGate requiredRole="PARTNER" />;
    return <Redirect href="/(tabs)/profile" />;
  }
  return (
    <View style={[styles.container, compact && styles.compact, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }]}>
      <DashboardSidebar role="partner" compact={compact} brandTitle="StayFinder" items={PARTNER_NAV_ITEMS} />
      <KeyboardAvoidingView style={styles.main} enabled={Platform.OS !== 'web'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <OfflineDemoRoleBanner />
        <DashboardHeader role="partner" userName={user.fullName} />
        <View style={styles.content}>
          <Slot key={user.id} />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export default function PartnerLayout() {
  if (apiEnabled) return <LivePartnerLayout />;
  return (
    <DemoLiveStateProvider role="PARTNER">
      <LivePartnerLayout />
    </DemoLiveStateProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    height: '100%',
    backgroundColor: '#F8FAFC',
  },
  compact: { flexDirection: 'column' },
  main: {
    flex: 1,
    flexDirection: 'column',
    overflow: 'hidden',
  },
  content: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
});
