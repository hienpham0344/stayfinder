import { Link } from 'expo-router';
import { PartnerStayActions } from '../../components/booking/PartnerStayActions';
import { AppText as Text } from '../../components/ui/AppText';
import { AppTextInput as TextInput } from '../../components/ui/AppTextInput';
import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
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
  partnerError,
  usePartnerPage,
  usePartnerResource,
} from '../../components/dashboard/PartnerWorkspace';
import { formatVnd, LiveField } from '../../components/live/LiveUi';
import { BedDouble, Building2, CalendarDays, ChevronDown, ChevronRight, Search, Users } from '../../constants/icons';
import { TYPOGRAPHY } from '../../constants/tokens';
import { apiEnabled, stayApi } from '../../services/api';
import { useAppNotice } from '../../components/ui/AppNotice';
import { useLiveState } from '../../state/LiveState';
import { vietnamInstant } from '../../components/partner/partnerForms';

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

const timeFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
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
  const [paymentPage, setPaymentPage] = useState(0);
  const [deferUntil, setDeferUntil] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const notify = useAppNotice();

  const load = useCallback((currentToken: string, currentPage: number) =>
    stayApi.partnerBookings(currentToken, currentPage, status === 'ALL' ? undefined : status), [status]);
  const loadDetail = useCallback((currentToken: string) => stayApi.partnerBooking(selection, currentToken), [selection]);
  const bookings = usePartnerPage(token, page, load, setPage);
  const detail = usePartnerResource(selection ? token : null, loadDetail);
  const loadPayments = useCallback((currentToken: string, currentPage: number) =>
    stayApi.partnerPayments(currentToken, currentPage, selection), [selection]);
  const payments = usePartnerPage(apiEnabled && selection ? token : null, paymentPage, loadPayments, setPaymentPage);
  const searchTerm = search.trim().toLowerCase();
  const visibleBookings = bookings.data?.content.filter((item) => item.id.toLowerCase().includes(searchTerm));

  const select = (id: string) => {
    if (busy) return;
    setSelection(id); setPaymentPage(0); setDeferUntil(''); setReason(''); setActionError('');
  };

  const defer = async () => {
    if (!token || !selection || busy || detail.refreshing || detail.error) return;
    const instant = vietnamInstant(deferUntil);
    if (!instant || Date.parse(instant) <= Date.now() || Date.parse(instant) > Date.now() + 86400000
        || !reason.trim() || reason.trim().length > 500) {
      setActionError('Nhập thời điểm trong 24 giờ tới (YYYY-MM-DD HH:mm, giờ Việt Nam) và lý do tối đa 500 ký tự.');
      return;
    }
    setBusy(true); setActionError('');
    try {
      const result = await stayApi.partnerDeferCompletion(selection, { deferUntil: instant, reason: reason.trim() }, token);
      notify(`Đã hoãn tự động hoàn tất đến ${formatDate(result.deferredUntil, timeFormat)} (giờ Việt Nam).`);
      setDeferUntil(''); setReason(''); detail.refresh(); bookings.refresh();
    } catch (failure) { setActionError(partnerError(failure, 'Không thể hoãn hoàn tất đơn.')); }
    finally { setBusy(false); }
  };

  return (
    <PartnerScreen
      title="Đơn đặt phòng"
      description="Theo dõi trạng thái thanh toán, kiểm tra chi tiết lưu trú và lịch sử đặt phòng của khách."
      action={<PartnerActionButton title="Làm mới" variant="secondary" disabled={busy} onPress={() => { bookings.refresh(); detail.refresh(); payments.refresh(); }} />}
    >
      <PartnerPanel>
        <View style={styles.filterStack}>
          <PartnerChoices
            options={STATUSES}
            selected={status}
            onSelect={(next) => { if (!busy) { setStatus(next); setPage(0); select(''); } }}
          />
          <View style={styles.searchWrap}>
            <Search size={16} color={PARTNER_THEME.muted} />
            <TextInput
              accessibilityLabel="Lọc mã đơn đặt phòng trong trang hiện tại"
              placeholder="Lọc mã đơn trong trang đang tải (ví dụ: bk-1001)…"
              placeholderTextColor={PARTNER_THEME.muted}
              value={search}
              editable={!busy}
              onChangeText={(value) => { setSearch(value); select(''); }}
              style={styles.searchInput}
            />
          </View>
        </View>
      </PartnerPanel>

      <PartnerLoadState {...bookings} retry={bookings.refresh} />

      {!bookings.loading && !bookings.error && visibleBookings && visibleBookings.length === 0 ? (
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
                      disabled={busy}
                      onPress={() => select(expanded ? '' : booking.id)}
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
                    {apiEnabled && <View style={styles.filterStack}>
                      {(detail.data?.booking.promotionDiscountAmount ?? 0) > 0 && <Text style={styles.metaText}>
                        Mã khuyến mãi {detail.data?.booking.promotionCode}: −{formatVnd(detail.data!.booking.promotionDiscountAmount!)}
                      </Text>}
                      {(detail.data?.booking.rewardDiscountAmount ?? 0) > 0 && <Text style={styles.metaText}>
                        Phiếu đổi điểm: −{formatVnd(detail.data!.booking.rewardDiscountAmount!)}
                      </Text>}
                      <Text style={styles.lineTitle}>Lịch sử thanh toán</Text>
                      <PartnerLoadState {...payments} retry={payments.refresh} />
                      {!payments.error && payments.data?.content.length === 0 && <Text style={styles.metaText}>Chưa có yêu cầu thanh toán.</Text>}
                      {payments.data?.content.map((payment) => <View key={payment.id} style={styles.lineCard}>
                        <View style={styles.lineLeft}>
                          <Text style={styles.lineTitle}>{payment.status === 'SUCCESS' ? 'Đã thanh toán' : payment.status === 'PENDING' ? 'Chờ thanh toán' : payment.status === 'REFUNDED' ? 'Đã hoàn tiền' : 'Thất bại'}</Text>
                          <Text style={styles.metaText}>{formatDate(payment.createdAt, timeFormat)}</Text>
                          {payment.transactionId && <Text style={styles.metaText}>Giao dịch: {payment.transactionId}</Text>}
                        </View><Text style={styles.linePrice}>{formatVnd(payment.amount)}</Text>
                      </View>)}
                      <PartnerPageControls page={paymentPage} totalPages={payments.data?.totalPages ?? 0} onPage={setPaymentPage} />
                    </View>}
                    {actionError && <PartnerNotice text={actionError} tone="danger" />}
                    {apiEnabled && token && <Link style={{color:'#196760',paddingVertical:14}} href={{pathname:'/support',params:{bookingId:booking.id}}}>Hỗ trợ về đơn này</Link>}
                    {apiEnabled && token && detail.data?.booking.status === 'CONFIRMED' &&
                      <PartnerStayActions bookingId={booking.id} token={token}
                        changed={() => { detail.refresh(); bookings.refresh(); payments.refresh(); }} />}
                    {apiEnabled && detail.data?.booking.status === 'CONFIRMED' && <View style={styles.filterStack}>
                      <Text style={styles.lineTitle}>Hoãn tự động hoàn tất lưu trú</Text>
                      {detail.data.booking.completionDeferredUntil && <PartnerNotice
                        text={`Hạn hoãn hiện tại: ${formatDate(detail.data.booking.completionDeferredUntil, timeFormat)}. ${detail.data.booking.completionDeferralReason ?? ''}`}
                        tone="info" />}
                      <Text style={styles.metaText}>Dùng khi cần kiểm tra lưu trú trước khi đơn tự hoàn tất. Thời điểm hoãn tối đa 24 giờ kể từ hiện tại.</Text>
                      <LiveField light label="Hoãn đến (YYYY-MM-DD HH:mm, giờ Việt Nam)" value={deferUntil} onChangeText={setDeferUntil} editable={!busy} />
                      <LiveField light label="Lý do hoãn hoàn tất" value={reason} onChangeText={setReason} editable={!busy} />
                      <PartnerActionButton title={busy ? 'Đang lưu…' : 'Hoãn hoàn tất'} disabled={busy || detail.refreshing || !!detail.error} onPress={() => void defer()} />
                    </View>}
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
        onPage={(next) => { if (!busy) { setPage(next); select(''); } }}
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
    fontSize: 16,
    minHeight: 48, paddingVertical: 12,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as unknown as ViewStyle : {}),
  },
  list: { gap: 12 },
  bookingCard: { gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 },
  leftInfo: { flex: 1, minWidth: 0, flexBasis: 220, gap: 4 },
  codeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  codeText: { flexShrink: 1, maxWidth: '100%', color: PARTNER_THEME.ink, fontFamily: family.bold, fontSize: 16 },
  createdText: { color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 14 },
  rightInfo: { maxWidth: '100%', minWidth: 0, flexShrink: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 16 },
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
  lineLeft: { flex: 1, minWidth: 0, flexBasis: 200, gap: 6 },
  lineTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lineTitle: { flexShrink: 1, color: PARTNER_THEME.ink, fontFamily: family.semibold, fontSize: 14 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { flexShrink: 1, color: PARTNER_THEME.muted, fontFamily: family.regular, fontSize: 12 },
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
