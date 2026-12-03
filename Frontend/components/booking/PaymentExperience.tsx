import { MotionScreen } from '../ui/MotionScreen';
import { StayImage } from '../ui/StayImage';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, CreditCard, Gift, Wallet } from '../../constants/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StepIndicator } from '../ui/StepIndicator';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { useBookingDraft, useRewards } from '../../state/AppState';
import { findStay, stayImage } from '../../constants/stayCatalog';
import { BookingQuote, formatDateRange, formatMoney, quoteBooking, validTravelDates } from '../../utils/frontendState';
import { MissingStay } from '../ui/MissingStay';

type PaymentMethod = 'CreditCard' | 'EWallet' | 'PayAtProperty';
const METHODS: { id: PaymentMethod; title: string; subtitle: string; icon: typeof CreditCard }[] = [
  { id: 'CreditCard', title: 'Credit/Debit Card', subtitle: 'Demo card payment', icon: CreditCard },
  { id: 'EWallet', title: 'E-Wallet', subtitle: 'Demo wallet payment', icon: Wallet },
  { id: 'PayAtProperty', title: 'Pay at Property', subtitle: 'Pay when you arrive', icon: Wallet },
];

export function CheckoutHeader({ step = 3 }: { step?: 2 | 3 }) {
  return <>
    <View style={styles.header}>
      <Pressable style={styles.back} onPress={() => router.canGoBack() ? router.back() : router.replace('/')} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeft size={20} color={COLORS.primary} />
      </Pressable>
      <Text style={styles.headerTitle}>StayFinder</Text><View style={styles.back} />
    </View>
    <StepIndicator currentStep={step} />
  </>;
}

export function CheckoutFooter({ label, amount, action, onPress, disabled = false }: {
  label: string; amount: string; action: string; onPress: () => void; disabled?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const compact = useUserWindowDimensions().width <= 340;
  return <View style={[styles.footer, { paddingBottom: Math.max(12, insets.bottom) }]}>
    {!!label && <View style={styles.footerPrice}>
      <Text style={[styles.footerLabel, compact && styles.compactFooterLabel]}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.footerTotal, compact && styles.compactFooterTotal]}>{amount}</Text>
    </View>}
    <Pressable style={[styles.confirmButton, compact && styles.compactConfirmButton, !label && { flex: 1 }, disabled && { opacity: 0.55 }]}
      onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}>
      <Text style={[styles.confirmText, compact && styles.compactConfirmText]}>{action}</Text>
    </Pressable>
  </View>;
}

export function PaymentExperience() {
  const { paymentState } = useLocalSearchParams<{ paymentState?: string }>();
  const { draft, patchDraft, confirmDraft } = useBookingDraft();
  const { points } = useRewards();
  const stay = findStay(draft.stayId);
  const tier = stay?.roomTiers?.find((room) => room.id === draft.tierId);
  const insets = useSafeAreaInsets();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CreditCard');
  const [paymentFailed, setPaymentFailed] = useState(paymentState === 'failed');
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  let quote: BookingQuote | null = null;
  try { if (stay) quote = quoteBooking(stay, draft, points); } catch { /* Invalid selections show a recoverable state below. */ }
  useEffect(() => {
    if (!processing) return;
    const timer = setTimeout(() => {
      try { const bookingId = confirmDraft(paymentMethod); router.replace(`/booking/confirmation?bookingId=${bookingId}` as never); }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to confirm this demo booking.'); setProcessing(false); setPaymentFailed(true); }
    }, 1200);
    return () => clearTimeout(timer);
  }, [processing, paymentMethod, confirmDraft]);
  if (!stay || !tier || !quote || !validTravelDates(draft.checkIn, draft.checkOut) || !draft.name || !draft.email || !draft.phone) return <MissingStay message="Complete your room and guest details first." />;
  if (paymentFailed) return <View style={[styles.screen, { paddingTop: insets.top }]}><View style={styles.failedCenter}><View style={styles.failedCard}><Text style={styles.failedTitle}>Booking not confirmed</Text><Text accessibilityRole="alert" style={styles.failedText}>{error || 'This is a demo failure. No payment was taken.'}</Text><Pressable style={styles.retryButton} onPress={() => setPaymentFailed(false)} accessibilityRole="button" accessibilityLabel="Retry payment"><Text style={styles.retryText}>Try again</Text></Pressable></View></View></View>;
  if (processing) return <View style={[styles.screen, { paddingTop: insets.top }]}><View style={styles.processingCenter}><View style={styles.processingCard}><ActivityIndicator size="large" color={COLORS.primary} /><Text style={styles.processingTitle}>Confirming your demo booking</Text><Text style={styles.processingText}>Saving your selection for this session. No real payment is processed.</Text></View></View></View>;
  return <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
    <CheckoutHeader />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: SIZES.stickyCta + insets.bottom + 32 }]}>
      <View style={styles.summaryCard}>
        <Text style={styles.summaryTitle}>Order Summary</Text>
        <View style={styles.stayRow}><StayImage source={stayImage(stay, draft.tierId)} style={styles.stayImageWrap} /><View style={styles.stayInfo}><Text style={styles.stayName}>{stay.title}</Text><Text style={styles.stayMeta}>{tier.name} · {quote.nights} nights · {draft.rooms} room{draft.rooms > 1 ? 's' : ''}</Text><Text style={styles.stayDateText}>{formatDateRange(draft.checkIn, draft.checkOut)}</Text></View></View>
        <View style={styles.priceBreakdown}>
          <View style={styles.line}><Text style={styles.lineLabel}>Room rate ({quote.nights} × {formatMoney(quote.rate)} × {draft.rooms})</Text><Text style={styles.lineValue}>{formatMoney(quote.roomTotal, true)}</Text></View>
          <View style={styles.line}><Text style={styles.lineLabel}>Taxes & Fees</Text><Text style={styles.lineValue}>{formatMoney(quote.fees, true)}</Text></View>
          {quote.discount > 0 && <View style={styles.line}><Text style={styles.lineLabel}>Reward discount</Text><Text style={styles.lineValue}>−{formatMoney(quote.discount, true)}</Text></View>}
          <View style={styles.totalLine}><Text style={styles.totalLabel}>Total</Text><Text accessibilityLiveRegion="polite" style={styles.totalValue}>{formatMoney(quote.total, true)}</Text></View>
        </View>
      </View>
      <Text style={styles.sectionTitle}>Payment Method</Text>
      {METHODS.map((method) => { const selected = paymentMethod === method.id; const Icon = method.icon; return <Pressable key={method.id} style={[styles.method, selected && styles.methodSelected]} onPress={() => setPaymentMethod(method.id)} accessibilityRole="radio" accessibilityLabel={method.title} accessibilityState={{ checked: selected }} aria-checked={selected}><Icon size={24} color={COLORS.primary} /><View style={styles.methodCopy}><Text style={styles.methodTitle}>{method.title}</Text><Text style={styles.methodSubtitle}>{method.subtitle}</Text></View><View style={[styles.radio, selected && styles.radioSelected]} /></Pressable>; })}
      <View style={styles.rewardsCard}><Gift size={20} color={COLORS.primary} /><View style={styles.rewardsCopy}><Text style={styles.rewardsTitle}>Redeem Reward Points</Text><Text style={styles.rewardsHint}>{points >= 2500 ? 'Use 2,500 pts to save $25.00' : 'You need 2,500 points to redeem'}</Text></View><Pressable disabled={points < 2500} onPress={() => patchDraft({ rewardApplied: !draft.rewardApplied })} style={[styles.rewardToggle, { width: 48, height: 28, borderRadius: 14, padding: 3, alignItems: draft.rewardApplied ? 'flex-end' : 'flex-start', justifyContent: 'center', backgroundColor: draft.rewardApplied ? COLORS.actionTeal : COLORS.borderControl }]} accessibilityRole="switch" accessibilityLabel="Redeem reward points" accessibilityState={{ checked: draft.rewardApplied, disabled: points < 2500 }} aria-checked={draft.rewardApplied} aria-disabled={points < 2500}><View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.bgSurface }} /></Pressable></View>
      <Text style={[styles.methodSubtitle, { marginTop: 16 }]}>Demo only · Your booking stays in this session. No real payment or confirmation email is sent.</Text>
    </ScrollView>
    <CheckoutFooter label={paymentMethod === 'PayAtProperty' ? 'Due at Property' : 'Demo Total'} amount={formatMoney(quote.total, true)} action="Confirm Booking" onPress={() => setProcessing(true)} />
  </MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain }, header: { height: SIZES.appBar, paddingHorizontal: SPACING.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, back: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' }, headerTitle: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 }, stepper: { marginTop: 6 }, content: { paddingHorizontal: SPACING.xl, paddingTop: 22 },
  summaryCard: { minHeight: 294, padding: 16, gap: 16, borderRadius: 32, backgroundColor: COLORS.bgSurface, ...Platform.select<ViewStyle>({ web: { boxShadow: '0px 4px 6px rgba(0,0,0,0.04)' }, default: SHADOWS.cardSubtle }) }, summaryTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 }, stayRow: { flexDirection: 'row', gap: 16, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderMuted }, stayImageWrap: { width: 96, height: 96, backgroundColor: COLORS.bgCard }, stayImage: { width: '100%', height: '100%' }, stayInfo: { flex: 1, justifyContent: 'space-between' }, stayDate: { flexDirection: 'row', alignItems: 'center', gap: 4 }, stayDateText: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 }, priceBreakdown: { gap: 8 }, stayName: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, stayMeta: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 }, lineLabel: { flex: 1, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, lineValue: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, totalLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: COLORS.borderMuted, paddingTop: 8 }, totalLabel: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 }, totalValue: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 },
  sectionTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28, marginTop: 32, marginBottom: 16 }, method: { minHeight: 74, padding: 17, marginBottom: 8, borderRadius: 32, borderWidth: 1, borderColor: COLORS.borderSage, backgroundColor: COLORS.bgSurface, flexDirection: 'row', alignItems: 'center', gap: 16 }, methodSelected: { borderColor: COLORS.primaryActive, backgroundColor: COLORS.bgMain }, methodCopy: { flex: 1, minWidth: 0 }, methodTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, methodSubtitle: { color: COLORS.inkSoft, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, radio: { width: 24, height: 24, borderRadius: RADII.full, borderWidth: 2, borderColor: COLORS.borderSage }, radioSelected: { borderColor: COLORS.primaryActive, backgroundColor: COLORS.primaryActive },
  rewardsCard: { minHeight: 72, marginTop: 24, paddingHorizontal: 16, borderRadius: RADII.xl, backgroundColor: COLORS.bgSurface, flexDirection: 'row', alignItems: 'center', gap: 8, ...SHADOWS.cardSubtle }, rewardsCopy: { flex: 1, gap: 2 }, rewardsTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, rewardsHint: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, rewardToggle: { width: 44, height: 32, alignItems: 'center', justifyContent: 'center' }, rewardTrack: { width: 40, height: 20, padding: 2, borderRadius: RADII.full, backgroundColor: COLORS.borderLight }, rewardTrackOn: { backgroundColor: COLORS.primaryActive }, rewardThumb: { width: 16, height: 16, borderRadius: RADII.full, backgroundColor: COLORS.bgSurface }, rewardThumbOn: { alignSelf: 'flex-end' },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, minHeight: SIZES.stickyCta, paddingTop: 16, paddingHorizontal: SPACING.xl, borderTopWidth: 1, borderTopColor: COLORS.borderMuted, backgroundColor: COLORS.bgSurface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, ...SHADOWS.stickyFooter }, footerPrice: { flexShrink: 1 }, footerLabel: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, footerTotal: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 }, compactFooterLabel: { fontSize: 10 }, compactFooterTotal: { fontSize: 16, lineHeight: 20 }, confirmButton: { width: 200, minHeight: SIZES.button, paddingHorizontal: 18, borderRadius: RADII.full, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' }, compactConfirmButton: { width: 154, paddingHorizontal: 8 }, confirmText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, compactConfirmText: { fontSize: 12 },
  processingCenter: { flex: 1, justifyContent: 'flex-start', paddingTop: 216, paddingHorizontal: SPACING.xl }, processingCard: { height: 300, paddingHorizontal: 28, paddingVertical: 32, borderRadius: 28, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center', gap: 18, ...Platform.select<ViewStyle>({ web: { boxShadow: '0px 10px 28px rgba(8,46,38,0.10)' }, default: { shadowColor: COLORS.textPrimary, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.10, shadowRadius: 14, elevation: 12 } }) }, spinnerCircle: { width: 72, height: 72, borderRadius: RADII.full, backgroundColor: COLORS.bgSecondary, alignItems: 'center', justifyContent: 'center' }, processingTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 22, lineHeight: 30, textAlign: 'center' }, processingText: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' }, processingHint: { width: 230, maxWidth: '100%', color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18, textAlign: 'center', backgroundColor: COLORS.bgSecondary, borderRadius: 15, paddingHorizontal: 12, paddingVertical: 6 },
  failedCenter: { flex: 1, paddingHorizontal: SPACING.xl, paddingTop: 220, justifyContent: 'flex-start' }, failedCard: { padding: 24, borderRadius: RADII.promo, backgroundColor: COLORS.bgSurface, gap: 16 }, failedTitle: { minHeight: 50, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 25 }, failedText: { minHeight: 50, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 }, retryButton: { height: 48, borderRadius: RADII.promo, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' }, retryText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 }, chooseMethodButton: { height: 44, alignItems: 'center', justifyContent: 'center' }, chooseMethodText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
});

export { styles as paymentStyles };
