import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { useScreenLayout } from '../ui/useScreenLayout';
import { BedDouble, CalendarDays } from '../../constants/icons';
import { COLORS } from '../../constants/tokens';
import { BookingHelp } from '../booking/BookingHelp';
import { StayActions, stayLabels } from '../booking/StayActions';
import { StayEvents } from '../booking/StayEvents';
import type { ApiBooking } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { canPayBooking, travelNights } from '../../utils/frontendState';
import { LiveButton, LiveMessage, formatVnd } from '../live/LiveUi';
import { MotionScreen } from '../ui/MotionScreen';
import { StayImage } from '../ui/StayImage';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { useAppNotice } from '../ui/AppNotice';
import { BookingActionDialog, type BookingAction } from './BookingActionDialog';
import { BookingTab, BookingsHeader, bookingStyles as styles } from './MyBookingsExperience';
import { bookingTab, bookingStatusText, canCancelLiveBooking, snapshotTitle } from './bookingList';

const TABS: { key: BookingTab; label: string }[] = [
  { key: 'upcoming', label: 'Sắp tới' }, { key: 'completed', label: 'Hoàn tất' }, { key: 'cancelled', label: 'Đã hủy' },
];
const EMPTY: Record<BookingTab, string> = {
  upcoming: 'Chưa có chuyến đi sắp tới', completed: 'Chưa có kỳ lưu trú hoàn tất', cancelled: 'Chưa có đơn đã hủy',
};

function displayDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : '—';
}

function ReservationCard({ booking, now, coverUrl, openAction }: { booking: ApiBooking; now: number; coverUrl?: string | null; openAction: (action: BookingAction) => void }) {
  const { token } = useLiveState();
  const group = bookingTab(booking, now);
  const status = bookingStatusText(booking, now);
  const payable = canPayBooking(booking.status, booking.expiresAt, now);
  const cancellable = booking.status === 'PENDING' && canCancelLiveBooking(booking, now);
  const query = `bookingId=${encodeURIComponent(booking.id)}`;
  const cancelled = group === 'cancelled';
  const completed = group === 'completed';
  return <View style={styles.card}>
    <View style={styles.cardImageWrap}>
      {coverUrl ? <StayImage source={{ uri: coverUrl }} style={styles.cardImage} accessibilityLabel={snapshotTitle(booking)} />
        : <BedDouble size={36} color={COLORS.textMuted} />}
    </View>
    <View style={styles.cardBody}>
      <View style={[styles.cardTitleRow, local.titleRow]}>
        <Text style={[styles.stayTitle, local.title, completed && styles.completedTitle, cancelled && styles.cancelledTitle]}>{snapshotTitle(booking)}</Text>
        <View style={[styles.status, completed && styles.completedStatus, cancelled && styles.cancelledStatus]}>
          <Text style={[styles.statusText, completed && styles.completedStatusText, cancelled && styles.cancelledText]}>{status}</Text>
        </View>
      </View>
      <Text selectable style={[styles.roomName, local.reference]}>Mã đơn {booking.id}</Text>
      {booking.details.map((detail) => {
        const nights = travelNights(detail.checkInDate, detail.checkOutDate);
        return <View key={detail.id} style={local.detail}>
          <View style={styles.dates}><View style={styles.dateCell}><Text style={styles.dateLabel}>Nhận phòng</Text><Text style={styles.dateValue}>{displayDate(detail.checkInDate)}</Text></View>
            <View style={styles.dateCell}><Text style={styles.dateLabel}>Trả phòng</Text><Text style={styles.dateValue}>{displayDate(detail.checkOutDate)}</Text></View></View>
          <Text style={styles.roomName}>{[detail.roomName, detail.stayStatus && booking.status !== 'PENDING' && !cancelled ? stayLabels[detail.stayStatus] : null, detail.quantity > 0 ? `${detail.quantity} phòng` : null, nights > 0 ? `${nights} đêm` : null].filter(Boolean).join(' · ')}</Text>
        </View>;
      })}
      <View style={styles.reservationSummary}><Text style={styles.roomName}>Tổng tiền</Text><Text style={styles.bookingTotal}>{formatVnd(booking.totalPrice)}</Text></View>
      {!!token && <BookingHelp bookingId={booking.id} token={token} contacts={booking.status === 'CONFIRMED'} />}
      {booking.status === 'CONFIRMED' && token && <StayActions bookingId={booking.id} token={token} />}
      <View style={[styles.cardFooter, local.actions]}>
        <Pressable accessibilityRole="button" style={styles.reviewAction} onPress={() => router.push(`/booking/confirmation?${query}` as never)}>
          <Text style={styles.reviewActionText}>Xem chi tiết</Text></Pressable>
        {payable && <Pressable accessibilityRole="button" style={styles.action} onPress={() => router.push(`/booking/checkout?${query}` as never)}>
          <Text style={styles.actionText}>Tiếp tục thanh toán</Text></Pressable>}
        {cancellable && <Pressable accessibilityRole="button" style={styles.rebookAction} onPress={() => openAction({ type: 'cancel', booking })}>
          <Text style={styles.rebookActionText}>Hủy đơn</Text></Pressable>}
        {completed && <Pressable accessibilityRole="button" style={styles.action} onPress={() => openAction({ type: 'review', booking })}>
          <Text style={styles.actionText}>Viết / sửa đánh giá</Text></Pressable>}
      </View>
    </View>
  </View>;
}

export function LiveBookingsExperience() {
  const { user } = useLiveState();
  return <BookingsList key={user?.id ?? 'guest'} />;
}

function BookingsList() {
  const { user, token, isHydrating, catalog, bookings, bookingsReady, bookingsHasMore, loadMoreBookings, refreshPrivate, privateError, privateLoading } = useLiveState();
  const { insets, gutter } = useScreenLayout();
  const { tab: requestedTab } = useLocalSearchParams<{ tab?: string }>();
  const tab: BookingTab = requestedTab === 'completed' || requestedTab === 'cancelled' ? requestedTab : 'upcoming';
  const setTab = (choice: BookingTab) => router.setParams({ tab: choice });
  const [action, setAction] = useState<BookingAction | null>(null);
  const notify = useAppNotice();
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [now, setNow] = useState(Date.now);

  useFocusEffect(useCallback(() => {
    setNow(Date.now()); setError(''); setAction(null);
    if (token) void refreshPrivate();
  }, [token, refreshPrivate]));
  useEffect(() => {
    const next = bookings.reduce((nearest, item) => {
      if (item.status !== 'PENDING' || !item.expiresAt) return nearest;
      const expires = Date.parse(item.expiresAt);
      return expires > now && expires < nearest ? expires : nearest;
    }, Infinity);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(0, next - Date.now()) + 1, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [now, bookings]);

  const visible = bookings.filter((booking) => booking.userId === user?.id && bookingTab(booking, now) === tab);
  const loadNext = async () => {
    if (loadingMore) return;
    setLoadingMore(true); setError('');
    try { await loadMoreBookings(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Không tải được trang tiếp theo.'); }
    finally { setLoadingMore(false); }
  };
  const signedIn = Boolean(user && token);
  const empty = signedIn && bookingsReady && !privateError && visible.length === 0 && !bookingsHasMore;
  return <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
    <ScrollView contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]} showsVerticalScrollIndicator={false}
      refreshControl={signedIn ? <RefreshControl refreshing={bookingsReady && privateLoading} onRefresh={() => void refreshPrivate()} tintColor={COLORS.primary} /> : undefined}>
    <BookingsHeader title="Đơn đặt phòng" tab={tab} setTab={(choice) => { setTab(choice); setError(''); }} tabs={TABS} />

      {isHydrating ? <LoadingSkeleton label="Đang khôi phục phiên đăng nhập…" /> : !signedIn ? <View style={styles.empty}>
        <View style={styles.emptyIcon}><CalendarDays size={28} color={COLORS.primary} /></View>
        <Text style={styles.emptyTitle}>Đăng nhập để xem đơn đặt phòng</Text>
        <Pressable style={styles.emptyAction} accessibilityRole="button" onPress={() => router.push('/auth/demo?mode=login&returnTo=%2Fbookings')}>
          <Text style={styles.emptyActionText}>Đăng nhập</Text></Pressable>
      </View> : <>
        {token && <StayEvents token={token} />}
        {!bookingsReady && !privateError && <LoadingSkeleton label="Đang tải đơn đặt phòng…" />}
        {bookingsReady && privateLoading && <RefreshStatus label="Đang cập nhật đơn đặt phòng…" />}
        {!!privateError && <><LiveMessage text={privateError} /><LiveButton secondary title="Thử tải lại" onPress={() => void refreshPrivate()} /></>}
        {visible.map((booking) => <ReservationCard key={booking.id} booking={booking} now={now}
          coverUrl={catalog.find((item) => item.id === booking.details[0]?.accommodationId)?.thumbnailUrl}
          openAction={setAction} />)}
        {empty && <View style={styles.empty}>
          <View style={styles.emptyIcon}><CalendarDays size={28} color={COLORS.primary} strokeWidth={1.5} /></View>
          <Text style={styles.emptyTitle}>{EMPTY[tab]}</Text>
          {tab === 'upcoming' && <Pressable accessibilityRole="button" style={styles.emptyAction} onPress={() => router.push('/search')}><Text style={styles.emptyActionText}>Tìm chỗ ở</Text></Pressable>}
        </View>}
        {!!error && <LiveMessage text={error} />}
        {bookingsHasMore && !privateLoading && <LiveButton secondary disabled={loadingMore} title={loadingMore ? 'Đang tải…' : 'Tải thêm đơn'} onPress={() => void loadNext()} />}
      </>}
    </ScrollView>
    {action && token && bookingsReady && <BookingActionDialog key={`${action.type}-${action.booking.id}`} action={action} token={token}
      close={() => setAction(null)} finished={(message) => { setAction(null); notify(message); if (action.type === 'cancel') setTab('cancelled'); }} />}
  </MotionScreen>;
}

const local = StyleSheet.create({
  titleRow: { flexWrap: 'wrap', alignItems: 'center' }, title: { minWidth: 110 },
  reference: { marginTop: 6 }, detail: { gap: 6 }, actions: { flexWrap: 'wrap', justifyContent: 'flex-start' },
});
