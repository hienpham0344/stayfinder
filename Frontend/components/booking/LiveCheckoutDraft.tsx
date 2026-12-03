import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BedDouble, Gift, Wallet } from '../../constants/icons';
import { COLORS, SIZES } from '../../constants/tokens';
import { ApiError, fetchAllPages, stayApi, type ApiBookingQuote, type ApiRewardVoucher, type BookingRequest } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { travelNights, validTravelDates } from '../../utils/frontendState';
import { bookingPath } from '../../utils/liveCheckout';
import { formatVnd } from '../live/LiveUi';
import { isBookableRoom, type PricedRoom } from '../room/liveRoomChoice';
import { MotionScreen } from '../ui/MotionScreen';
import { CheckoutFooter, CheckoutHeader, paymentStyles as styles } from './PaymentExperience';

export function LiveCheckoutDraft({ token }: { token: string }) {
  const { trip, catalog, refreshBookings } = useLiveState();
  const { accommodationId, roomId, checkIn, checkOut, guests } = trip;
  const property = catalog.find((item) => item.id === accommodationId);
  const insets = useSafeAreaInsets();
  const [room, setRoom] = useState<PricedRoom | null>(null);
  const [vouchers, setVouchers] = useState<ApiRewardVoucher[]>([]);
  const [voucherId, setVoucherId] = useState('');
  const [promotionCode, setPromotionCode] = useState('');
  const [quoteState, setQuoteState] = useState<{ key: string; value: ApiBookingQuote } | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [voucherError, setVoucherError] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const locked = useRef(false);
  const focused = useRef(false);
  const heldBookingId = useRef('');
  const valid = !!accommodationId && !!roomId && Number.isInteger(guests) && guests > 0 && validTravelDates(checkIn, checkOut);
  const nights = travelNights(checkIn, checkOut);
  const request = useMemo<BookingRequest>(() => ({ accommodationId, roomId, checkIn, checkOut, guests,
    quantity: 1, voucherId: voucherId || undefined, promotionCode: promotionCode.trim().toUpperCase() || undefined,
  }), [accommodationId, roomId, checkIn, checkOut, guests, voucherId, promotionCode]);
  const requestKey = JSON.stringify(request);
  const quote = quoteState?.key === requestKey ? quoteState.value : null;
  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (heldBookingId.current) router.replace(bookingPath('checkout', heldBookingId.current) as never);
    return () => { focused.current = false; };
  }, []));

  useEffect(() => {
    if (!valid) return;
    let active = true;
    setRoom(null);
    setError('');
    void stayApi.getRoom(accommodationId, roomId).then((found) => {
      if (!active) return;
      if (found.id !== roomId || !isBookableRoom(found, accommodationId, guests)) {
        throw new Error('Phòng đã chọn không còn phù hợp với chuyến đi.');
      }
      setRoom(found);
    }).catch((failure) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Không thể kiểm tra phòng.');
    });
    return () => { active = false; };
  }, [accommodationId, roomId, guests, valid, revision]);

  useEffect(() => {
    let active = true;
    void fetchAllPages((page) => stayApi.rewardVouchers(token, page)).then((all) => {
      if (active) setVouchers(all.filter((voucher) => voucher.status === 'AVAILABLE' && Date.parse(voucher.expiresAt) > Date.now()));
    }).catch(() => { if (active) setVoucherError('Chưa tải được voucher của bạn.'); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    setQuoteState(null);
    setQuoteError('');
    if (!valid) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      void stayApi.quoteBooking(request, token, abort.signal).then((value) => {
        if (!abort.signal.aborted) setQuoteState({ key: requestKey, value });
      }).catch((failure) => {
        if (abort.signal.aborted) return;
        const messages: Record<string, string> = {
          PROMOTION_NOT_AVAILABLE: 'Mã Partner không áp dụng được cho đơn này: kiểm tra chỗ ở, đơn tối thiểu, hạn dùng hoặc số lượt còn lại.',
          DISCOUNT_EXCEEDS_TOTAL: 'Tổng ưu đãi phải nhỏ hơn tiền phòng. Hãy bỏ một ưu đãi để tiếp tục.',
          VALIDATION_ERROR: 'Thông tin đặt phòng hoặc voucher chưa hợp lệ. Kiểm tra điều kiện và thử lại.',
          ROOM_NOT_AVAILABLE: 'Phòng không còn trống hoặc chưa phù hợp với chuyến đi.',
        };
        setQuoteError(failure instanceof ApiError && failure.code && messages[failure.code]
          ? messages[failure.code] : 'Chưa lấy được báo giá. Kiểm tra kết nối và thử lại.');
      });
    }, 300);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [request, requestKey, token, valid, revision]);

  async function hold() {
    if (!focused.current || locked.current || !room || !quote || !valid || uncertain) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const created = await stayApi.createBooking(request, token);
      heldBookingId.current = created.id;
      if (!focused.current) return;
      void refreshBookings().catch(() => {});
      router.replace(bookingPath('checkout', created.id) as never);
    } catch (failure) {
      const unknown = failure instanceof ApiError && (failure.status === 0 || failure.status >= 500);
      setUncertain(unknown);
      setError(unknown ? 'Chưa nhận được kết quả giữ phòng. Kiểm tra danh sách đơn trước khi đặt lại.'
        : failure instanceof Error ? failure.message : 'Không thể giữ phòng.');
      locked.current = false;
      setBusy(false);
      if (!unknown) setRevision((value) => value + 1);
    }
  }

  const amount = quote ? formatVnd(quote.totalPrice) : '—';
  return <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
    <CheckoutHeader />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: SIZES.stickyCta + insets.bottom + 32 }]}>
      <View style={styles.summaryCard}>
        <Text style={styles.summaryTitle}>Tóm tắt đơn đặt phòng</Text>
        {valid ? <>
          <View style={styles.stayRow}>
            {property?.thumbnailUrl ? <Image source={{ uri: property.thumbnailUrl }} style={styles.stayImageWrap} />
              : <View style={[styles.stayImageWrap, { alignItems: 'center', justifyContent: 'center' }]}><BedDouble size={32} color={COLORS.textMuted} /></View>}
            <View style={styles.stayInfo}>
              <Text style={styles.stayName}>{property?.name || room?.name || 'Phòng đã chọn'}</Text>
              {property && room && <Text style={styles.stayMeta}>{room.name}</Text>}
              <Text style={styles.stayMeta}>{guests} khách · 1 phòng · {nights} đêm</Text>
              <Text style={styles.stayDateText}>{checkIn} → {checkOut}</Text>
            </View>
          </View>
          {room ? <View style={styles.line}><Text style={styles.lineLabel}>Giá mỗi đêm</Text><Text style={styles.lineValue}>{quote ? formatVnd(quote.subtotal / nights) : '—'}</Text></View>
            : !error && <ActivityIndicator accessibilityLabel="Đang kiểm tra phòng" color={COLORS.primary} />}
          {quote && <>
            <View style={styles.line}><Text style={styles.lineLabel}>Tiền phòng</Text><Text style={styles.lineValue}>{formatVnd(quote.subtotal)}</Text></View>
            {quote.promotionDiscountAmount > 0 && <View style={styles.line}><Text style={styles.lineLabel}>Mã Partner · {quote.promotionCode}</Text><Text style={styles.lineValue}>−{formatVnd(quote.promotionDiscountAmount)}</Text></View>}
            {quote.rewardDiscountAmount > 0 && <View style={styles.line}><Text style={styles.lineLabel}>Voucher đổi điểm</Text><Text style={styles.lineValue}>−{formatVnd(quote.rewardDiscountAmount)}</Text></View>}
          </>}
          <View style={styles.totalLine}><Text style={styles.totalLabel}>Tổng thanh toán</Text><Text style={styles.totalValue}>{amount}</Text></View>
          {!quote && !quoteError && <ActivityIndicator accessibilityLabel="Đang lấy báo giá" color={COLORS.primary} />}
        </> : <Text style={styles.methodSubtitle}>Chọn phòng và ngày ở trước khi thanh toán.</Text>}
        {!!error && <Text accessibilityRole="alert" style={styles.failedText}>{error}</Text>}
        {!!error && !room && !uncertain && <Pressable accessibilityRole="button" style={styles.chooseMethodButton} onPress={() => setRevision((v) => v + 1)}>
          <Text style={styles.chooseMethodText}>Kiểm tra lại phòng</Text></Pressable>}
      </View>
      <Text style={styles.sectionTitle}>Mã giảm giá Partner</Text>
      <TextInput accessibilityLabel="Mã giảm giá Partner" placeholder="Nhập mã cho chỗ ở này" value={promotionCode}
        onChangeText={setPromotionCode} editable={!busy && !uncertain} autoCapitalize="characters" maxLength={40}
        style={[styles.method, { color: COLORS.textPrimary, padding: 16 }]} />
      <Text style={styles.methodSubtitle}>Giảm Partner trước, rồi trừ voucher đổi điểm. Điều kiện đơn tối thiểu tính theo tiền phòng trước ưu đãi.</Text>
      {!!quoteError && <View>
        <Text accessibilityRole="alert" style={styles.failedText}>{quoteError}</Text>
        <Pressable accessibilityRole="button" style={styles.chooseMethodButton} onPress={() => setRevision((v) => v + 1)}>
          <Text style={styles.chooseMethodText}>Lấy lại báo giá</Text>
        </Pressable>
      </View>}
      <Text style={styles.sectionTitle}>Phương thức thanh toán</Text>
      <View style={[styles.method, styles.methodSelected]}><Wallet size={24} color={COLORS.primary} />
        <View style={styles.methodCopy}><Text style={styles.methodTitle}>Chuyển khoản SePay</Text>
          <Text style={styles.methodSubtitle}>Giữ phòng để xem số tiền chính thức và lấy mã chuyển khoản.</Text></View></View>
      {vouchers.length > 0 && <Text style={styles.sectionTitle}>Voucher của bạn</Text>}
      {vouchers.map((voucher) => <Pressable key={voucher.id} accessibilityRole="checkbox"
        accessibilityState={{ checked: voucherId === voucher.id, disabled: busy }} disabled={busy}
        onPress={() => setVoucherId((id) => id === voucher.id ? '' : voucher.id)}
        style={[styles.method, voucher.id === voucherId && styles.methodSelected]}>
        <Gift size={20} color={COLORS.primary} /><View style={styles.methodCopy}>
          <Text style={styles.methodTitle}>Giảm {formatVnd(voucher.discountAmount)}</Text>
          <Text style={styles.methodSubtitle}>Đơn từ {formatVnd(voucher.minSpend ?? 0)} · Hạn dùng {new Date(voucher.expiresAt).toLocaleDateString('vi-VN')}</Text>
        </View><View style={[styles.radio, voucherId === voucher.id && styles.radioSelected]} /></Pressable>)}
      {!!voucherError && <Text accessibilityRole="alert" style={styles.methodSubtitle}>{voucherError}</Text>}
    </ScrollView>
    <CheckoutFooter label="Báo giá sau ưu đãi" amount={amount}
      action={uncertain ? 'Xem đơn của tôi' : !valid ? 'Tìm phòng' : busy ? 'Đang giữ phòng…' : 'Giữ phòng và xem tổng tiền'}
      disabled={valid && !uncertain && (busy || !room || !quote)}
      onPress={() => uncertain ? router.replace('/(tabs)/bookings') : !valid ? router.replace('/(tabs)/search') : void hold()} />
  </MotionScreen>;
}
