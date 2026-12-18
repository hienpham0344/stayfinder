import { MotionScreen } from '../ui/MotionScreen';
import { StayImage } from '../ui/StayImage';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, CreditCard, Gift, Wallet } from '../../constants/icons';
import { useScreenLayout } from '../ui/useScreenLayout';
import { Button } from '../ui/Button';
import { StepIndicator } from '../ui/StepIndicator';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { useBookingDraft, useRewards } from '../../state/AppState';
import { findStay, stayImage } from '../../constants/stayCatalog';
import { BookingQuote, formatDateRange, formatMoney, quoteBooking, validTravelDates } from '../../utils/frontendState';
import { MissingStay } from '../ui/MissingStay';

type PaymentMethod = 'CreditCard' | 'EWallet' | 'PayAtProperty';
const METHODS: { id: PaymentMethod; title: string; subtitle: string; icon: typeof CreditCard }[] = [
  { id: 'CreditCard', title: "Thẻ tín dụng/ghi nợ", subtitle: "Thanh toán thẻ thử nghiệm", icon: CreditCard },
  { id: 'EWallet', title: "Ví điện tử", subtitle: "Thanh toán ví thử nghiệm", icon: Wallet },
  { id: 'PayAtProperty', title: "Thanh toán tại chỗ ở", subtitle: "Thanh toán khi nhận phòng", icon: Wallet },
];

export function CheckoutHeader({ step = 3 }: { step?: 2 | 3 }) {
  const { gutter } = useScreenLayout();
  return <>
    <View style={[styles.header, { paddingHorizontal: gutter }]}>
      <Pressable style={styles.back} onPress={() => router.canGoBack() ? router.back() : router.replace('/')} accessibilityRole="button" accessibilityLabel="Quay lại">
        <ArrowLeft size={20} color={COLORS.primary} />
      </Pressable>
      <Text style={styles.headerTitle}>StayFinder</Text><View style={styles.back} />
    </View>
    <StepIndicator currentStep={step} />
  </>;
}

export function CheckoutFooter({ label, amount, action, onPress, disabled = false, loading = false }: {
  label: string; amount: string; action: string; onPress: () => void; disabled?: boolean; loading?: boolean;
}) {
  const { insets, gutter } = useScreenLayout();
  return <View style={[styles.footer, { paddingHorizontal: gutter, paddingBottom: Math.max(12, insets.bottom) }]}>
    {!!label && <View style={styles.footerPrice}>
      <Text style={styles.footerLabel}>{label}</Text>
      <Text style={styles.footerTotal}>{amount}</Text>
    </View>}
    <Button title={action} onPress={onPress} disabled={disabled} loading={loading} fullWidth />
  </View>;
}

export function PaymentExperience() {
  const { paymentState } = useLocalSearchParams<{ paymentState?: string }>();
  const { draft, patchDraft, confirmDraft } = useBookingDraft();
  const { points } = useRewards();
  const stay = findStay(draft.stayId);
  const tier = stay?.roomTiers?.find((room) => room.id === draft.tierId);
  const { insets, gutter } = useScreenLayout();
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
      catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể xác nhận đơn thử nghiệm."); setProcessing(false); setPaymentFailed(true); }
    }, 1200);
    return () => clearTimeout(timer);
  }, [processing, paymentMethod, confirmDraft]);
  if (!stay || !tier || !quote || !validTravelDates(draft.checkIn, draft.checkOut) || !draft.name || !draft.email || !draft.phone) return <MissingStay message="Hoàn tất lựa chọn phòng và thông tin khách trước." />;
  if (paymentFailed) return <View style={[styles.screen, { paddingTop: insets.top }]}><View style={styles.failedCenter}><View style={styles.failedCard}><Text style={styles.failedTitle}>Chưa xác nhận được đơn</Text><Text accessibilityRole="alert" style={styles.failedText}>{error || "Lỗi thử nghiệm. Không có khoản tiền nào bị trừ."}</Text><Pressable style={styles.retryButton} onPress={() => setPaymentFailed(false)} accessibilityRole="button" accessibilityLabel="Thử lại thanh toán"><Text style={styles.retryText}>Thử lại</Text></Pressable></View></View></View>;
  if (processing) return <View style={[styles.screen, { paddingTop: insets.top }]}><View style={styles.processingCenter}><View style={styles.processingCard}><ActivityIndicator size="large" color={COLORS.primary} /><Text style={styles.processingTitle}>Đang xác nhận đơn thử nghiệm</Text><Text style={styles.processingText}>Đang lưu lựa chọn trong phiên này. Không có thanh toán thực.</Text></View></View></View>;
  return <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
    <CheckoutHeader />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: 24 }]}>
      <View style={[styles.summaryCard, { minHeight: 0, paddingVertical: 10, borderColor: COLORS.accentOrange, borderWidth: 1 }]}>
        <Text style={[styles.methodTitle, { color: COLORS.accentOrange }]}>Mô phỏng thanh toán ngoại tuyến (Chế độ Demo)</Text>
        <Text style={styles.methodSubtitle}>Chưa kết nối máy chủ Backend — luồng này chỉ mô phỏng giao diện đặt phòng bằng VND trong phiên hiện tại.</Text>
      </View>
      <View style={styles.summaryCard}>
        <Text style={styles.summaryTitle}>Thông tin đặt phòng</Text>
        <View style={styles.stayRow}><StayImage source={stayImage(stay, draft.tierId)} style={styles.stayImageWrap} /><View style={styles.stayInfo}><Text style={styles.stayName}>{stay.title}</Text><Text style={styles.stayMeta}>{tier.name} · {quote.nights} đêm · {draft.rooms} phòng</Text><Text style={styles.stayDateText}>{formatDateRange(draft.checkIn, draft.checkOut)}</Text></View></View>
        <View style={styles.priceBreakdown}>
          <View style={styles.line}><Text style={styles.lineLabel}>Tiền phòng ({quote.nights} × {formatMoney(quote.rate)} × {draft.rooms})</Text><Text style={styles.lineValue}>{formatMoney(quote.roomTotal, true)}</Text></View>
          <View style={styles.line}><Text style={styles.lineLabel}>Thuế và phí</Text><Text style={styles.lineValue}>{formatMoney(quote.fees, true)}</Text></View>
          {quote.discount > 0 && <View style={styles.line}><Text style={styles.lineLabel}>Giảm từ điểm thưởng</Text><Text style={styles.lineValue}>−{formatMoney(quote.discount, true)}</Text></View>}
          <View style={styles.totalLine}><Text style={styles.totalLabel}>Tổng tiền</Text><Text accessibilityLiveRegion="polite" style={styles.totalValue}>{formatMoney(quote.total, true)}</Text></View>
        </View>
      </View>
      <Text style={styles.sectionTitle}>Phương thức thanh toán</Text>
      {METHODS.map((method) => { const selected = paymentMethod === method.id; const Icon = method.icon; return <Pressable key={method.id} style={[styles.method, selected && styles.methodSelected]} onPress={() => setPaymentMethod(method.id)} accessibilityRole="radio" accessibilityLabel={method.title} accessibilityState={{ checked: selected }} aria-checked={selected}><Icon size={24} color={COLORS.primary} /><View style={styles.methodCopy}><Text style={styles.methodTitle}>{method.title}</Text><Text style={styles.methodSubtitle}>{method.subtitle}</Text></View><View style={[styles.radio, selected && styles.radioSelected]} /></Pressable>; })}
      <View style={styles.rewardsCard}><Gift size={20} color={COLORS.primary} /><View style={styles.rewardsCopy}><Text style={styles.rewardsTitle}>Sử dụng điểm thưởng</Text><Text style={styles.rewardsHint}>{points >= 2500 ? "Dùng 2.500 điểm để giảm 250.000 ₫" : "Bạn cần 2.500 điểm để sử dụng"}</Text></View><Pressable disabled={points < 2500} hitSlop={8} onPress={() => patchDraft({ rewardApplied: !draft.rewardApplied })} style={[styles.rewardToggle, { width: 48, height: 44, borderRadius: 14, padding: 3, alignItems: draft.rewardApplied ? 'flex-end' : 'flex-start', justifyContent: 'center', backgroundColor: draft.rewardApplied ? COLORS.actionTeal : COLORS.borderControl }]} accessibilityRole="switch" accessibilityLabel="Sử dụng điểm thưởng" accessibilityState={{ checked: draft.rewardApplied, disabled: points < 2500 }} aria-checked={draft.rewardApplied} aria-disabled={points < 2500}><View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.bgSurface }} /></Pressable></View>
      <Text style={[styles.methodSubtitle, { marginTop: 16 }]}>Bản thử nghiệm · Đơn chỉ lưu trong phiên này. Không có thanh toán thực hoặc email xác nhận.</Text>
    </ScrollView>
    <CheckoutFooter label={paymentMethod === 'PayAtProperty' ? "Thanh toán tại chỗ ở" : "Tổng tiền thử nghiệm"} amount={formatMoney(quote.total, true)} action="Xác nhận đặt phòng" onPress={() => setProcessing(true)} />
  </MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain }, header: { minHeight: SIZES.appBar, paddingHorizontal: SPACING.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, back: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' }, headerTitle: { flexShrink: 1, textAlign: 'center', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 }, stepper: { marginTop: 6 }, content: { paddingHorizontal: SPACING.xl, paddingTop: 22 },
  summaryCard: { padding: 16, gap: 16, borderRadius: RADII.md, backgroundColor: COLORS.bgSurface, ...Platform.select<ViewStyle>({ web: { boxShadow: '0px 4px 6px rgba(0,0,0,0.04)' }, default: SHADOWS.cardSubtle }) }, summaryTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 }, stayRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderMuted }, stayImageWrap: { width: 96, height: 96, backgroundColor: COLORS.bgCard }, stayImage: { width: '100%', height: '100%' }, stayInfo: { flex: 1, minWidth: 140, gap: 6, justifyContent: 'space-between' }, stayDate: { flexDirection: 'row', alignItems: 'center', gap: 4 }, stayDateText: { flexShrink: 1, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 }, priceBreakdown: { gap: 8 }, stayName: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, stayMeta: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 }, lineLabel: { flex: 1, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, lineValue: { flexShrink: 1, textAlign: 'right', color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, totalLine: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: COLORS.borderMuted, paddingTop: 8 }, totalLabel: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 }, totalValue: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 },
  sectionTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28, marginTop: 24, marginBottom: 16 }, method: { minHeight: 74, padding: 17, marginBottom: 8, borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.borderSage, backgroundColor: COLORS.bgSurface, flexDirection: 'row', alignItems: 'center', gap: 16 }, methodSelected: { borderColor: COLORS.primaryActive, backgroundColor: COLORS.bgMain }, methodCopy: { flex: 1, minWidth: 0 }, methodTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, methodSubtitle: { color: COLORS.inkSoft, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, radio: { width: 24, height: 24, borderRadius: RADII.full, borderWidth: 2, borderColor: COLORS.borderSage }, radioSelected: { borderColor: COLORS.primaryActive, backgroundColor: COLORS.primaryActive },
  rewardsCard: { minHeight: 72, marginTop: 24, padding: 16, borderRadius: RADII.xl, backgroundColor: COLORS.bgSurface, flexDirection: 'row', alignItems: 'center', gap: 8, ...SHADOWS.cardSubtle }, rewardsCopy: { flex: 1, gap: 2 }, rewardsTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, rewardsHint: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, rewardToggle: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }, rewardTrack: { width: 40, height: 20, padding: 2, borderRadius: RADII.full, backgroundColor: COLORS.borderLight }, rewardTrackOn: { backgroundColor: COLORS.primaryActive }, rewardThumb: { width: 16, height: 16, borderRadius: RADII.full, backgroundColor: COLORS.bgSurface }, rewardThumbOn: { alignSelf: 'flex-end' },
  footer: { flexShrink: 0, paddingTop: 12, paddingHorizontal: SPACING.xl, borderTopWidth: 1, borderTopColor: COLORS.borderMuted, backgroundColor: COLORS.bgSurface, gap: 12, ...SHADOWS.stickyFooter }, footerPrice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }, footerLabel: { flexShrink: 1, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, footerTotal: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 }, confirmButton: { alignSelf: 'stretch', minHeight: SIZES.button, paddingVertical: 12, paddingHorizontal: 18, borderRadius: RADII.full, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' }, confirmText: { textAlign: 'center', color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  processingCenter: { flex: 1, justifyContent: 'center', padding: SPACING.xl }, processingCard: { minHeight: 260, paddingHorizontal: 28, paddingVertical: 32, borderRadius: 28, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center', gap: 18, ...Platform.select<ViewStyle>({ web: { boxShadow: '0px 10px 28px rgba(8,46,38,0.10)' }, default: { shadowColor: COLORS.textPrimary, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.10, shadowRadius: 14, elevation: 12 } }) }, spinnerCircle: { width: 72, height: 72, borderRadius: RADII.full, backgroundColor: COLORS.bgSecondary, alignItems: 'center', justifyContent: 'center' }, processingTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 22, lineHeight: 30, textAlign: 'center' }, processingText: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' }, processingHint: { width: 230, maxWidth: '100%', color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18, textAlign: 'center', backgroundColor: COLORS.bgSecondary, borderRadius: 15, paddingHorizontal: 12, paddingVertical: 6 },
  failedCenter: { flex: 1, padding: SPACING.xl, justifyContent: 'center' }, failedCard: { padding: 24, borderRadius: RADII.promo, backgroundColor: COLORS.bgSurface, gap: 16 }, failedTitle: { minHeight: 50, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 25 }, failedText: { minHeight: 50, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 }, retryButton: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderRadius: RADII.promo, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' }, retryText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 }, chooseMethodButton: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }, chooseMethodText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
});

export { styles as paymentStyles };
