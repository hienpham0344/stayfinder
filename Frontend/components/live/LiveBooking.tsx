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
  const { user } = useLiveState();
  return <BookingPrompt step={2} title="Thông tin khách" text={user
    ? 'Đơn đặt phòng sẽ gắn với tài khoản ' + user.email + '.' : 'Đăng nhập để đặt phòng bằng tài khoản của bạn.'}
    action={user ? 'Tiếp tục thanh toán' : 'Đăng nhập'} onPress={() => user ? router.push('/booking/checkout') : router.push('/auth/demo?mode=login&returnTo=%2Fbooking%2Fguest-info' as never)} />;
}

export function LiveCheckoutScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { token, user, trip } = useLiveState();
  if (!token || !user) return <BookingPrompt step={3} title="Thanh toán SePay" text="Đăng nhập để xem đơn và thanh toán."
    action="Đăng nhập" onPress={() => loginFor('checkout', bookingId)} />;
  if (bookingId) return <LiveReservationExperience key={user.id + ':' + bookingId} bookingId={bookingId} token={token} />;
  const selection = [user.id, trip.accommodationId, trip.roomId, trip.checkIn, trip.checkOut, trip.guests].join('|');
  return <LiveCheckoutDraft key={selection} token={token} />;
}

export function LiveConfirmationScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { token, user } = useLiveState();
  if (!bookingId) return <BookingPrompt step={3} title="Trạng thái đặt phòng" text="Chọn một đơn để xem trạng thái."
    action="Đơn đặt phòng của tôi" onPress={() => router.replace('/(tabs)/bookings')} />;
  if (!token || !user) return <BookingPrompt step={3} title="Trạng thái đặt phòng" text="Đăng nhập để xem trạng thái đơn."
    action="Đăng nhập" onPress={() => loginFor('confirmation', bookingId)} />;
  return <LiveReservationExperience key={user.id + ':' + bookingId} bookingId={bookingId} token={token} confirmation />;
}
