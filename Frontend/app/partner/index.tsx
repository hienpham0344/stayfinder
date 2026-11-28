import React from 'react';
import { router } from 'expo-router';
import { PartnerLoadState, PartnerPanel, PartnerScreen, usePartnerResource } from '../../components/dashboard/PartnerWorkspace';
import { formatVnd, LiveButton } from '../../components/live/LiveUi';
import { stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

const number = new Intl.NumberFormat('vi-VN');

export default function PartnerOverviewScreen() {
  const { token } = useLiveState();
  const statistics = usePartnerResource(token, stayApi.partnerStatistics);
  const stats = statistics.data;

  return <PartnerScreen title="Tổng quan hoạt động">
    <PartnerLoadState {...statistics} retry={statistics.refresh} />
    {stats && <>
      <PartnerPanel heading="Doanh thu đã nhận" subtitle={formatVnd(stats.receivedRevenue)} />
      <PartnerPanel heading="Tổng đơn đặt phòng" subtitle={number.format(stats.totalBookings)} />
      <PartnerPanel heading="Chờ thanh toán" subtitle={number.format(stats.pendingBookings)} />
      <PartnerPanel heading="Đã hoàn thành" subtitle={number.format(stats.completedBookings)} />
      <PartnerPanel heading="Đã hủy" subtitle={number.format(stats.cancelledBookings)} />
    </>}
    <LiveButton title="Xem đơn đặt phòng" onPress={() => router.push('/partner/bookings')} />
    <LiveButton title="Quản lý chỗ nghỉ" onPress={() => router.push('/partner/properties')} secondary />
  </PartnerScreen>;
}
