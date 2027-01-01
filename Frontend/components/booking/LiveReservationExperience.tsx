import React, { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Image, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { useScreenLayout } from '../ui/useScreenLayout';
import { CalendarDays, Check, Home, Wallet, X } from '../../constants/icons';
import { COLORS, RADII, TYPOGRAPHY } from '../../constants/tokens';
import { apiBaseUrl, stayApi, type ApiBooking } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { ReceiptButton } from './ReceiptButton';
import { BookingHelp } from './BookingHelp';
import { StayActions } from './StayActions';
import { holdCountdown, bookingPath, isSimulatorLoopbackOnNative, reservationStatus, resolveSepaySimulatorUrl, shouldShowSepaySandboxHelper, transferForBooking } from '../../utils/liveCheckout';
import { SepayQrCard } from './SepayQrCard';
import { formatVnd } from '../live/LiveUi';
import { MotionScreen } from '../ui/MotionScreen';
import { LoadingSkeleton } from '../ui/AsyncFeedback';
import { bookingTab } from '../bookings/bookingList';
import { ReceiptDates, receiptStyles as receipt } from './BookingConfirmationExperience';
import { CheckoutFooter, CheckoutHeader, paymentStyles as styles } from './PaymentExperience';
import { useBookingStatus } from './useBookingStatus';

const titles = {
  CONFIRMED: 'Đặt phòng thành công!', COMPLETED: 'Đã hoàn thành kỳ nghỉ', CANCELLED: 'Đơn đã hủy',
  EXPIRED: 'Đã hết thời gian giữ phòng', PENDING: 'Đang chờ thanh toán',
};
const descriptions = {
  CONFIRMED: 'Đơn đặt phòng của bạn đã được xác nhận.', COMPLETED: 'Bạn có thể xem lại kỳ nghỉ trong danh sách đơn.',
  CANCELLED: 'Đơn đã bị hủy. Vui lòng không chuyển khoản.', EXPIRED: 'Giữ phòng đã hết hạn. Vui lòng không chuyển khoản.',
  PENDING: 'Đơn sẽ được xác nhận sau khi SePay ghi nhận khoản thanh toán.',
};

function BookingReceipt({ booking, now, refresh, token }: { token: string; booking: ApiBooking; now: number; refresh: () => void }) {
  const { catalog } = useLiveState();
  const { insets, gutter } = useScreenLayout();
  const status = reservationStatus(booking, now);
  const success = status === 'CONFIRMED' || status === 'COMPLETED';
  const StatusIcon = success ? Check : status === 'PENDING' ? Wallet : X;
  const first = booking.details[0];
  const property = catalog.find((item) => item.id === first?.accommodationId);
  return <MotionScreen style={[receipt.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <ScrollView contentContainerStyle={[receipt.content, { paddingHorizontal: gutter, paddingBottom: insets.bottom + 24 }]}>
      <View style={receipt.successCircle}><StatusIcon color={COLORS.onPrimary} size={40} /></View>
      <Text accessibilityRole="header" style={receipt.title}>{titles[status]}</Text>
      <Text accessibilityLiveRegion="polite" style={receipt.subtitle}>{descriptions[status]}</Text>
      <View style={receipt.card}>
        {first && <View style={[receipt.heroImage, !property?.thumbnailUrl && { height: 'auto', minHeight: 100 }]}>
          {!!property?.thumbnailUrl && <><Image style={receipt.heroPhoto} source={{ uri: property.thumbnailUrl }} /><View style={receipt.heroShade} /></>}
          <View style={receipt.heroCopy}>{booking.details.length === 1 && !!first.roomName && <Text style={receipt.roomBadge}>{first.roomName}</Text>}
            <Text style={receipt.heroTitle}>{first.accommodationName || property?.name || 'Chỗ ở đã đặt'}</Text></View>
        </View>}
        <View style={receipt.cardDetails}>
          {booking.details.map((detail) => <View key={detail.id}>
            {booking.details.length > 1 && <Text style={receipt.dateText}>{detail.roomName}</Text>}
            <ReceiptDates checkIn={detail.checkInDate} checkOut={detail.checkOutDate} />
            <Text style={receipt.detailMeta}>{detail.quantity} phòng{detail.guests ? ' · ' + detail.guests + ' khách' : ''}</Text>
            {detail.netAmount != null && <Text style={receipt.detailMeta}>{formatVnd(detail.netAmount)}</Text>}
            {detail.stayStatus === 'CANCELLED' && <Text style={receipt.detailMeta}>Đã hủy phòng</Text>}
            <View style={receipt.separator} />
          </View>)}
          <Text style={receipt.detailLabel}>Mã đặt phòng</Text><Text selectable style={receipt.demoCode}>{booking.id}</Text>
          <View style={receipt.separator} /><View style={receipt.totalRow}>
            <Text style={receipt.totalTitle}>{booking.details.some(d => d.stayStatus === 'CANCELLED') ? 'Tổng trước hoàn tiền' : 'Tổng tiền'}</Text><Text style={receipt.total}>{formatVnd(booking.totalPrice)}</Text>
          </View>
        </View>
      </View>
      {(success || status === 'CANCELLED') && <ReceiptButton bookingId={booking.id} token={token} />}
      <BookingHelp bookingId={booking.id} token={token} contacts={status === 'CONFIRMED'} />
      {status === 'CONFIRMED' && <StayActions bookingId={booking.id} token={token} onChanged={refresh} />}
      {status === 'PENDING' && booking.expiresAt && <Text style={receipt.detailMeta}>Còn {holdCountdown(booking.expiresAt, now)} để thanh toán</Text>}
      {status === 'PENDING' && <Pressable style={receipt.primaryButton} accessibilityRole="button" onPress={() => router.replace(bookingPath('checkout', booking.id) as never)}>
        <Text style={receipt.primaryText}>Xem hướng dẫn thanh toán</Text></Pressable>}
      {booking.status === 'PENDING' && <Pressable style={receipt.secondaryButton} accessibilityRole="button" onPress={refresh}>
        <Text style={receipt.secondaryText}>Kiểm tra trạng thái</Text></Pressable>}
      <Pressable accessibilityRole="button" style={receipt.primaryButton}
        onPress={() => router.dismissTo({ pathname: '/(tabs)/bookings', params: { tab: bookingTab(booking, now) } })}>
        <CalendarDays size={18} color={COLORS.onPrimary} /><Text style={receipt.primaryText}>Đơn đặt phòng của tôi</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={receipt.secondaryButton} onPress={() => router.dismissTo('/')}>
        <Home size={18} color={COLORS.primary} /><Text style={receipt.secondaryText}>Về trang chủ</Text>
      </Pressable>
    </ScrollView>
  </MotionScreen>;
}

export function LiveReservationExperience({ bookingId, token, confirmation = false }: { bookingId: string; token: string; confirmation?: boolean }) {
  const { insets, gutter } = useScreenLayout();
  const { refreshBookings } = useLiveState();
  const { booking, payment, checkedPayment, error, refresh, now } = useBookingStatus(bookingId, token, !confirmation);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const locked = useRef(false);
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));
  const status = booking && reservationStatus(booking, now);
  const settled = status === 'CONFIRMED' || status === 'COMPLETED';
  useEffect(() => {
    if (!confirmation && settled && focused.current) {
      void refreshBookings().catch(() => {});
      router.replace(bookingPath('confirmation', bookingId) as never);
    }
  }, [confirmation, settled, bookingId, refreshBookings]);

  async function requestPayment() {
    if (!focused.current || locked.current || !booking || !checkedPayment || payment || reservationStatus(booking, Date.now()) !== 'PENDING') return;
    locked.current = true;
    setSubmitting(true);
    setActionError('');
    try {
      await stayApi.createPayment(bookingId, token);
    } catch (failure) {
      if (focused.current) setActionError(failure instanceof Error ? failure.message : 'Không thể tạo mã thanh toán.');
    } finally {
      locked.current = false;
      setSubmitting(false);
      if (focused.current) refresh();
    }
  }

  if (confirmation && booking && !error) return <BookingReceipt token={token} booking={booking} now={now} refresh={refresh} />;
  const transfer = booking && payment && checkedPayment && transferForBooking(booking, payment, now) ? payment : null;
  const simulatorUrl = resolveSepaySimulatorUrl(apiBaseUrl);
  const nativeLoopbackBlocked = isSimulatorLoopbackOnNative(simulatorUrl, Platform.OS);
  const showSandboxHelper = Boolean(transfer) && shouldShowSepaySandboxHelper(apiBaseUrl, typeof __DEV__ !== 'undefined' && __DEV__);
  const openSepaySandbox = () => {
    if (!simulatorUrl || nativeLoopbackBlocked) return;
    setActionError('');
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(simulatorUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    void Linking.openURL(simulatorUrl).catch(() => {
      setActionError('Không thể mở trang mô phỏng SePay Sandbox.');
    });
  };
  const canCreate = !!booking && status === 'PENDING' && checkedPayment && !payment;
  const action = !booking || error ? 'Kiểm tra trạng thái' : status !== 'PENDING' ? 'Xem trạng thái đơn'
    : canCreate ? 'Tạo mã thanh toán SePay' : 'Kiểm tra trạng thái';

  return <MotionScreen style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <CheckoutHeader />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: 24 }]}>
      <View style={styles.summaryCard}>
        <Text style={styles.summaryTitle}>Đơn đặt phòng</Text>
        <Text selectable style={styles.methodSubtitle}>Mã đặt phòng · {bookingId}</Text>
        {!booking && !error && <LoadingSkeleton label="Đang tải đơn đặt phòng…" variant="compact" />}
        {!!error && <Text accessibilityRole="alert" style={styles.failedText}>{error}</Text>}
        {booking && <>
          {booking.details.map((detail) => <View style={styles.stayInfo} key={detail.id}>
            <Text style={styles.stayName}>{detail.accommodationName || 'Chỗ ở đã đặt'}</Text>
            <Text style={styles.stayMeta}>{detail.roomName || 'Phòng đã đặt'} · {detail.quantity} phòng{detail.guests ? ' · ' + detail.guests + ' khách' : ''}</Text>
            <Text style={styles.stayDateText}>{detail.checkInDate} → {detail.checkOutDate}</Text>
          </View>)}
          {!!booking.discountAmount && booking.discountAmount > 0 && <View style={styles.priceBreakdown}>
            {booking.subtotal != null && <View style={styles.line}><Text style={styles.lineLabel}>Tiền phòng</Text><Text style={styles.lineValue}>{formatVnd(booking.subtotal)}</Text></View>}
            {(booking.promotionDiscountAmount ?? 0) > 0 && <View style={styles.line}>
              <Text style={styles.lineLabel}>Mã đối tác · {booking.promotionCode}</Text>
              <Text style={styles.lineValue}>−{formatVnd(booking.promotionDiscountAmount!)}</Text>
            </View>}
            {(booking.rewardDiscountAmount ?? booking.discountAmount) > 0 && <View style={styles.line}>
              <Text style={styles.lineLabel}>Voucher đổi điểm</Text>
              <Text style={styles.lineValue}>−{formatVnd(booking.rewardDiscountAmount ?? booking.discountAmount)}</Text>
            </View>}
          </View>}
          <View style={styles.totalLine}><Text style={styles.totalLabel}>Tổng thanh toán</Text>
            <Text style={styles.totalValue}>{formatVnd(booking.totalPrice)}</Text></View>
        </>}
      </View>
      {booking && status && <>
        <Text style={styles.sectionTitle}>Thanh toán SePay</Text>
        <View style={[styles.method, styles.methodSelected]}><Wallet size={24} color={COLORS.primary} /><View style={styles.methodCopy}>
          <Text style={styles.methodTitle}>{titles[status]}</Text>
          <Text style={styles.methodSubtitle}>{descriptions[status]}</Text>
          {status === 'PENDING' && booking.expiresAt && <Text style={styles.methodSubtitle}>Còn {holdCountdown(booking.expiresAt, now)} · Giữ phòng đến {new Date(booking.expiresAt).toLocaleString('vi-VN')}</Text>}
        </View></View>
        {transfer && <SepayQrCard payment={transfer} />}
        {transfer && showSandboxHelper && <View style={[styles.summaryCard, { minHeight: 0, marginTop: 12, borderColor: COLORS.primary, gap: 10 }]}>
          <Text style={styles.summaryTitle}>Mô phỏng thanh toán cục bộ (SePay Sandbox)</Text>
          {nativeLoopbackBlocked ? (
            <Text style={styles.methodSubtitle}>
              Thiết bị di động thật không thể mở địa chỉ loopback ({simulatorUrl}) của máy tính. Hãy khởi động stack bằng{' '}
              <Text style={styles.stayName}>bash dev.sh --lan</Text> và đặt{' '}
              <Text style={styles.stayName}>EXPO_PUBLIC_API_BASE_URL=http://&lt;IP-LAN&gt;:8080</Text> để liên kết tự trỏ sang IP LAN.
            </Text>
          ) : (
            <>
              <Text style={styles.methodSubtitle}>
                Môi trường demo đang hoạt động ({simulatorUrl}). Mở cổng mô phỏng SePay để gửi giao dịch chuyển khoản có chữ ký với đúng số tiền {formatVnd(transfer.amount)} và nội dung {transfer.paymentCode}.
              </Text>
              {simulatorUrl && <Pressable
                accessibilityRole="link"
                accessibilityLabel={`Mở trang mô phỏng SePay Sandbox (${simulatorUrl})`}
                onPress={openSepaySandbox}
                style={{
                  minHeight: 48,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  borderRadius: RADII.md,
                  backgroundColor: COLORS.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>
                  Mở trang mô phỏng SePay Sandbox ({new URL(simulatorUrl).host})
                </Text>
              </Pressable>}
            </>
          )}
        </View>}
        {status === 'PENDING' && payment && checkedPayment && !transfer && <Text accessibilityRole="alert" style={styles.failedText}>
          Chưa có đủ thông tin chuyển khoản hợp lệ. Hãy kiểm tra lại trạng thái trước khi thanh toán.
        </Text>}
      </>}
      {!!actionError && <Text accessibilityRole="alert" style={styles.failedText}>{actionError}</Text>}
    </ScrollView>
    <CheckoutFooter label="Tổng thanh toán" amount={booking ? formatVnd(booking.totalPrice) : '—'} action={submitting ? 'Đang tạo mã…' : action}
      disabled={submitting} loading={submitting} onPress={() => {
        if (canCreate && !error) void requestPayment();
        else if (booking && status !== 'PENDING' && !error) router.replace(bookingPath('confirmation', bookingId) as never);
        else { setActionError(''); refresh(); }
      }} />
  </MotionScreen>;
}
