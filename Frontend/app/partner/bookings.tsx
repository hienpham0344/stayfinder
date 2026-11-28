import React, { useCallback, useState } from 'react';
import {
  PartnerChoices, PartnerLoadState, PartnerPageControls, PartnerPanel, PartnerScreen,
  usePartnerPage, usePartnerResource,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd, LiveButton, LiveField, LiveMessage } from '../../components/live/LiveUi';
import { stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';

const STATUSES = [
  ['ALL', 'Tất cả'],
  ['PENDING', 'Chờ thanh toán'],
  ['CONFIRMED', 'Đã xác nhận'],
  ['COMPLETED', 'Đã hoàn thành'],
  ['CANCELLED', 'Đã hủy'],
] as const;
type BookingFilter = typeof STATUSES[number][0];
const statusLabels = new Map<string, string>(STATUSES);
const timeFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const calendarFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'UTC' });

function formatDate(value: string | null, format: Intl.DateTimeFormat) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? 'Chưa có ngày' : format.format(time);
}

export default function PartnerBookingsScreen() {
  const { token } = useLiveState();
  const [status, setStatus] = useState<BookingFilter>('ALL');
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState('');
  const load = useCallback((currentToken: string, currentPage: number) =>
    stayApi.partnerBookings(currentToken, currentPage, status === 'ALL' ? undefined : status), [status]);
  const loadDetail = useCallback((currentToken: string) => stayApi.partnerBooking(selection, currentToken), [selection]);
  const bookings = usePartnerPage(token, page, load);
  const detail = usePartnerResource(selection ? token : null, loadDetail);
  const searchTerm = search.trim().toLowerCase();
  const visibleBookings = bookings.data?.content.filter((item) => item.id.toLowerCase().includes(searchTerm));

  return <PartnerScreen title="Đơn đặt phòng" description="Xem trạng thái và chi tiết phòng thuộc chỗ nghỉ của bạn.">
    <PartnerChoices label="Trạng thái" options={STATUSES} selected={status}
      onSelect={(next) => { setStatus(next); setPage(0); setSelection(''); }} />
    <LiveField label="Tìm mã đơn trong trang này" value={search}
      onChangeText={(value) => { setSearch(value); setSelection(''); }} />
    <PartnerLoadState {...bookings} retry={bookings.refresh} />
    {visibleBookings?.length === 0 && <LiveMessage text={searchTerm ? 'Không tìm thấy mã đơn trên trang này.' : 'Chưa có đơn ở trạng thái này.'} />}
    {visibleBookings?.map((booking) =>
      <PartnerPanel key={booking.id} heading={'Đơn ' + booking.id}
        subtitle={(statusLabels.get(booking.status) ?? booking.status) + ' · ' +
          formatVnd(booking.totalPrice) + ' · ' + formatDate(booking.createdAt, timeFormat)}>
        {selection === booking.id ? <>
          <PartnerLoadState {...detail} retry={detail.refresh} />
          {detail.data?.booking.expiresAt && detail.data.booking.status === 'PENDING' &&
            <LiveMessage text={'Hạn thanh toán ' + formatDate(detail.data.booking.expiresAt, timeFormat)} />}
          {detail.data?.booking.cancellationReason &&
            <LiveMessage text={'Lý do hủy ' + detail.data.booking.cancellationReason} />}
          {detail.data?.details.map((line) =>
            <PartnerPanel key={line.id} heading={line.roomName ?? 'Chi tiết phòng'}
              subtitle={[line.accommodationName, formatDate(line.checkIn, calendarFormat) + ' → ' + formatDate(line.checkOut, calendarFormat),
                line.guests + ' khách', formatVnd(line.subtotal)].filter(Boolean).join(' · ')} />)}
          <LiveButton title="Đóng chi tiết" secondary onPress={() => setSelection('')} />
        </> : <LiveButton title="Xem chi tiết" secondary onPress={() => setSelection(booking.id)} />}
      </PartnerPanel>)}
    <PartnerPageControls page={page} totalPages={bookings.data?.totalPages ?? 0}
      onPage={(next) => { setPage(next); setSelection(''); }} />
  </PartnerScreen>;
}
