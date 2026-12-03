import React from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { Redirect, Slot } from 'expo-router';
import { apiEnabled } from '../../services/api';
import { DemoLiveStateProvider, useLiveState } from '../../state/LiveState';
import { DashboardSidebar, NavItem } from '../../components/dashboard/DashboardSidebar';
import { DashboardHeader } from '../../components/dashboard/DashboardHeader';
import { BedDouble, Building2, CalendarDays, LayoutDashboard, MessageSquare, Tag } from '../../constants/icons';

const PARTNER_NAV_ITEMS: NavItem[] = [
  { label: 'Tổng quan (Overview)', href: '/partner', icon: LayoutDashboard },
  { label: 'Chỗ nghỉ của tôi', href: '/partner/properties', icon: Building2 },
  { label: 'Phòng & Bảng giá', href: '/partner/rooms', icon: BedDouble },
  { label: 'Đơn đặt phòng', href: '/partner/bookings', icon: CalendarDays },
  { label: 'Đánh giá từ khách', href: '/partner/reviews', icon: MessageSquare },
  { label: 'Khuyến mãi & Voucher', href: '/partner/promotions', icon: Tag },
];

function LivePartnerLayout() {
  const { user } = useLiveState();
  const compact = useWindowDimensions().width < 768;
  if (!user) return <Redirect href="/auth/demo?mode=login" />;
  if (user.role !== 'PARTNER') return <Redirect href="/(tabs)/profile" />;
  return (
    <View style={[styles.container, compact && styles.compact]}>
      <DashboardSidebar role="partner" compact={compact} brandTitle="StayFinder" items={PARTNER_NAV_ITEMS} />
      <View style={styles.main}>
        <DashboardHeader role="partner" userName={user.fullName} />
        <View style={styles.content}>
          <Slot />
        </View>
      </View>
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
