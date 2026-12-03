import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import {
  PARTNER_THEME,
  PartnerActionButton,
  PartnerBadge,
  PartnerBadgeTone,
  PartnerChoices,
  PartnerEmptyState,
  PartnerLoadState,
  PartnerNotice,
  PartnerPageControls,
  PartnerPanel,
  PartnerScreen,
  usePartnerPage,
  usePartnerResource,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd } from '../../components/live/LiveUi';
import { BedDouble, Building2, CalendarDays, ChevronDown, ChevronRight, Search, Users } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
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

const STATUS_META: Record<string, { label: string; tone: PartnerBadgeTone }> = {
  PENDING: { label: 'Chờ thanh toán', tone: 'warning' },
  CONFIRMED: { label: 'Đã xác nhận', tone: 'info' },
  COMPLETED: { label: 'Đã hoàn thành', tone: 'success' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};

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

  return (
    <PartnerScreen
      title="Đơn đặt phòng"
      description="Theo dõi trạng thái thanh toán, kiểm tra chi tiết lưu trú và lịch sử đặt phòng của khách."
      action={<PartnerActionButton title="Làm mới" variant="secondary" onPress={bookings.refresh} />}
    >
      <PartnerPanel>
        <View style={styles.filterStack}>
          <PartnerChoices
            options={STATUSES}
            selected={status}
            onSelect={(next) => { setStatus(next); setPage(0); setSelection(''); }}
          />
          <View style={styles.searchWrap}>
            <Search size={16} color={PARTNER_THEME.muted} />
            <TextInput
              accessibilityLabel="Tìm mã đơn đặt phòng"
              placeholder="Tìm nhanh theo mã đơn (ví dụ: bk-1001)…"
              placeholderTextColor={PARTNER_THEME.muted}
              value={search}
              onChangeText={(value) => { setSearch(value); setSelection(''); }}
              style={styles.searchInput}
            />
          </View>
        </View>
      </PartnerPanel>

      <PartnerLoadState {...bookings} retry={bookings.refresh} />

      {!bookings.loading && visibleBookings && visibleBookings.length === 0 ? (
        <PartnerEmptyState
          icon={CalendarDays}
          title={searchTerm ? 'Không tìm thấy mã đơn phù hợp' : 'Chưa có đơn đặt phòng nào'}
          description={searchTerm ? 'Hãy thử xóa từ khóa tìm kiếm hoặc chọn bộ lọc trạng thái khác.' : 'Các đơn đặt phòng mới từ khách hàng sẽ hiển thị ngay tại đây.'}
        />
      ) : (
        <View style={styles.list}>
          {visibleBookings?.map((booking) => {
            const badge = STATUS_META[booking.status] ?? { label: booking.status, tone: 'neutral' as PartnerBadgeTone };
            const expanded = selection === booking.id;
            return (
              <PartnerPanel key={booking.id} style={styles.bookingCard}>
                <View style={styles.topRow}>
                  <View style={styles.leftInfo}>
                    <View style={styles.codeRow}>
                      <Text style={styles.codeText}>Mã đơn #{booking.id}</Text>
                      <PartnerBadge label={badge.label} tone={badge.tone} />
                    </View>
                    <Text style={styles.createdText}>Đặt lúc {formatDate(booking.createdAt, timeFormat)}</Text>
                  </View>

                  <View style={styles.rightInfo}>
                    <View style={styles.amountBox}>
                      <Text style={styles.totalAmount}>{formatVnd(booking.totalPrice)}</Text>
                      {booking.discountAmount > 0 ? (
                        <Text style={styles.discountNote}>Đã giảm {formatVnd(booking.discountAmount)}</Text>
                      ) : (
                        <Text style={styles.subtotalNote}>Tạm tính {formatVnd(booking.subtotal)}</Text>
                      )}
                    </View>
                    <PartnerActionButton
                      title={expanded ? 'Thu gọn' : 'Xem chi tiết'}
                      variant={expanded ? 'soft' : 'secondary'}
                      icon={expanded ? <ChevronDown size={15} color={PARTNER_THEME.primary} /> : <ChevronRight size={15} color={PARTNER_THEME.ink} />}
                      onPress={() => setSelection(expanded ? '' : booking.id)}
                    />
                  </View>
                </View>

                {expanded && (
                  <View style={styles.detailBox}>
                    <PartnerLoadState {...detail} retry={detail.refresh} />
                    {detail.data?.booking.expiresAt && detail.data.booking.status === 'PENDING' ? (
                      <PartnerNotice text={`Hạn thanh toán: ${formatDate(detail.data.booking.expiresAt, timeFormat)}`} tone="warning" />
                    ) : null}
                    {detail.data?.booking.cancellationReason ? (
                      <PartnerNotice text={`Lý do hủy đơn: ${detail.data.booking.cancellationReason}`} tone="danger" />
                    ) : null}
                    {detail.data?.details.map((line) => (
                      <View key={line.id} style={styles.lineCard}>
                        <View style={styles.lineLeft}>
                          <View style={styles.lineTitleRow}>
                            <BedDouble size={15} color={PARTNER_THEME.primary} />
                            <Text style={styles.lineTitle}>{line.roomName ?? 'Chi tiết phòng'}</Text>
                          </View>
                          {line.accommodationName ? (
                            <View style={styles.metaRow}>
                              <Building2 size={13} color={PARTNER_THEME.muted} />
                              <Text style={styles.metaText}>{line.accommodationName}</Text>
                            </View>
                          ) : null}
                          <View style={styles.chipRow}>
                            <View style={styles.chip}>
                              <CalendarDays size={12} color={PARTNER_THEME.subtle} />
                              <Text style={styles.chipText}>
                                {formatDate(line.checkIn, calendarFormat)} → {formatDate(line.checkOut, calendarFormat)}
                              </Text>
                            </View>
                            <View style={styles.chip}>
                              <Users size={12} color={PARTNER_THEME.subtle} />
                              <Text style={styles.chipText}>{line.guests} khách · {line.quantity} phòng</Text>
                            </View>
                          </View>
                        </View>
                        <Text style={styles.linePrice}>{formatVnd(line.subtotal)}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </PartnerPanel>
            );
          })}
        </View>
      )}

      <PartnerPageControls
        page={page}
        totalPages={bookings.data?.totalPages ?? 0}
        onPage={(next) => { setPage(next); setSelection(''); }}
      />
    </PartnerScreen>
  );
}

const family = TYPOGRAPHY.families;
const styles = StyleSheet.create({
  filterStack: { gap: 12 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PARTNER_THEME.borderStrong,
    backgroundColor: PARTNER_THEME.surfaceMuted,
  },
  searchInput: {
    flex: 1,
    color: PARTNER_THEME.ink,
    fontFamily: family.regular,
    fontSize: 14,
    paddingVertical: 8,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as unknown as ViewStyle : {}),
  },
  list: { gap: 12 },
  bookingCard: { gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 },
  leftInfo: { flex: 1, minWidth: 220, gap: 4 },
  codeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  codeText: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 16 },
  createdText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 13 },
  rightInfo: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 16 },
  amountBox: { alignItems: 'flex-end', gap: 2 },
  totalAmount: { color: PARTNER_THEME.primary, fontFamily: family.bold, fontSize: 18, fontVariant: ['tabular-nums'] },
  discountNote: { color: '#047857', fontFamily: family.medium, fontSize: 12 },
  subtotalNote: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
  detailBox: {
    gap: 10,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: PARTNER_THEME.border,
  },
  lineCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: PARTNER_THEME.surfaceMuted,
    borderWidth: 1,
    borderColor: PARTNER_THEME.border,
  },
  lineLeft: { flex: 1, minWidth: 240, gap: 6 },
  lineTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lineTitle: { color: PARTNER_THEME.ink, fontFamily: family.semibold, fontSize: 14 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PARTNER_THEME.border,
  },
  chipText: { color: PARTNER_THEME.subtle, fontFamily: family.medium, fontSize: 12 },
  linePrice: { color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 15, fontVariant: ['tabular-nums'] },
});
