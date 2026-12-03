import React, { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { ApiBooking, ApiError, ApiPayment, ApiRoom, ApiRewardVoucher, fetchAllPages, stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { canPayBooking, travelNights, validTravelDates } from '../../utils/frontendState';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';
import { LiveButton, LiveField, LiveMessage, LiveScreen, formatVnd } from './LiveUi';

export function LiveGuestInfoScreen() {
  const { user } = useLiveState();
  return <LiveScreen title="Thông tin khách" back>
    {user ? <><Text style={styles.body}>Booking sẽ được gắn với tài khoản {user.email}. API hiện chưa lưu thông tin riêng của người nhận phòng.</Text>
      <LiveButton title="Tiếp tục thanh toán" onPress={() => router.push('/booking/checkout')} /></> :
      <><LiveMessage text="Đăng nhập để tạo booking." /><LiveButton title="Đăng nhập" onPress={() => router.push('/auth/demo?mode=login&returnTo=%2Fbooking%2Fcheckout' as never)} /></>}
  </LiveScreen>;
}

export function LiveCheckoutScreen() {
  const { bookingId: existingBookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { token, trip, refreshBookings } = useLiveState();
  const [room, setRoom] = useState<ApiRoom | null>(null);
  const [createdBooking, setCreatedBooking] = useState<ApiBooking | null>(null);
  const bookingId = existingBookingId || createdBooking?.id || '';
  const [booking, setBooking] = useState<ApiBooking | null>(null);
  const [now, setNow] = useState(Date.now);
  const [refresh, setRefresh] = useState(0);
  const checkoutBooking = booking?.id === bookingId ? booking : null;
  const expiresAt = checkoutBooking?.expiresAt ? Date.parse(checkoutBooking.expiresAt) : null;
  const expired = expiresAt !== null && now >= expiresAt;
  const payable = !!checkoutBooking && canPayBooking(checkoutBooking.status, checkoutBooking.expiresAt, now);
  const [payment, setPayment] = useState<ApiPayment | null>(null);
  const [vouchers, setVouchers] = useState<ApiRewardVoucher[]>([]);
  const [voucherId, setVoucherId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const validTrip = validTravelDates(trip.checkIn, trip.checkOut) && trip.guests > 0 && !!trip.roomId && !!trip.accommodationId;
  const loginRoute = existingBookingId ? '/auth/demo?mode=login' : '/auth/demo?mode=login&returnTo=%2Fbooking%2Fcheckout';

  useEffect(() => {
    setVoucherId(''); setVouchers([]);
    if (!token || existingBookingId) return;
    let active = true;
    void fetchAllPages((page) => stayApi.rewardVouchers(token, page)).then((all) => {
      if (active) setVouchers(all.filter((voucher) => voucher.status === 'AVAILABLE' && Date.parse(voucher.expiresAt) > Date.now()));
    }).catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : 'Không thể tải voucher.'); });
    return () => { active = false; };
  }, [token, existingBookingId]);

  useEffect(() => {
    if (existingBookingId) setCreatedBooking(null);
    setPayment(null);
    setError('');
  }, [existingBookingId, token]);

  useEffect(() => {
    if (expiresAt === null) return;
    const timeout = setTimeout(() => setNow(Date.now()), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [expiresAt]);

  useEffect(() => {
    setRoom(null);
    if (!validTrip || existingBookingId) return;
    let active = true;
    void stayApi.getRoom(trip.accommodationId, trip.roomId)
      .then((found) => { if (active) setRoom(found); })
      .catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : 'Không thể kiểm tra phòng.'); });
    return () => { active = false; };
  }, [existingBookingId, trip, validTrip]);

  useEffect(() => {
    if (!bookingId || !token) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const current = await stayApi.booking(bookingId, token);
        if (!active) return;
        setBooking(current);
        setNow(Date.now());
        if (current.status === 'CONFIRMED' || current.status === 'COMPLETED') {
          void refreshBookings().catch(() => {});
          router.replace(`/booking/confirmation?bookingId=${bookingId}` as never);
          return;
        }
        if (!canPayBooking(current.status, current.expiresAt, Date.now())) return;
        let pending: ApiPayment | null = null;
        let hasPayments = true;
        try {
          pending = await stayApi.getPendingBookingPayment(bookingId, token);
        } catch (failure) {
          if (!(failure instanceof ApiError && failure.code === 'PAYMENT_NOT_FOUND')) throw failure;
          hasPayments = (await stayApi.payments(bookingId, token, { size: 1 })).totalElements > 0;
        }
        if (!active) return;
        setPayment((previous) => pending ?? (previous?.bookingId === bookingId && !hasPayments ? previous : null));
        timer = setTimeout(() => void check(), 5000);
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : 'Không thể kiểm tra trạng thái đơn.');
      }
    };
    void check();
    return () => { active = false; clearTimeout(timer); };
  }, [bookingId, token, refresh, refreshBookings]);

  const submit = async () => {
    if (!token || busy) return;
    setBusy(true);
    setError('');
    try {
      if (!bookingId) {
        if (!validTrip || !room) throw new Error('Chọn một phòng còn trống trước khi đặt.');
        const created = await stayApi.createBooking({ accommodationId: trip.accommodationId, roomId: trip.roomId,
          checkIn: trip.checkIn, checkOut: trip.checkOut, quantity: 1, guests: trip.guests, voucherId: voucherId || undefined }, token);
        setCreatedBooking(created);
        setBooking(created);
        setNow(Date.now());
        void refreshBookings().catch(() => {});
      } else if (payable && (expiresAt === null || Date.now() < expiresAt)) {
        setPayment(await stayApi.createPayment(bookingId, token));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể tiếp tục thanh toán.');
    } finally {
      setBusy(false);
    }
  };

  return <LiveScreen title="Thanh toán SePay" back>
    {!token ? <><LiveMessage text="Đăng nhập để đặt phòng." /><LiveButton title="Đăng nhập" onPress={() => router.push(loginRoute as never)} /></> : <>
      {!!error && <LiveMessage text={error} />}
      {!bookingId && vouchers.map((voucher) => <LiveButton key={voucher.id} secondary
        title={`${voucherId === voucher.id ? 'Đã chọn · ' : ''}Voucher giảm ${formatVnd(voucher.discountAmount)}`}
        disabled={busy} onPress={() => setVoucherId((current) => current === voucher.id ? '' : voucher.id)} />)}
      {!bookingId && !validTrip && <LiveMessage text="Chọn phòng và ngày ở hợp lệ trước khi thanh toán." />}
      {!bookingId && validTrip && <View style={styles.card}>
        <Text style={styles.heading}>{room?.name || 'Đang kiểm tra phòng…'}</Text>
        <Text style={styles.body}>{trip.checkIn} → {trip.checkOut} · {trip.guests} khách · 1 phòng</Text>
        <Text style={styles.price}>Dự kiến: {room ? formatVnd((room.price ?? 0) * travelNights(trip.checkIn, trip.checkOut)) : 'Đang tải'}</Text>
        <Text style={styles.body}>Tổng tiền cuối cùng do backend tính khi tạo booking.</Text>
      </View>}
      {!!bookingId && <Text style={styles.body}>Mã booking: {bookingId}</Text>}
      {!bookingId && <LiveButton title={busy ? 'Đang giữ phòng…' : 'Giữ phòng và xem tổng tiền'}
        disabled={busy || !validTrip || !room} onPress={() => void submit()} />}
      {!!bookingId && !checkoutBooking && !error && <LiveMessage text="Đang tải trạng thái đơn…" loading />}
      {checkoutBooking && <View style={styles.card}>
        <Text style={styles.price}>Tổng thanh toán: {formatVnd(checkoutBooking.totalPrice)}</Text>
        {payable && expiresAt !== null && <Text style={styles.body}>Giữ phòng đến {new Date(expiresAt).toLocaleString('vi-VN')}</Text>}
        {!payable && <Text style={styles.body}>
          {(expired && checkoutBooking.status === 'PENDING') || checkoutBooking.cancellationReason === 'EXPIRED'
            ? 'Đơn đã hết hạn. Vui lòng không chuyển khoản.'
            : checkoutBooking.status === 'CANCELLED' ? 'Đơn đã bị hủy. Vui lòng không chuyển khoản.' : 'Đơn đã được xử lý.'}
        </Text>}
        {payable && payment?.bookingId === bookingId && payment.status === 'PENDING' ? <>
          <Text style={styles.heading}>Chuyển khoản {formatVnd(payment.amount)}</Text>
          <Text style={styles.body}>Tài khoản nhận: {payment.receivingAccountNumber || 'Chưa được cấu hình'}</Text>
          <Text selectable style={styles.code}>Nội dung: {payment.paymentCode}</Text>
          <Text style={styles.body}>Đơn được xác nhận sau khi SePay báo đã nhận tiền.</Text>
        </> : payable && <LiveButton title={busy ? 'Đang tạo…' : 'Tạo mã thanh toán SePay'}
          disabled={busy} onPress={() => void submit()} />}
      </View>}
      {!!bookingId && <LiveButton secondary title="Kiểm tra trạng thái" onPress={() => {
        setError(''); setRefresh((previous) => previous + 1);
      }} />}
    </>}
  </LiveScreen>;
}

export function LiveConfirmationScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { token } = useLiveState();
  const [booking, setBooking] = useState<ApiBooking | null>(null);
  const [error, setError] = useState('');
  const refresh = () => {
    if (!bookingId || !token) return;
    void stayApi.booking(bookingId, token).then(setBooking)
      .catch((failure) => setError(failure instanceof Error ? failure.message : 'Không thể tải booking.'));
  };
  useEffect(refresh, [bookingId, token]);
  return <LiveScreen title="Trạng thái booking" refresh={refresh}>
    {!token ? <LiveMessage text="Đăng nhập để xem booking." /> : error ? <LiveMessage text={error} /> : !booking ? <LiveMessage text="Đang tải booking…" loading /> : <View style={styles.card}>
      <Text style={styles.heading}>{booking.status === 'CONFIRMED' ? 'Đã xác nhận' : booking.status === 'PENDING' ? 'Đang chờ thanh toán' : booking.status}</Text>
      <Text selectable style={styles.body}>Mã booking: {booking.id}</Text>
      <Text style={styles.body}>Tổng: {formatVnd(booking.totalPrice)}</Text>
      {booking.details.map((detail) => <Text key={detail.id} style={styles.body}>{detail.accommodationName || 'Chỗ ở'} · {detail.roomName || 'Phòng'} · {detail.checkInDate} → {detail.checkOutDate}</Text>)}
      {canPayBooking(booking.status, booking.expiresAt, Date.now()) && <LiveButton title="Xem hướng dẫn thanh toán" onPress={() => router.push(`/booking/checkout?bookingId=${booking.id}` as never)} />}
      <LiveButton secondary title="Booking của tôi" onPress={() => router.replace('/(tabs)/bookings')} />
    </View>}
  </LiveScreen>;
}

export function LiveBookingsScreen() {
  const { token, user, bookings, bookingsHasMore, loadMoreBookings, refreshBookings, refreshPrivate, cancelBooking, privateLoading, privateError } = useLiveState();
  const [error, setError] = useState('');
  const [confirmCancel, setConfirmCancel] = useState('');
  const [reviewId, setReviewId] = useState('');
  const [existingReviewId, setExistingReviewId] = useState('');
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const sendReview = async (booking: ApiBooking) => {
    const accommodationId = booking.details[0]?.accommodationId;
    if (!token || !accommodationId) return;
    setBusy(true); setError('');
    try {
      if (existingReviewId) await stayApi.updateReview(existingReviewId, Number(rating), comment.trim(), token);
      else await stayApi.createReview(accommodationId, booking.id, Number(rating), comment.trim(), token);
      setReviewId(''); setExistingReviewId(''); setComment('');
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Không thể gửi đánh giá.'); }
    finally { setBusy(false); }
  };
  const openReview = async (booking: ApiBooking) => {
    const accommodationId = booking.details[0]?.accommodationId;
    if (!accommodationId || !user || !token) return;
    setBusy(true); setError('');
    try {
      const existing = await stayApi.getBookingReview(booking.id, token);
      setExistingReviewId(existing?.id ?? '');
      setRating(String(existing?.rating ?? 5));
      setComment(existing?.comment ?? '');
      setReviewId(booking.id);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không thể tải đánh giá.'); }
    finally { setBusy(false); }
  };
  return <LiveScreen title="Booking của tôi" refresh={() => void refreshPrivate()}>
    {!token ? <><LiveMessage text="Đăng nhập để xem booking." /><LiveButton title="Đăng nhập" onPress={() => router.push('/auth/demo?mode=login' as never)} /></> : <>
      {privateLoading && <LiveMessage text="Đang tải booking…" loading />}
      {!!privateError && <LiveMessage text={privateError} />}
      {!!error && <LiveMessage text={error} />}
      {!privateLoading && !privateError && (bookings.length === 0 ? <LiveMessage text="Chưa có booking." /> : bookings.map((booking) => <View key={booking.id} style={styles.card}>
        <Text style={styles.heading}>{booking.details[0]?.accommodationName || `Booking ${booking.id.slice(0, 8)}`}</Text>
        <Text style={styles.body}>{booking.details[0]?.roomName || 'Phòng'} · {booking.details[0]?.checkInDate} → {booking.details[0]?.checkOutDate}</Text>
        <Text style={styles.body}>{formatVnd(booking.totalPrice)} · {booking.status}</Text>
        {booking.status === 'PENDING' && <>
          <LiveButton title="Tiếp tục thanh toán" onPress={() => router.push(`/booking/checkout?bookingId=${booking.id}` as never)} />
          {confirmCancel === booking.id ? <><Text style={styles.body}>Hủy booking chưa thanh toán này?</Text>
            <LiveButton secondary title="Xác nhận hủy" onPress={() => void cancelBooking(booking.id).then(() => setConfirmCancel('')).catch((failure) => setError(failure instanceof Error ? failure.message : 'Không thể hủy booking.'))} /></>
            : <LiveButton secondary title="Hủy booking" onPress={() => setConfirmCancel(booking.id)} />}
        </>}
        {booking.status === 'COMPLETED' && booking.details[0]?.accommodationId && <>
          {reviewId === booking.id ? <><LiveField label="Điểm (1–5)" value={rating} keyboardType="numeric" onChangeText={setRating} />
            <LiveField label="Nhận xét" value={comment} onChangeText={setComment} />
            <LiveButton title="Gửi đánh giá" disabled={busy || !comment.trim() || !Number.isInteger(Number(rating)) || Number(rating) < 1 || Number(rating) > 5} onPress={() => void sendReview(booking)} /></>
            : <LiveButton secondary title={busy ? 'Đang tải…' : 'Viết / sửa đánh giá'} disabled={busy} onPress={() => void openReview(booking)} />}
        </>}
      </View>))}
      {bookingsHasMore && <LiveButton secondary title="Tải thêm booking" onPress={() => void loadMoreBookings().catch((failure) => setError(failure instanceof Error ? failure.message : 'Không thể tải thêm.'))} />}
    </>}
  </LiveScreen>;
}

const styles = StyleSheet.create({
  card: { padding: 18, marginBottom: 16, borderRadius: 18, backgroundColor: COLORS.bgSurface, borderWidth: 1, borderColor: COLORS.borderLight, gap: 7 },
  heading: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 19 },
  body: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 15, lineHeight: 23 },
  price: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 17 },
  code: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 19, marginVertical: 10 },
});
