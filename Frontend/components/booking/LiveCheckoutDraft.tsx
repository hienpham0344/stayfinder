import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { Input } from '../ui/Input';
import { useScreenLayout } from '../ui/useScreenLayout';
import { BedDouble, Gift, Wallet } from '../../constants/icons';
import { COLORS } from '../../constants/tokens';
import { ApiError, stayApi, type ApiBookingQuote, type ApiRewardVoucher, type BookingRequest } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { travelNights, validTravelDates } from '../../utils/frontendState';
import { bookingPath } from '../../utils/liveCheckout';
import { reconcileSelectedVoucher, toggleVoucherSelection, visibleCheckoutVouchers } from '../../utils/voucherSelection';
import { formatVnd } from '../live/LiveUi';
import { selectedRooms, stayPriceChanged, type PricedRoom } from '../room/liveRoomChoice';
import { MotionScreen } from '../ui/MotionScreen';
import { RefreshStatus } from '../ui/AsyncFeedback';
import { useAppNotice } from '../ui/AppNotice';
import { useCatalogPages } from '../room/useCatalogPages';
import { CheckoutFooter, CheckoutHeader, paymentStyles as styles } from './PaymentExperience';

export function LiveCheckoutDraft({ token }: { token: string }) {
  const { user, trip, catalog, refreshBookings } = useLiveState();
  const { accommodationId, roomId, checkIn, checkOut, guests } = trip;
  const ids = useMemo(() => trip.roomIds ?? [roomId], [trip.roomIds, roomId]);
  const property = catalog.find((item) => item.id === accommodationId);
  const { insets, gutter } = useScreenLayout();
  const [rooms, setRooms] = useState<PricedRoom[] | null>(null);
  const notify = useAppNotice();
  const loadVouchers = useCallback((page: number) => stayApi.rewardVouchers(token, page), [token]);
  const wallet = useCatalogPages(token, loadVouchers);
  const [selectedVoucherState, setSelectedVoucherState] = useState<{ token: string; voucher: ApiRewardVoucher } | null>(null);
  const selectedVoucher = selectedVoucherState?.token === token ? selectedVoucherState.voucher : null;
  const now = Date.now();
  const activeVoucher = reconcileSelectedVoucher(selectedVoucher, wallet, now);
  const voucherId = activeVoucher?.id ?? '';
  const vouchers = visibleCheckoutVouchers(activeVoucher, wallet, now);
  const [promotionCode, setPromotionCode] = useState('');
  const [guestNote, setGuestNote] = useState('');
  const [priceChangedNotice, setPriceChangedNotice] = useState('');
  const [quoteState, setQuoteState] = useState<{ key: string; value: ApiBookingQuote } | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const locked = useRef(false);
  const focused = useRef(false);
  const heldBookingId = useRef('');
  const valid = !!accommodationId && !!roomId && ids[0] === roomId && ids.length <= guests && new Set(ids).size === ids.length
    && Number.isInteger(guests) && guests > 0 && guests <= 100 && validTravelDates(checkIn, checkOut);
  const nights = travelNights(checkIn, checkOut);
  const request = useMemo<BookingRequest>(() => ({ accommodationId, ...(ids.length > 1 ? { roomIds: ids } : { roomId }), checkIn, checkOut, guests,
    quantity: 1, voucherId: voucherId || undefined, promotionCode: promotionCode.trim().toUpperCase() || undefined,
  }), [accommodationId, roomId, ids, checkIn, checkOut, guests, voucherId, promotionCode]);
  const requestKey = JSON.stringify([request, revision]);
  const quote = quoteState?.key === requestKey ? quoteState.value : null;
  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (heldBookingId.current) router.replace(bookingPath('checkout', heldBookingId.current) as never);
    return () => { focused.current = false; };
  }, []));

  useEffect(() => {
    if (selectedVoucherState && (selectedVoucherState.token !== token || activeVoucher !== selectedVoucherState.voucher)) {
      setSelectedVoucherState(activeVoucher ? { token, voucher: activeVoucher } : null);
    }
  }, [selectedVoucherState, token, activeVoucher]);

  useEffect(() => {
    if (!valid) return;
    let active = true;
    setRooms(null);
    setError('');
    void Promise.all(ids.map((id) => stayApi.getRoom(accommodationId, id))).then((found) => {
      if (!active) return;
      const selection = selectedRooms(found, accommodationId, ids, guests, nights);
      if (found.some((item, index) => item.id !== ids[index]) || !selection.ready) {
        throw new Error('Phòng đã chọn không còn phù hợp với chuyến đi.');
      }
      setRooms(selection.rooms);
    }).catch((failure) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Không thể kiểm tra phòng.');
    });
    return () => { active = false; };
  }, [accommodationId, ids, guests, nights, valid, revision]);

  useFocusEffect(useCallback(() => {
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
          PROMOTION_NOT_AVAILABLE: 'Mã đối tác không áp dụng được cho đơn này: kiểm tra chỗ ở, đơn tối thiểu, hạn dùng hoặc số lượt còn lại.',
          DISCOUNT_EXCEEDS_TOTAL: 'Tổng ưu đãi phải nhỏ hơn tiền phòng. Hãy bỏ một ưu đãi để tiếp tục.',
          VALIDATION_ERROR: 'Thông tin đặt phòng hoặc voucher chưa hợp lệ. Kiểm tra điều kiện và thử lại.',
          ROOM_NOT_AVAILABLE: 'Phòng không còn trống hoặc chưa phù hợp với chuyến đi.',
        };
        setQuoteError(failure instanceof ApiError && failure.code && messages[failure.code]
          ? messages[failure.code] : 'Chưa lấy được báo giá. Kiểm tra kết nối và thử lại.');
      });
    }, 300);
    return () => { clearTimeout(timer); abort.abort(); setQuoteState(null); };
  }, [request, requestKey, token, valid]));

  async function hold() {
    if (!focused.current || locked.current || !rooms || !quote || !valid || uncertain) return;
    locked.current = true;
    setBusy(true);
    setError('');
    setPriceChangedNotice('');
    try {
      const created = await stayApi.createBooking({ ...request, expectedTotalPrice: quote.totalPrice }, token);
      heldBookingId.current = created.id;
      if (!focused.current) return;
      notify('Đã tạo đơn giữ phòng. Bạn có thể xem hướng dẫn thanh toán.');
      void refreshBookings().catch(() => {});
      router.replace(bookingPath('checkout', created.id) as never);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409 && failure.code !== 'ROOM_NOT_AVAILABLE') {
        locked.current = false;
        setBusy(false);
        setPriceChangedNotice(
          'Giá phòng hoặc điều kiện ưu đãi vừa thay đổi. Hệ thống đang cập nhật lại báo giá mới — vui lòng kiểm tra lại tổng tiền trước khi xác nhận.',
        );
        notify('Giá vừa thay đổi, đã làm mới báo giá.');
        setRevision((value) => value + 1);
        return;
      }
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
  const priceNotice = quote && stayPriceChanged(trip.stayTotal, quote)
    ? `Tiền phòng đã thay đổi từ ${formatVnd(trip.stayTotal)} thành ${formatVnd(quote.subtotal)}. Vui lòng kiểm tra lại trước khi giữ phòng.`
    : priceChangedNotice;
  return <MotionScreen style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}>
    <CheckoutHeader />
    <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: 24 }]}>
      <View style={styles.summaryCard}>
        <Text style={styles.summaryTitle}>Tóm tắt đơn đặt phòng</Text>
        {valid ? <>
          <View style={styles.stayRow}>
            {property?.thumbnailUrl ? <Image source={{ uri: property.thumbnailUrl }} style={styles.stayImageWrap} />
              : <View style={[styles.stayImageWrap, { alignItems: 'center', justifyContent: 'center' }]}><BedDouble size={32} color={COLORS.textMuted} /></View>}
            <View style={styles.stayInfo}>
              <Text style={styles.stayName}>{property?.name || 'Phòng đã chọn'}</Text>
              {rooms?.map((room) => <Text key={room.id} style={styles.stayMeta}>{room.name}</Text>)}
              <Text style={styles.stayMeta}>{guests} khách · {ids.length} phòng · {nights} đêm</Text>
              <Text style={styles.stayDateText}>{checkIn} → {checkOut}</Text>
            </View>
          </View>
          {rooms ? <View style={styles.line}><Text style={styles.lineLabel}>Trung bình mỗi đêm</Text><Text style={styles.lineValue}>{quote ? formatVnd(Math.round(quote.subtotal / nights)) : '—'}</Text></View>
            : !error && <ActivityIndicator accessibilityLabel="Đang kiểm tra phòng" color={COLORS.primary} />}
          {quote && <>
            <View style={styles.line}><Text style={styles.lineLabel}>Tiền phòng</Text><Text style={styles.lineValue}>{formatVnd(quote.subtotal)}</Text></View>
            {quote.promotionDiscountAmount > 0 && <View style={styles.line}><Text style={styles.lineLabel}>Mã đối tác · {quote.promotionCode}</Text><Text style={styles.lineValue}>−{formatVnd(quote.promotionDiscountAmount)}</Text></View>}
            {quote.rewardDiscountAmount > 0 && <View style={styles.line}><Text style={styles.lineLabel}>Voucher đổi điểm</Text><Text style={styles.lineValue}>−{formatVnd(quote.rewardDiscountAmount)}</Text></View>}
          </>}
          <View style={styles.totalLine}><Text style={styles.totalLabel}>Tổng thanh toán</Text><Text style={styles.totalValue}>{amount}</Text></View>
          {!quote && !quoteError && <ActivityIndicator accessibilityLabel="Đang lấy báo giá" color={COLORS.primary} />}
        </> : <Text style={styles.methodSubtitle}>Chọn phòng và ngày ở trước khi thanh toán.</Text>}
        {!!priceNotice && <Text accessibilityRole="alert" style={[styles.failedText, { color: COLORS.accentOrange }]}>{priceNotice}</Text>}
        {!!error && <Text accessibilityRole="alert" style={styles.failedText}>{error}</Text>}
        {!!error && !rooms && !uncertain && <Pressable accessibilityRole="button" style={styles.chooseMethodButton} onPress={() => setRevision((v) => v + 1)}>
          <Text style={styles.chooseMethodText}>Kiểm tra lại phòng</Text></Pressable>}
      </View>
      {user && <View style={[styles.summaryCard, { minHeight: 0, marginTop: 16 }]}>
        <Text style={styles.summaryTitle}>Thông tin khách đặt phòng</Text>
        <View style={styles.line}><Text style={styles.lineLabel}>Họ và tên</Text><Text style={styles.stayName}>{user.fullName || 'Chưa cập nhật'}</Text></View>
        <View style={styles.line}><Text style={styles.lineLabel}>Email nhận xác nhận</Text><Text style={styles.stayName}>{user.email}</Text></View>
        <View style={styles.line}><Text style={styles.lineLabel}>Số điện thoại</Text><Text style={styles.stayName}>{user.phone?.trim() ? user.phone : 'Chưa cập nhật'}</Text></View>
        <Pressable accessibilityRole="button" style={[styles.chooseMethodButton, { alignSelf: 'flex-start', paddingHorizontal: 0 }]} onPress={() => router.push('/(tabs)/profile')}>
          <Text style={[styles.chooseMethodText, { color: COLORS.primary }]}>Cập nhật hồ sơ liên hệ →</Text>
        </Pressable>
        <Input
          accessibilityLabel="Ghi chú liên hệ hoặc yêu cầu nhận phòng"
          placeholder="Ghi chú thêm (giờ dự kiến đến, yêu cầu tầng/giường...)"
          value={guestNote}
          onChangeText={setGuestNote}
          editable={!busy && !uncertain}
          maxLength={240}
        />
      </View>}
      <Text style={styles.sectionTitle}>Mã giảm giá đối tác</Text>
      <Input accessibilityLabel="Mã giảm giá đối tác" placeholder="Nhập mã cho chỗ ở này" value={promotionCode}
        onChangeText={setPromotionCode} editable={!busy && !uncertain} autoCapitalize="characters" maxLength={40}
        />
      <Text style={styles.methodSubtitle}>Giảm giá đối tác trước, rồi trừ voucher đổi điểm. Điều kiện đơn tối thiểu tính theo tiền phòng trước ưu đãi.</Text>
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
      {(vouchers.length > 0 || wallet.loading || wallet.more || !!wallet.error) && <Text style={styles.sectionTitle}>Voucher của bạn</Text>}
      {wallet.loading && <RefreshStatus label="Đang tải voucher…" />}
      {vouchers.map((voucher) => <Pressable key={voucher.id} accessibilityRole="checkbox"
        accessibilityState={{ checked: voucherId === voucher.id, disabled: busy || uncertain }} disabled={busy || uncertain}
        onPress={() => {
          if (busy || uncertain) return;
          setSelectedVoucherState((current) => {
            const next = toggleVoucherSelection(current?.token === token ? current.voucher : null, voucher);
            return next ? { token, voucher: next } : null;
          });
        }}
        style={[styles.method, voucher.id === voucherId && styles.methodSelected]}>
        <Gift size={20} color={COLORS.primary} /><View style={styles.methodCopy}>
          <Text style={styles.methodTitle}>Giảm {formatVnd(voucher.discountAmount)}</Text>
          <Text style={styles.methodSubtitle}>Đơn từ {formatVnd(voucher.minSpend ?? 0)} · Hạn dùng {new Date(voucher.expiresAt).toLocaleDateString('vi-VN')}</Text>
        </View><View style={[styles.radio, voucherId === voucher.id && styles.radioSelected]} /></Pressable>)}
      {!!wallet.error && <Text accessibilityRole="alert" style={styles.methodSubtitle}>{wallet.error}</Text>}
      {!wallet.loading && (wallet.more || !!wallet.error) && <Pressable accessibilityRole="button" style={styles.chooseMethodButton} onPress={wallet.loadMore}>
        <Text style={styles.chooseMethodText}>{wallet.error ? 'Thử tải lại voucher' : 'Xem thêm voucher'}</Text>
      </Pressable>}
    </ScrollView>
    <CheckoutFooter label="Báo giá sau ưu đãi" amount={amount}
      action={uncertain ? 'Xem đơn của tôi' : !valid ? 'Tìm phòng' : busy ? 'Đang giữ phòng…' : 'Giữ phòng và xem tổng tiền'}
      loading={busy} disabled={valid && !uncertain && (busy || !rooms || !quote)}
      onPress={() => uncertain ? router.replace('/(tabs)/bookings') : !valid ? router.replace('/(tabs)/search') : void hold()} />
    </KeyboardAvoidingView>
  </MotionScreen>;
}
