import { MotionScreen } from '../ui/MotionScreen';
import { useOverlayMotion } from '../ui/useOverlayMotion';
import { useReservations } from '../../state/AppState';
import { StayImage } from '../ui/StayImage';
import { findStay, stayImage } from '../../constants/stayCatalog';
import { formatDateRange, formatMoney, parseTravelDate } from '../../utils/frontendState';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, CalendarDays, Heart, MapPin, Star } from '../../constants/icons';
import { COLORS, RADII, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';
import { useScreenLayout } from '../ui/useScreenLayout';

export type BookingTab = 'upcoming' | 'completed' | 'cancelled';
type Tab = BookingTab;
type Booking = { id: string; title: string; location: string; checkIn: string; checkOut?: string; image: import('react-native').ImageSourcePropType; stayId: string; tierName: string; nights: number; total: number; review?: { rating: number; comment: string } };
const TABS: { key: Tab; label: string }[] = [
  { key: 'upcoming', label: "Sắp tới" }, { key: 'completed', label: "Đã hoàn thành" }, { key: 'cancelled', label: "Đã hủy" },
];
const EMPTY_COPY: Record<Tab, string> = {
  upcoming: "Bạn chưa có chuyến đi sắp tới. Tìm chỗ ở để bắt đầu đặt phòng.",
  completed: "Các chuyến đi đã hoàn thành sẽ xuất hiện ở đây.",
  cancelled: "Các đơn đã hủy sẽ xuất hiện ở đây.",
};


export function BookingsHeader({ title, subtitle, tab, setTab, tabs }: {
  title: string; subtitle?: string; tab: BookingTab; setTab: (tab: BookingTab) => void;
  tabs: { key: BookingTab; label: string }[];
}) {
  const { compact } = useScreenLayout();
  return <>
    <View style={styles.header}><Pressable style={styles.iconButton} onPress={() => router.replace('/')} accessibilityLabel="Về trang chủ" accessibilityRole="button"><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/bookings-back.svg')} width={16} nativeFallback={<ArrowLeft size={16} color={COLORS.inkSoft} />} /></Pressable><Text style={styles.brand}>StayFinder</Text><Pressable style={styles.iconButton} onPress={() => router.push('/(tabs)/wishlist')} accessibilityLabel="Mở danh sách yêu thích" accessibilityRole="button"><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/bookings-heart.svg')} width={20} height={18.35} nativeFallback={<Heart size={20} color={COLORS.inkSoft} />} /></Pressable></View>
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
    <View style={styles.tabs}>{tabs.map((item) => <Pressable key={item.key} onPress={() => setTab(item.key)} hitSlop={{ top: 3, bottom: 3 }} style={[styles.tab, compact && styles.compactTab]} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: tab === item.key }} aria-selected={tab === item.key}><Text style={[styles.tabText, compact && styles.compactTabText, tab === item.key && styles.activeTabText]}>{item.label}</Text>{tab === item.key && <View style={styles.tabUnderline} />}</Pressable>)}</View>
  </>;
}

export function MyBookingsExperience() {
  const { mockState } = useLocalSearchParams<{ mockState?: string }>();
  const { insets, gutter } = useScreenLayout();
  const { bookings, cancelReservation, saveReview } = useReservations();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [dialog, setDialog] = useState<{ type: 'cancel' | 'review'; booking: Booking } | null>(null);
  const dialogMotion = useOverlayMotion(dialog !== null, { kind: 'dialog' });
  const lastDialog = useRef(dialog);
  if (dialog) lastDialog.current = dialog;
  const shownDialog = dialog ?? lastDialog.current;
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [reviewAttempted, setReviewAttempted] = useState(false);
  const [emptyUpcoming, setEmptyUpcoming] = useState(false);
  useEffect(() => setEmptyUpcoming(mockState === 'empty-upcoming'), [mockState]);
  const openReview = (booking: Booking) => { setRating(booking.review?.rating ?? 0); setComment(booking.review?.comment ?? ''); setReviewAttempted(false); setDialog({ type: 'review', booking }); };
  const submitReview = () => {
    if (!dialog || rating === 0 || !comment.trim()) { setReviewAttempted(true); return; }
    saveReview(dialog.booking.id, rating, comment);
    setDialog(null);
  };
  const visibleBookings: Booking[] = bookings.filter((item) => item.status === tab && !(tab === 'upcoming' && emptyUpcoming)).flatMap((item) => {
    const stay = findStay(item.stayId); if (!stay) return [];
    const dateFormat = new Intl.DateTimeFormat('vi-VN', { month: 'short', day: 'numeric', year: 'numeric' });
    return [{ id: item.id, stayId: stay.id, title: stay.title, location: `${stay.location.city}, ${stay.location.province}`, checkIn: dateFormat.format(parseTravelDate(item.checkIn)!), checkOut: dateFormat.format(parseTravelDate(item.checkOut)!), image: stayImage(stay, item.tierId), tierName: stay.roomTiers?.find((room) => room.id === item.tierId)?.name ?? "Phòng", nights: item.quote.nights, total: item.quote.total, review: item.review }];
  });


  return <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
    <ScrollView contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]} showsVerticalScrollIndicator={false}>
    <BookingsHeader title="Đơn đặt phòng" subtitle="Theo dõi và quản lý các chuyến đi của bạn." tab={tab} setTab={setTab} tabs={TABS} />

      {!visibleBookings.length ? <View style={styles.empty}><View style={styles.emptyIcon}><CalendarDays size={28} color={COLORS.primary} strokeWidth={1.5} /></View><Text style={styles.emptyTitle}>{tab === 'upcoming' ? 'Chưa có chuyến đi sắp tới' : tab === 'completed' ? 'Chưa có chuyến đi hoàn thành' : 'Chưa có đơn đã hủy'}</Text><Text style={styles.emptyText}>{EMPTY_COPY[tab]}</Text><Pressable style={styles.emptyAction} onPress={() => router.replace('/(tabs)/search')} accessibilityRole="button"><Text style={styles.emptyActionText}>Tìm chỗ ở</Text></Pressable></View> : visibleBookings.map((booking) => <View key={booking.id} style={[styles.card]}>
          <View style={styles.cardImageWrap}>
            <StayImage source={booking.image} style={styles.cardImage} accessibilityLabel={`${booking.title}, ${booking.tierName}`} />
          </View>
          <View style={styles.cardBody}><View style={styles.cardTitleRow}><Text style={[styles.stayTitle, tab === 'completed' && styles.completedTitle, tab === 'cancelled' && styles.cancelledTitle]} numberOfLines={2}>{booking.title}</Text><View style={[styles.status, tab === 'completed' && styles.completedStatus, tab === 'cancelled' && styles.cancelledStatus]}><Text style={[styles.statusText, tab === 'completed' && styles.completedStatusText, tab === 'cancelled' && styles.cancelledText]}>{TABS.find((item) => item.key === tab)?.label}</Text></View></View>
          <View style={styles.location}><Se121SharedAsset source={require('../../assets/figma/se121-parity/home/location-pin.svg')} width={10.667} height={13.333} nativeFallback={<MapPin size={14} color={COLORS.textMuted} />} /><Text style={styles.locationText}>{booking.location}</Text></View>
          <View style={styles.dates}><View style={styles.dateCell}><Text style={styles.dateLabel}>{tab === 'cancelled' ? "Ngày nhận phòng ban đầu" : "Nhận phòng"}</Text><Text style={[styles.dateValue, tab === 'cancelled' && styles.cancelledDateValue]}>{booking.checkIn}</Text></View>{tab !== 'cancelled' && <View style={styles.dateCell}><Text style={styles.dateLabel}>Trả phòng</Text><Text style={styles.dateValue}>{booking.checkOut}</Text></View>}</View>
          <View style={styles.reservationSummary}><Text style={styles.roomName}>{booking.tierName} · {booking.nights} đêm</Text><Text style={styles.bookingTotal}>{formatMoney(booking.total, true)}</Text></View>
          <View style={styles.cardFooter}>{tab === 'upcoming' ? <Pressable style={styles.action} onPress={() => setDialog({ type: 'cancel', booking })} accessibilityRole="button"><Text style={styles.actionText}>Quản lý đơn</Text></Pressable> : tab === 'completed' ? <Pressable style={styles.reviewAction} onPress={() => openReview(booking)} accessibilityRole="button"><Text style={styles.reviewActionText}>{booking.review ? "Sửa đánh giá" : 'Viết đánh giá'}</Text></Pressable> : <Pressable style={styles.rebookAction} onPress={() => router.push(`/room/${booking.stayId}` as never)} accessibilityRole="button"><Text style={styles.rebookActionText}>Đặt lại</Text></Pressable>}</View>
          </View>
        </View>)}
    </ScrollView>
    <Modal visible={dialogMotion.presented} transparent animationType="none" onRequestClose={() => setDialog(null)}>
      <KeyboardAvoidingView style={[styles.modalBackdrop, { paddingTop: insets.top, paddingBottom: insets.bottom }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dialogScrim, dialogMotion.backdropStyle]} />
        <ScrollView pointerEvents={dialog ? 'auto' : 'none'} contentContainerStyle={styles.modalCenter} keyboardShouldPersistTaps="handled"><Animated.View style={[styles.modalCard, shownDialog?.type === 'cancel' ? styles.cancelCard : styles.reviewCard, dialogMotion.panelStyle]}>
          {shownDialog?.type === 'cancel' && <><Text style={styles.cancelTitle}>Hủy đơn đặt phòng?</Text><Text style={styles.cancelDescription}>Kiểm tra chính sách hủy của chỗ ở trước khi xác nhận hủy đơn này.</Text><View style={styles.cancelInfo}><Text style={styles.cancelInfoLabel}>Phòng</Text><Text style={styles.cancelInfoValue}>{shownDialog.booking.tierName} · {shownDialog.booking.nights} đêm</Text></View><View style={styles.cancelInfo}><Text style={styles.cancelInfoLabel}>Ngày lưu trú</Text><Text style={styles.cancelInfoValue}>{shownDialog.booking.checkIn} – {shownDialog.booking.checkOut}</Text></View><Pressable style={styles.dangerButton} onPress={() => { cancelReservation(shownDialog.booking.id); setDialog(null); setTab('cancelled'); }} accessibilityRole="button"><Text style={styles.dangerText}>Xác nhận hủy đơn</Text></Pressable><Pressable style={styles.dialogCancelButton} onPress={() => setDialog(null)} accessibilityRole="button"><Text style={styles.dialogCancelText}>Đóng</Text></Pressable></>}
          {shownDialog?.type === 'review' && <><Text style={styles.reviewTitle}>Đánh giá {shownDialog.booking.title}</Text><Text style={styles.reviewDescription}>Chia sẻ trải nghiệm của bạn tại chỗ ở này.</Text><View style={styles.ratingBlock}><View style={styles.ratingHeader}><Text style={styles.reviewFieldLabel}>Số sao</Text><Text style={styles.ratingHint}>Chọn số sao để đánh giá</Text></View><View style={styles.stars}>{[1, 2, 3, 4, 5].map((value) => <Pressable key={value} onPress={() => setRating(value)} hitSlop={4} style={styles.starButton} accessibilityLabel={`${value} sao`} accessibilityRole="radio" accessibilityState={{ checked: value === rating }} aria-checked={value === rating}><Star size={28} color={COLORS.starGold} fill={value <= rating ? COLORS.starGold : 'none'} /></Pressable>)}</View></View>{reviewAttempted && rating === 0 && <Text style={styles.error}>Vui lòng chọn số sao.</Text>}<View style={styles.commentField}><Text style={[styles.reviewFieldLabel, styles.commentLabel]}>Nhận xét</Text><TextInput value={comment} onChangeText={setComment} multiline placeholder="Chỗ ở và dịch vụ có đáp ứng mong đợi của bạn không?" placeholderTextColor={COLORS.textSecondary} style={styles.commentInput} /></View>{reviewAttempted && !comment.trim() && <Text style={styles.error}>Vui lòng nhập nhận xét.</Text>}<Pressable style={styles.submitButton} onPress={submitReview} accessibilityRole="button"><Text style={styles.submitText}>Gửi đánh giá</Text></Pressable><Pressable style={styles.dialogCancelButton} onPress={() => setDialog(null)} accessibilityRole="button"><Text style={[styles.dialogCancelText, styles.reviewCancelText]}>Đóng</Text></Pressable></>}
        </Animated.View></ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  </MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  header: { minHeight: SIZES.appBar, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 0, backgroundColor: COLORS.bgMain },
  iconButton: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' },
  brand: { flexShrink: 1, textAlign: 'center', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 },
  title: { marginHorizontal: 0, marginTop: 12, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 34, letterSpacing: -0.8 },
  subtitle: { marginHorizontal: 0, marginTop: 2, color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 20 },
  tabs: { minHeight: 48, marginTop: 16, marginBottom: 20, paddingHorizontal: 0, flexDirection: 'row', alignItems: 'stretch', gap: 8, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  tab: { minHeight: 48, paddingVertical: 10, flex: 1, minWidth: 0, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  tabUnderline: { position: 'absolute', bottom: -1, left: '25%', right: '25%', height: 2, backgroundColor: COLORS.actionTeal },
  compactTab: { paddingHorizontal: 2 },
  tabText: { flexShrink: 1, maxWidth: '100%', textAlign: 'center', color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 13, lineHeight: 20 },
  compactTabText: { fontSize: 12, lineHeight: 16 },
  activeTabText: { color: COLORS.actionTeal, fontFamily: TYPOGRAPHY.families.semibold },
  list: { paddingHorizontal: SPACING.xl, paddingTop: 20, paddingBottom: 24, flexGrow: 1 },
  card: { borderRadius: RADII.promo, overflow: 'hidden', marginBottom: 16, padding: 14, backgroundColor: COLORS.bgCard },
  cardImageWrap: { height: 128, overflow: 'hidden', backgroundColor: COLORS.bgCard, alignItems: 'center', justifyContent: 'center' },
  cardImage: { position: 'absolute', top: '-17.69%', width: '100%', height: '135.38%' },
  cardBody: { paddingTop: 16 },
  reservationSummary: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: COLORS.borderLight, gap: 6 },
  roomName: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 20 },
  bookingTotal: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 22, lineHeight: 30 },
  cardTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 8 },
  stayTitle: { flexGrow: 1, flexBasis: 150, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  completedTitle: { color: COLORS.textSecondary },
  cancelledTitle: { color: COLORS.textMuted, textDecorationLine: 'line-through' },
  status: { minHeight: 24, maxWidth: '100%', paddingVertical: 4, paddingHorizontal: 8, backgroundColor: COLORS.primaryLight, justifyContent: 'center' },
  statusText: { color: COLORS.primaryContainer, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  completedStatus: { backgroundColor: COLORS.borderLight },
  completedStatusText: { color: COLORS.textSecondary },
  cancelledStatus: { minHeight: 26, paddingHorizontal: 9, borderWidth: 1, borderColor: COLORS.error, backgroundColor: COLORS.bgSurface },
  cancelledText: { color: COLORS.error },
  location: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 },
  locationText: { flexShrink: 1, color: COLORS.inkSoft, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  dateCell: { flex: 1, minWidth: 0 },
  dates: { flexDirection: 'row', gap: 16, marginTop: 8 },
  dateLabel: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  dateValue: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  cancelledDateValue: { color: COLORS.textMuted },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  total: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 14 },
  action: { maxWidth: '100%', minHeight: 48, paddingVertical: 12, paddingHorizontal: 24, borderRadius: RADII.full, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  reviewAction: { maxWidth: '100%', minHeight: 46, paddingVertical: 12, paddingHorizontal: 25, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  reviewActionText: { color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  rebookAction: { maxWidth: '100%', minHeight: 48, paddingVertical: 12, paddingHorizontal: 24, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.primary, backgroundColor: COLORS.bgCard, alignItems: 'center', justifyContent: 'center' },
  rebookActionText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  demoNote: { marginTop: 12, color: COLORS.inkSubtle, fontFamily: TYPOGRAPHY.families.regular, fontSize: 11, textAlign: 'center' },
  empty: { minHeight: 320, flexGrow: 1, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  emptyIcon: { width: 62, height: 62, borderRadius: 20, backgroundColor: COLORS.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  emptyTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28, textAlign: 'center' },
  emptyText: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 20, textAlign: 'center', maxWidth: 270, marginTop: 8 },
  emptyAction: { minHeight: 48, paddingVertical: 12, marginTop: 22, paddingHorizontal: 24, borderRadius: RADII.md, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  emptyActionText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  modalBackdrop: { flex: 1 },
  dialogScrim: { backgroundColor: 'rgba(0,0,0,0.6)' },
  modalCenter: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 16 },
  modalCard: { width: '100%', maxWidth: 440, alignSelf: 'center', padding: 16, borderRadius: RADII.promo, backgroundColor: COLORS.bgSurface },
  manageCenter: { justifyContent: 'center' },
  manageCard: { gap: 16 },
  manageTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28, textAlign: 'center' },
  manageDescription: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  manageConfirm: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 24, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  manageConfirmText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  manageCancel: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  manageCancelText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  cancelCard: { gap: 16 },
  cancelTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 24, textAlign: 'center' },
  cancelDescription: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  cancelInfo: { minHeight: 68, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: COLORS.surfaceSage, justifyContent: 'center', gap: 8 },
  cancelInfoLabel: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 16 },
  cancelInfoValue: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  dangerButton: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderRadius: RADII.promo, backgroundColor: COLORS.error, alignItems: 'center', justifyContent: 'center' },
  dangerText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  dialogCancelButton: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  dialogCancelText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  reviewCard: { gap: 14, shadowColor: COLORS.textSecondary, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.12, shadowRadius: 14, boxShadow: '0px 10px 28px 0px rgba(5,31,26,0.12)' },
  reviewCancelText: { fontFamily: TYPOGRAPHY.families.medium },
  reviewTitle: { width: '100%', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28, textAlign: 'center' },
  reviewDescription: { width: '100%', color: COLORS.inkSubtle, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  ratingBlock: { width: '100%', minHeight: 78, paddingVertical: 2, gap: 6 },
  ratingHeader: { minHeight: 18, flexWrap: 'wrap', gap: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reviewFieldLabel: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 18 },
  ratingHint: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 11, lineHeight: 18, textAlign: 'right' },
  commentLabel: { lineHeight: 16 },
  stars: { width: '100%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4 },
  starButton: { flex: 1, minWidth: 48, minHeight: 48, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.starGold, backgroundColor: COLORS.starSurface, alignItems: 'center', justifyContent: 'center' },
  commentField: { width: '100%', minHeight: 104, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: COLORS.surfacePale, gap: 6 },
  commentInput: { minHeight: 60, padding: 0, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' },
  error: { color: COLORS.validation, fontFamily: TYPOGRAPHY.families.regular, fontSize: 11, lineHeight: 16 },
  photosSection: { width: '100%', minHeight: 118, gap: 8 },
  photoButton: { width: 88, height: 88, borderRadius: 14, borderWidth: 1, borderColor: COLORS.borderDark, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden' },
  photoPreviewButton: { backgroundColor: COLORS.bgSurface, borderColor: COLORS.primary },
  photoRow: { height: 88, flexDirection: 'row', alignItems: 'center', gap: 10 },
  addMoreButton: { backgroundColor: COLORS.bgSurface, borderColor: COLORS.borderDark },
  photoAddedText: { color: COLORS.primary },
  photoPreview: { width: '100%', height: '100%' },
  photoText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  modalFootnote: { color: COLORS.inkSubtle, fontFamily: TYPOGRAPHY.families.regular, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  submitButton: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderRadius: RADII.promo, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  submitText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
});

export { styles as bookingStyles };
