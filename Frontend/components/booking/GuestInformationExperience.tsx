import { MotionScreen } from '../ui/MotionScreen';
import { StayImage } from '../ui/StayImage';
import { findStay, stayImage } from '../../constants/stayCatalog';
import { useBookingDraft } from '../../state/AppState';
import { formatDateRange, roomCanHost, travelNights, validTravelDates } from '../../utils/frontendState';
import { validateGuest } from '../../utils/guestValidation';
import { MissingStay } from '../ui/MissingStay';
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInputProps, View, ViewStyle } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { router } from 'expo-router';
import { ArrowLeft, BedDouble, CalendarDays, Mail, Phone, User } from '../../constants/icons';
import { useScreenLayout } from '../ui/useScreenLayout';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { StepIndicator } from '../ui/StepIndicator';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';

type GuestFieldProps = TextInputProps & { label: string; error?: string; helper?: string; icon: React.ReactNode; emailField?: boolean };

const GuestField = React.forwardRef<React.ElementRef<typeof TextInput>, GuestFieldProps>(function GuestField(
  { label, error, helper, icon, emailField: _emailField, ...props }, ref,
) {
  return <Input ref={ref} {...props} label={label} accessibilityLabel={label} error={error} helperText={helper} leftIcon={icon} />;
});

export function GuestInformationExperience() {
  const { insets, gutter, compact } = useScreenLayout();
  const nameRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const emailRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const phoneRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const requestRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const { draft, patchDraft } = useBookingDraft();
  const stay = findStay(draft.stayId);
  const tier = stay?.roomTiers?.find((room) => room.id === draft.tierId);
  const [name, setName] = useState(draft.name);
  const [email, setEmail] = useState(draft.email);
  const [phone, setPhone] = useState(draft.phone);
  const [request, setRequest] = useState(draft.request);
  const [attempted, setAttempted] = useState(false);
  const errors = validateGuest(name, email, phone);
  const valid = !errors.name && !errors.email && !errors.phone;
  const continueToPayment = () => {
    if (!valid) { setAttempted(true); (errors.name ? nameRef : errors.email ? emailRef : phoneRef).current?.focus(); return; }
    patchDraft({ name: name.trim(), email: email.trim(), phone: phone.trim(), request: request.trim() });
    router.push('/booking/checkout' as never);
  };

  const footer = <View style={[styles.footer, { paddingHorizontal: compact ? 0 : gutter, paddingBottom: Math.max(12, insets.bottom) }]}>
      <Button title="Tiếp tục thanh toán" fullWidth onPress={continueToPayment} disabled={attempted && !valid} />
    </View>;

  if (!stay || !tier || !roomCanHost(tier, draft) || !validTravelDates(draft.checkIn, draft.checkOut)) return <MissingStay message="Chọn phòng và ngày ở hợp lệ trước." />;
  return <MotionScreen style={{ flex: 1 }}><KeyboardAvoidingView style={[styles.screen, { paddingLeft: insets.left, paddingRight: insets.right }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}>
    <View style={{ paddingTop: insets.top }}><View style={styles.header}><Pressable style={styles.back} onPress={() => router.back()} accessibilityLabel="Quay lại" accessibilityRole="button"><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/guest-back.svg')} width={16} nativeFallback={<ArrowLeft size={16} color={COLORS.primary} />} /></Pressable><Text style={styles.headerTitle}>StayFinder</Text><View style={styles.back} /></View></View>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: 24 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={[styles.stepper, { marginHorizontal: -gutter }]}><StepIndicator currentStep={2} /></View>
      <Text style={styles.stepLabel}>Bước 2/4 · Thông tin khách</Text>
      <View style={[styles.summary, compact && { flexDirection: 'column', alignItems: 'flex-start' }]}><View style={styles.summaryImageWrap}><StayImage source={stayImage(stay, draft.tierId)} style={styles.summaryImage} /></View><View style={styles.summaryContent}><Text style={styles.stayTitle} numberOfLines={2}>{stay.title}</Text><View style={styles.summaryDate}><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/guest-bed.svg')} width={12.6666} height={8.33326} nativeFallback={<BedDouble size={13} color={COLORS.inkSoft} />} /><Text style={styles.summaryLine}>{tier.name}</Text></View><View style={styles.summaryDate}><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/guest-calendar.svg')} width={11.3333} height={12.7435} nativeFallback={<CalendarDays size={13} color={COLORS.inkSoft} />} /><Text style={styles.summaryLine}>{formatDateRange(draft.checkIn, draft.checkOut)} · {travelNights(draft.checkIn, draft.checkOut)} đêm · {draft.rooms} phòng</Text></View></View></View>
      <Text style={styles.heading}>Thông tin khách nhận phòng</Text>
      <GuestField ref={nameRef} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} label="Họ và tên" value={name} onChangeText={setName} placeholder="Họ và tên" autoComplete="name" icon={<Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/guest-name.svg')} width={12.4999} height={12.1794} nativeFallback={<User size={13} color={COLORS.borderSage} />} />} error={attempted ? errors.name : undefined} />
      <GuestField ref={emailRef} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => phoneRef.current?.focus()} label="Địa chỉ email" emailField value={email} onChangeText={setEmail} placeholder="Địa chỉ email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" icon={<Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/guest-mail.svg')} width={15.8333} height={12.4999} nativeFallback={<Mail size={16} color={COLORS.borderSage} />} />} error={attempted ? errors.email : undefined} helper="Chỉ sử dụng trong phiên thử nghiệm này." />
      <GuestField ref={phoneRef} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => requestRef.current?.focus()} label="Số điện thoại" value={phone} onChangeText={setPhone} placeholder="Số điện thoại" keyboardType="phone-pad" autoComplete="tel" icon={<Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/guest-phone.svg')} width={14.1666} height={14.1666} nativeFallback={<Phone size={14} color={COLORS.borderSage} />} />} error={attempted ? errors.phone : undefined} />
      <View style={styles.requestHeader}><Text style={styles.fieldLabel}>Yêu cầu thêm</Text><Text style={styles.optional}>Không bắt buộc</Text></View>
      <TextInput ref={requestRef} accessibilityLabel="Yêu cầu thêm" value={request} onChangeText={setRequest} multiline placeholder="Ví dụ: nhận phòng sớm, yêu cầu về bữa ăn…" placeholderTextColor={COLORS.textPlaceholder} style={styles.requestInput} />
      {compact && footer}
    </ScrollView>
    {!compact && footer}
  </KeyboardAvoidingView></MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  header: { minHeight: SIZES.appBar, paddingHorizontal: SPACING.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, back: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' }, headerTitle: { flexShrink: 1, textAlign: 'center', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 },
  content: { paddingHorizontal: SPACING.xl, paddingTop: 6 }, stepper: { marginHorizontal: -SPACING.xl, marginBottom: 22 }, stepLabel: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16, letterSpacing: 0.6 },
  summary: { minHeight: 112, marginTop: 24, padding: 16, borderRadius: RADII.md, flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: COLORS.bgSurface, ...Platform.select<ViewStyle>({ web: { boxShadow: '0px 4px 6px rgba(0,0,0,0.04)' }, default: SHADOWS.cardSubtle }) }, summaryImageWrap: { width: 80, height: 80, borderRadius: RADII.xl, backgroundColor: COLORS.bgCard, overflow: 'hidden' }, summaryImage: { width: '100%', height: '100%' }, summaryContent: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 5 }, stayTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 }, summaryLine: { flexShrink: 1, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 }, summaryDate: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heading: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24, marginTop: 24, marginBottom: 16 }, field: { marginBottom: 16, gap: 4 }, fieldBox: { minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: COLORS.bgSurface, flexDirection: 'row', alignItems: 'center', paddingLeft: 11, paddingRight: 16 }, emailFieldBox: { borderColor: COLORS.borderControl }, fieldIcon: { width: 29, alignItems: 'flex-start', justifyContent: 'center' }, fieldInput: { flex: 1, minWidth: 0, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, paddingVertical: 12, paddingHorizontal: 0 }, fieldHelper: { minHeight: 20, paddingTop: 4, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 }, fieldError: { borderWidth: 1.5, borderColor: COLORS.validation }, fieldErrorText: { color: COLORS.validation },
  requestHeader: { flexWrap: 'wrap', gap: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 4 }, fieldLabel: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, optional: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 16 }, requestInput: { borderRadius: 12, minHeight: 106, paddingHorizontal: 17, paddingTop: 17, paddingBottom: 17, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: COLORS.bgSurface, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' },
  footer: { flexShrink: 0, minHeight: 80, paddingHorizontal: SPACING.xl, paddingTop: 12, backgroundColor: COLORS.bgSurface, borderTopWidth: 1, borderTopColor: COLORS.borderMuted, ...SHADOWS.stickyFooter }, continueButton: { minHeight: SIZES.button, paddingVertical: 12, paddingHorizontal: 16, borderRadius: RADII.full, backgroundColor: COLORS.actionTeal, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, disabledButton: { backgroundColor: COLORS.bgSecondary }, continueText: { flexShrink: 1, textAlign: 'center', color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 }, disabledText: { color: COLORS.inkSubtle },
});
