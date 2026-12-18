import { MotionScreen } from '../ui/MotionScreen';
import { MotionView } from '../ui/MotionView';
import { StayImage } from '../ui/StayImage';
import { useReservations } from '../../state/AppState';
import { findStay, stayImage } from '../../constants/stayCatalog';
import { formatMoney, parseTravelDate } from '../../utils/frontendState';
import { MissingStay } from '../ui/MissingStay';
import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Check, Home, MapPin, Wallet, X } from '../../constants/icons';
import { useScreenLayout } from '../ui/useScreenLayout';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';

const REVEAL_PARTICLES = [
  { left: 77, top: 2, size: 7, asset: require('../../assets/figma/exhaust-account-completion/reveal-particle-1.svg') },
  { left: 132, top: 25, size: 6, asset: require('../../assets/figma/exhaust-account-completion/reveal-particle-2.svg') },
  { left: 149, top: 78, size: 8, asset: require('../../assets/figma/exhaust-account-completion/reveal-particle-3.svg') },
  { left: 126, top: 132, size: 6, asset: require('../../assets/figma/exhaust-account-completion/reveal-particle-2.svg') },
  { left: 27, top: 132, size: 7, asset: require('../../assets/figma/exhaust-account-completion/reveal-particle-1.svg') },
  { left: 3, top: 77, size: 6, asset: require('../../assets/figma/exhaust-account-completion/reveal-particle-6.svg') },
  { left: 25, top: 24, size: 5, asset: require('../../assets/figma/exhaust-account-completion/reveal-particle-7.svg') },
];

export function ReceiptDates({ checkIn, checkOut, demoTimes = false }: { checkIn: string; checkOut: string; demoTimes?: boolean }) {
  return <View style={styles.datesRow}>
    <View style={styles.dateCell}><Text style={styles.detailLabel}>Nhận phòng</Text>
      <Text style={[styles.dateText, styles.dateCellDateText]}>{checkIn}</Text>{demoTimes && <Text style={styles.detailMeta}>15:00</Text>}</View>
    <View style={styles.dateCell}><Text style={styles.detailLabel}>Trả phòng</Text>
      <Text style={[styles.dateText, styles.dateCellDateText]}>{checkOut}</Text>{demoTimes && <Text style={styles.detailMeta}>11:00</Text>}</View>
  </View>;
}

import { deriveDemoConfirmationState, type DemoConfirmationVariant } from '../../utils/confirmationState';
export { deriveDemoConfirmationState, type DemoConfirmationVariant };

export function BookingConfirmationExperience() {
  const { reveal, bookingId } = useLocalSearchParams<{ reveal?: 'start' | 'end'; bookingId?: string }>();
  const { bookings } = useReservations();
  const booking = bookingId ? bookings.find((item) => item.id === bookingId) : undefined;
  const stay = findStay(booking?.stayId);
  const tier = stay?.roomTiers?.find((item) => item.id === booking?.tierId);
  const { insets, gutter } = useScreenLayout();
  const [dismissedPreview, setDismissedPreview] = useState(false);
  const [autoRevealed, setAutoRevealed] = useState(reveal === 'end');

  useEffect(() => {
    if (reveal !== 'start' || dismissedPreview) return;
    const advanceTimer = setTimeout(() => setAutoRevealed(true), 180);
    const dismissTimer = setTimeout(() => setDismissedPreview(true), 1400);
    return () => {
      clearTimeout(advanceTimer);
      clearTimeout(dismissTimer);
    };
  }, [reveal, dismissedPreview]);

  const presentation = deriveDemoConfirmationState(booking);
  if (!booking || !stay || !tier) {
    return <MissingStay message="Không tìm thấy đơn đặt phòng hợp lệ để hiển thị biên lai." />;
  }
  if (reveal && !dismissedPreview && presentation.variant === 'confirmed') {
    const end = reveal === 'end' || autoRevealed;
    const opacity = end ? 1 : 0.35;
    return <Pressable style={styles.reveal} onPress={() => setDismissedPreview(true)}
      accessibilityRole="button" accessibilityLabel="Xem xác nhận đặt phòng">
      <View style={styles.revealContent}>
        <View style={styles.revealVisual}>
          <View style={[styles.revealCircle, { transform: [{ scale: end ? 1 : 52 / 144 }] }]}>
            <View style={styles.revealRing}><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/reveal-ring.svg')} width={32} nativeFallback={<View />} /></View>
            {end && <Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/reveal-check.svg')} width={64} nativeFallback={<View style={styles.revealCheck}><Check size={55} strokeWidth={5} color={COLORS.onPrimary} /></View>} />}
          </View>
          {!end && <View pointerEvents="none" style={styles.startRevealIcon}><Image source={require('../../assets/figma/se121-parity/reveal/start-check-426-858.png')} style={styles.startCheckImage} /></View>}
          {end && REVEAL_PARTICLES.map((particle, index) => (
            <View key={index} style={{ position: 'absolute', left: particle.left, top: particle.top }}>
              <Se121SharedAsset source={particle.asset} width={particle.size} nativeFallback={<View style={{ width: particle.size, height: particle.size, borderRadius: particle.size / 2, backgroundColor: COLORS.primary }} />} />
            </View>
          ))}
        </View>
        <Text style={[styles.revealTitle, { opacity }]}>{presentation.title}</Text>
        <Text style={[styles.revealText, { opacity }]}>Đang mở chi tiết đơn đặt phòng…</Text>
        <Text style={[styles.revealHint, { opacity }]}>{presentation.badgeText}</Text>
      </View>
    </Pressable>;
  }

  const isCancelled = presentation.variant === 'cancelled';
  const isPending = presentation.variant === 'pending';
  const dateFormat = new Intl.DateTimeFormat('vi-VN', { month: 'short', day: 'numeric', year: 'numeric' });
  return <MotionScreen style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <ScrollView contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
      <MotionView
        style={[
          styles.successCircle,
          isCancelled && { backgroundColor: '#FEE2E2' },
          isPending && { backgroundColor: '#FEF3C7' },
        ]}
        preset="scale"
      >
        {isCancelled ? (
          <View style={[styles.successCheck, { backgroundColor: COLORS.error }]}><X size={26} color={COLORS.onPrimary} /></View>
        ) : isPending ? (
          <View style={[styles.successCheck, { backgroundColor: COLORS.accentOrange }]}><Wallet size={24} color={COLORS.onPrimary} /></View>
        ) : (
          <Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/confirmation-check.svg')} width={40} nativeFallback={<View style={styles.successCheck}><Check size={32} strokeWidth={4} color={COLORS.onPrimary} /></View>} />
        )}
      </MotionView>
      <View style={{ alignSelf: 'stretch', alignItems: 'center' }}>
        <Text accessibilityRole="header" style={[styles.title, isCancelled && { color: COLORS.error }]}>{presentation.title}</Text>
        <Text style={styles.subtitle}>{presentation.subtitle}</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.heroImage}><StayImage source={stayImage(stay, booking.tierId)} style={styles.heroPhoto} resizeMode="cover" /><View style={styles.heroShade} /><View style={styles.heroCopy}><Text style={styles.roomBadge}>{tier.name}</Text><Text style={styles.heroTitle} numberOfLines={2}>{stay.title}</Text><View style={styles.heroLocation}><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/confirmation-location.svg')} width={10.6667} height={13.3333} nativeFallback={<MapPin size={15} color={COLORS.photoText} />} /><Text style={styles.heroLocationText}>{stay.location.city}, {stay.location.province}</Text></View></View></View>
        <View style={styles.cardDetails}><ReceiptDates demoTimes checkIn={dateFormat.format(parseTravelDate(booking.checkIn)!)} checkOut={dateFormat.format(parseTravelDate(booking.checkOut)!)} /><View style={styles.separator} /><View style={styles.infoRow}><View style={{ flexShrink: 1, maxWidth: '100%' }}><Text style={styles.detailLabel}>Mã đặt phòng</Text><Text style={styles.demoCode}>{booking.id}</Text></View><View style={styles.guests}><Text style={styles.detailLabel}>Số khách</Text><Text style={styles.dateText}>{booking.adults + booking.children} khách · {booking.rooms} phòng</Text></View></View><View style={styles.separator} /><View style={styles.totalRow}><Text style={styles.totalTitle}>{booking.paymentMethod === 'PayAtProperty' ? "Thanh toán tại chỗ ở" : "Tổng tiền thử nghiệm"}</Text><Text style={styles.total}>{formatMoney(booking.quote.total, true)}</Text></View></View>
      </View>
      <Pressable style={styles.primaryButton} onPress={() => router.dismissTo('/(tabs)/bookings')} accessibilityRole="button"><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/confirmation-bookings.svg')} width={18} height={20} nativeFallback={<CalendarDays size={20} color={COLORS.onPrimary} />} /><Text style={styles.primaryText}>Xem đơn đặt phòng</Text></Pressable>
      <Pressable style={styles.secondaryButton} onPress={() => router.dismissTo('/')} accessibilityRole="button"><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/confirmation-home.svg')} width={16} height={18} nativeFallback={<Home size={19} color={COLORS.primary} />} /><Text style={styles.secondaryText}>Về trang chủ</Text></Pressable>
    </ScrollView>
  </MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  content: { paddingHorizontal: SPACING.xl, paddingTop: 24, alignItems: 'center' },
  reveal: { flex: 1, backgroundColor: COLORS.bgMain, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xl },
  revealContent: { width: '100%', maxWidth: 350, minHeight: 392, paddingHorizontal: 28, paddingVertical: 32, alignItems: 'center', justifyContent: 'center', gap: 18, overflow: 'hidden' },
  revealVisual: { width: 160, height: 160 },
  revealCircle: { position: 'absolute', left: 8, top: 8, width: 144, height: 144, borderRadius: RADII.full, overflow: 'hidden', backgroundColor: COLORS.primaryLight, alignItems: 'center', justifyContent: 'center' },
  revealRing: { position: 'absolute', left: 36, top: 36 },
  startRevealIcon: { position: 'absolute', left: 68, top: 68, width: 24, height: 24 },
  startCheckImage: { width: 24, height: 24 },
  revealCheck: { width: 64, height: 64, borderRadius: RADII.full, backgroundColor: COLORS.actionTeal, alignItems: 'center', justifyContent: 'center' },
  revealTitle: { width: '100%', maxWidth: 294, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 22, lineHeight: 30, textAlign: 'center' },
  revealText: { width: '100%', maxWidth: 280, minHeight: 48, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  revealHint: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, color: COLORS.primary, backgroundColor: COLORS.bgSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  successCircle: { width: 96, height: 96, borderRadius: RADII.full, backgroundColor: COLORS.primaryLight, alignItems: 'center', justifyContent: 'center', ...Platform.select({ web: { boxShadow: '0px 10px 15px -3px rgba(152,243,227,0.2), 0px 4px 6px -4px rgba(152,243,227,0.2)' }, default: { shadowColor: COLORS.primary, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.2, shadowRadius: 7.5, elevation: 3 } }) },
  successCheck: { width: 40, height: 40, borderRadius: RADII.full, backgroundColor: COLORS.actionTeal, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: 24, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 34, letterSpacing: -0.64, textAlign: 'center' },
  subtitle: { maxWidth: 326, marginTop: 8, marginBottom: 40, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  card: { borderRadius: 24, alignSelf: 'stretch', borderWidth: 1, borderColor: COLORS.bgCard, backgroundColor: COLORS.bgSurface, overflow: 'hidden', ...SHADOWS.cardSoft },
  heroImage: { width: '100%', minHeight: 192, justifyContent: 'flex-end', overflow: 'hidden' },
  heroPhoto: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  heroShade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: COLORS.photoScrim },
  heroCopy: { padding: 16 },
  roomBadge: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 5, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.borderDark, overflow: 'hidden', color: COLORS.primaryLight, backgroundColor: 'rgba(0,0,0,0.3)', fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16, ...(Platform.OS === 'web' ? { backdropFilter: 'blur(2px)' } as ViewStyle : {}) },
  heroTitle: { marginTop: 7, color: COLORS.photoText, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  heroLocation: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  heroLocationText: { flexShrink: 1, color: COLORS.photoText, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  cardDetails: { padding: 16 },
  datesRow: { flexDirection: 'row', gap: 16, paddingBottom: 8 },
  dateCell: { flex: 1, minWidth: 0 },
  dateCellDateText: { marginTop: 4 },
  detailLabel: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  dateText: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  detailMeta: { color: COLORS.inkSoft, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  separator: { height: 1, marginVertical: 16, backgroundColor: COLORS.borderLight },
  infoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', justifyContent: 'space-between' },
  demoCode: { maxWidth: '100%', marginTop: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADII.full, color: COLORS.dark, backgroundColor: COLORS.bgSecondary, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'Liberation Mono, monospace' }), fontSize: TYPOGRAPHY.mono.fontSize, letterSpacing: TYPOGRAPHY.mono.letterSpacing },
  guests: { maxWidth: '100%', gap: 6 },
  totalRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  totalTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  total: { color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 },
  primaryButton: { alignSelf: 'stretch', minHeight: SIZES.button, paddingVertical: 12, paddingHorizontal: 16, marginTop: 24, borderRadius: RADII.md, backgroundColor: COLORS.primaryActive, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { flexShrink: 1, textAlign: 'center', color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  secondaryButton: { alignSelf: 'stretch', minHeight: SIZES.button, paddingVertical: 12, paddingHorizontal: 16, marginTop: 16, borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.primaryActive, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { flexShrink: 1, textAlign: 'center', color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
});

export { styles as receiptStyles };
