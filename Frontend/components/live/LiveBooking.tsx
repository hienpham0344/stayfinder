import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { useScreenLayout } from '../ui/useScreenLayout';
import { useLiveState } from '../../state/LiveState';
import { bookingPath } from '../../utils/liveCheckout';
import { CheckoutFooter, CheckoutHeader, paymentStyles as styles } from '../booking/PaymentExperience';
import { LiveCheckoutDraft } from '../booking/LiveCheckoutDraft';
import { LiveReservationExperience } from '../booking/LiveReservationExperience';
import { MotionScreen } from '../ui/MotionScreen';

function BookingPrompt({ title, text, action, onPress, step }: {
  title: string; text: string; action: string; onPress: () => void; step: 2 | 3;
}) {
  const { insets, gutter } = useScreenLayout();
  return <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
    <CheckoutHeader step={step} />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: 24 }]}>
      <View style={[styles.summaryCard, { minHeight: 0 }]}>
        <Text accessibilityRole="header" style={styles.summaryTitle}>{title}</Text><Text style={styles.methodSubtitle}>{text}</Text>
      </View>
    </ScrollView>
    <CheckoutFooter label="" amount="" action={action} onPress={onPress} />
  </MotionScreen>;
}

function loginFor(page: 'checkout' | 'confirmation', id?: string) {
  const returnTo = bookingPath(page, id);
  router.push(('/auth/demo?mode=login&returnTo=' + encodeURIComponent(returnTo)) as never);
}

export function LiveGuestInfoScreen() {
  const { user, isHydrating } = useLiveState();
  if (isHydrating) return <BookingPrompt step={2} title="Thông tin khách" text="Đang khôi phục phiên đăng nhập…" action="Đang tải…" onPress={() => {}} />;
  if (user && user.role !== 'CUSTOMER') {
    return <BookingPrompt step={2} title="Dành cho tài khoản Khách hàng"
      text={`Bạn đang đăng nhập bằng vai trò ${user.role}. Vui lòng dùng tài khoản Khách hàng (CUSTOMER) để đặt phòng.`}
      action="Về trang tài khoản" onPress={() => router.replace('/(tabs)/profile')} />;
  }
  return <BookingPrompt step={2} title="Thông tin khách" text={user
    ? `Đơn đặt phòng sẽ gắn với khách hàng ${user.fullName} (${user.email}${user.phone ? ' · ' + user.phone : ''}).`
    : 'Đăng nhập để đặt phòng bằng tài khoản của bạn.'}
    action={user ? 'Tiếp tục thanh toán' : 'Đăng nhập'} onPress={() => user ? router.push('/booking/checkout') : router.push('/auth/demo?mode=login&returnTo=%2Fbooking%2Fguest-info' as never)} />;
}

export function LiveCheckoutScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { token, user, trip, isHydrating } = useLiveState();
  if (isHydrating) return <BookingPrompt step={3} title="Thanh toán SePay" text="Đang khôi phục phiên đăng nhập…" action="Đang tải…" onPress={() => {}} />;
  if (!token || !user) return <BookingPrompt step={3} title="Thanh toán SePay" text="Đăng nhập để xem đơn và thanh toán."
    action="Đăng nhập" onPress={() => loginFor('checkout', bookingId)} />;
  if (user.role !== 'CUSTOMER') {
    return <BookingPrompt step={3} title="Dành cho tài khoản Khách hàng"
      text={`Tài khoản ${user.role} không thể tạo đơn đặt phòng khách lẻ. Vui lòng chuyển sang tài khoản Khách hàng (CUSTOMER).`}
      action="Về trang tài khoản" onPress={() => router.replace('/(tabs)/profile')} />;
  }
  if (bookingId) return <LiveReservationExperience key={user.id + ':' + bookingId} bookingId={bookingId} token={token} />;
  const selection = [user.id, trip.accommodationId, trip.roomId, trip.checkIn, trip.checkOut, trip.guests].join('|');
  return <LiveCheckoutDraft key={selection} token={token} />;
}

export function LiveConfirmationScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { token, user, isHydrating } = useLiveState();
  if (isHydrating) return <BookingPrompt step={3} title="Trạng thái đặt phòng" text="Đang khôi phục phiên đăng nhập…" action="Đang tải…" onPress={() => {}} />;
  if (!bookingId) return <BookingPrompt step={3} title="Trạng thái đặt phòng" text="Chọn một đơn để xem trạng thái."
    action="Đơn đặt phòng của tôi" onPress={() => router.replace('/(tabs)/bookings')} />;
  if (!token || !user) return <BookingPrompt step={3} title="Trạng thái đặt phòng" text="Đăng nhập để xem trạng thái đơn."
    action="Đăng nhập" onPress={() => loginFor('confirmation', bookingId)} />;
  return <LiveReservationExperience key={user.id + ':' + bookingId} bookingId={bookingId} token={token} confirmation />;
}
