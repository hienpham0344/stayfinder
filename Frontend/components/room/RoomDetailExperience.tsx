import { useScreenLayout } from '../ui/useScreenLayout';
import { AppText as Text } from '../ui/AppText';
import { MotionScreen } from '../ui/MotionScreen';
import { useOverlayMotion } from '../ui/useOverlayMotion';
import { StayImage } from '../ui/StayImage';
import React, { useId, useState } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ChevronRight, Heart, MapPin, Star, X } from '../../constants/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { findStay, stayGallery } from '../../constants/stayCatalog';
import { useBookingDraft, useReservations } from '../../state/AppState';
import { availableRoom } from '../../utils/frontendState';
import { demoRoomOffer } from '../../utils/demoRoomOffer';
import { MissingStay } from '../ui/MissingStay';
import { HeartButton } from '../ui/HeartButton';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { ImageCarousel } from './ImageCarousel';
import { AmenityGrid } from './AmenityGrid';
import { PriceFooter } from './PriceFooter';
import { ComparePricesModal } from './ComparePricesModal';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';

const PROPERTY_DETAILS = "Nhận phòng từ 15:00, trả phòng trước 11:00. Xem chính sách hủy của phòng trước khi đặt.";
const REVIEW_BY_STARS: Record<number, { heading: string; text: string }> = {
  1: { heading: 'Avery · 1 sao', text: 'Phòng chưa đáp ứng mong đợi. Nhân viên đã tiếp nhận phản hồi.' },
  2: { heading: 'Noah · 2 sao', text: 'Vị trí thuận tiện, nhưng thời gian nhận phòng lâu hơn dự kiến.' },
  3: { heading: 'Sofia · 3 sao', text: 'Phòng ở thoải mái. Bữa sáng có thể cải thiện thêm.' },
  4: { heading: 'Liam · 4 sao', text: 'Phòng sạch, nhân viên hỗ trợ tốt, vị trí thuận tiện.' },
  5: { heading: 'Maya Chen · 5 sao', text: 'Phòng đẹp, nhận phòng nhanh, nhân viên thân thiện. Chúng tôi sẽ quay lại.' },
};

export function RoomDetailExperience() {
  const gradientId = `property-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { id } = useLocalSearchParams<{ id: string }>();
  const stay = findStay(id);
  const { draft, beginBooking } = useBookingDraft();
  const { bookings } = useReservations();
  const submittedReviews = stay
    ? bookings
        .filter((item) => item.stayId === stay.id && item.review && item.review.comment.trim().length > 0)
        .map((item) => ({
          id: item.id,
          author: item.name?.trim() || 'Khách lưu trú StayFinder',
          rating: item.review!.rating,
          comment: item.review!.comment,
        }))
    : [];
  const totalReviewCount = stay ? stay.reviewCount + submittedReviews.length : 0;
  const effectiveRating = stay
    ? (stay.rating * stay.reviewCount + submittedReviews.reduce((sum, r) => sum + r.rating, 0)) / Math.max(1, totalReviewCount)
    : 0;
  const availableTier = stay ? availableRoom(stay, draft, draft.stayId === stay.id ? draft.tierId : undefined) : undefined;
  const comparison = demoRoomOffer(availableTier?.id, draft);
  const propertyImages = stay ? stayGallery(stay) : [];
  const insets = useSafeAreaInsets();
  const { gutter } = useScreenLayout();
  const { width } = useUserWindowDimensions();
  const reviewFilterWidth = Math.min(64, (width - 40 - 28) / 5);
  const [expanded, setExpanded] = useState(false);
  const [galleryVisible, setGalleryVisible] = useState(false);
  const [compareVisible, setCompareVisible] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [selectedReviewStars, setSelectedReviewStars] = useState(5);
  const dialogMotion = useOverlayMotion(dialogVisible, { kind: 'dialog' });

  if (!stay) return <MissingStay />;
  return <MotionScreen style={styles.screen}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.scroll, { paddingBottom: 24 }]} showsVerticalScrollIndicator={false}>
      <View>
        <ImageCarousel key={stay.id} images={propertyImages.map((_, index) => `${stay.id}-${index}`)} imageSources={propertyImages} onOpen={() => setGalleryVisible(true)} />
        <Svg pointerEvents="none" width="100%" height={56 + insets.top} style={styles.heroGradient}><Defs><LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#000" stopOpacity={0.5} /><Stop offset="1" stopColor="#000" stopOpacity={0} /></LinearGradient></Defs><Rect width="100%" height="100%" fill={`url(#${gradientId})`} /></Svg>
        <View style={[styles.heroActions, { top: insets.top + 4 }]}>
          <Pressable style={[styles.roundAction, styles.backAction]} onPress={() => router.canGoBack() ? router.back() : router.replace('/search')} accessibilityRole="button" accessibilityLabel="Quay lại"><Se121SharedAsset source={require('../../assets/figma/exhaust-review-completion/property-back.svg')} width={16} nativeFallback={<ArrowLeft size={16} color={COLORS.photoText} />} /></Pressable>
          <HeartButton stayId={stay.id} style={styles.roundAction} />
        </View>
      </View>
      <View style={[styles.body, { paddingHorizontal: gutter }]}>
        <View style={styles.titleRow}><Text style={styles.title}>{stay.title}</Text><View style={styles.ratingPill}><Se121SharedAsset source={require('../../assets/figma/exhaust-review-completion/property-rating.svg')} width={11.6667} height={11.0833} nativeFallback={<Star size={12} color={COLORS.accentOrange} fill={COLORS.accentOrange} />} /><Text style={styles.ratingText}>{effectiveRating.toFixed(1)}</Text></View></View>
        <Pressable style={styles.locationLine} onPress={() => setDialogVisible(true)} accessibilityRole="button" accessibilityLabel={`${stay.location.city}, ${stay.location.province}`}><Se121SharedAsset source={require('../../assets/figma/exhaust-review-completion/property-location.svg')} width={12} height={15} nativeFallback={<MapPin size={15} color={COLORS.textSecondary} />} /><Text style={styles.locationText}>{stay.location.city}, {stay.location.province}</Text></Pressable>
        <AmenityGrid amenities={stay.amenities} />
        <View style={styles.aboutSection}><Text style={styles.sectionTitle}>Về chỗ ở này</Text><Text style={styles.description}>{stay.description}{expanded ? `\n\n${PROPERTY_DETAILS}` : ''}</Text><Pressable onPress={() => setExpanded(!expanded)} style={styles.readMore} accessibilityRole="button"><Text style={styles.readMoreText}>{expanded ? 'Thu gọn' : 'Xem thêm'}</Text></Pressable></View>
        <View style={styles.locationSection}><Text style={styles.sectionTitle}>Vị trí</Text><Text style={styles.description}>{stay.location.address}</Text></View>
        <View style={styles.reviewsSection}><View style={styles.reviewsSummary}><View style={styles.reviewScore}><Text style={styles.reviewRating}>{effectiveRating.toFixed(1)}</Text><View><View style={styles.reviewStars}>{[1, 2, 3, 4, 5].map((star) => <Star key={star} size={13} color={COLORS.accentOrange} fill={star <= Math.round(effectiveRating) ? COLORS.accentOrange : 'none'} />)}</View><Text style={styles.reviewCount}>({totalReviewCount} đánh giá{submittedReviews.length > 0 ? ` · gồm ${submittedReviews.length} đánh giá bạn vừa gửi` : ' mẫu'})</Text></View></View></View>
          <View style={styles.guestReviews}>
            <Text style={styles.sectionTitle}>Đánh giá của khách</Text>
            {submittedReviews.map((review) => (
              <View key={review.id} style={[styles.reviewCard, { borderColor: COLORS.primary }]}>
                <Text style={[styles.reviewCardText, { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold }]}>
                  {review.author} · {review.rating} sao (Đánh giá của bạn)
                </Text>
                <Text style={styles.reviewCardText}>{review.comment}</Text>
              </View>
            ))}
            <Text style={styles.reviewHint}>Xem đánh giá theo số sao</Text>
            <View style={styles.reviewFilters}>{[1, 2, 3, 4, 5].map((stars) => <Pressable key={stars} style={[styles.reviewFilter, { minWidth: Math.max(48, reviewFilterWidth) }, stars === selectedReviewStars && styles.selectedReviewFilter]} onPress={() => setSelectedReviewStars(stars)} accessibilityRole="button" accessibilityLabel={'Lọc đánh giá ' + stars + ' sao'} accessibilityState={{ selected: stars === selectedReviewStars }} aria-pressed={stars === selectedReviewStars}><Text style={[styles.reviewFilterText, stars === selectedReviewStars && styles.selectedReviewFilterText]}>{stars} ★</Text></Pressable>)}</View>
            <View style={styles.reviewCard}><Text style={styles.reviewCardText}>{REVIEW_BY_STARS[selectedReviewStars].heading}</Text><Text style={styles.reviewCardText}>{REVIEW_BY_STARS[selectedReviewStars].text}</Text></View>
          </View>
        </View>
      </View>
    </ScrollView>
    <PriceFooter pricePerNight={availableTier?.pricePerNight ?? stay.pricePerNight} priceLabel={availableTier ? undefined : "Không còn phòng phù hợp"} onCompare={() => setCompareVisible(true)} />
    <ComparePricesModal visible={compareVisible} onClose={() => setCompareVisible(false)}
      roomName={availableTier?.name ?? stay.title} {...comparison}
      onContinueBooking={() => {
        beginBooking(stay.id, availableTier?.id);
        setCompareVisible(false);
        router.push(`/room/select?id=${stay.id}` as never);
      }} />
    <Modal visible={dialogMotion.presented} transparent animationType="none" onRequestClose={() => setDialogVisible(false)}>
      <View pointerEvents={dialogVisible ? 'auto' : 'none'} style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.contextRoot, dialogMotion.backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDialogVisible(false)} accessibilityLabel="Đóng hộp thoại" accessibilityRole="button" />
        </Animated.View>
        <Animated.View accessibilityViewIsModal style={[styles.contextCard, dialogMotion.panelStyle]}><ScrollView contentContainerStyle={styles.contextContent}>
          <Text style={styles.contextTitle}>Vị trí chỗ ở</Text>
          <Text style={styles.contextDescription}>{stay.location.address}. Đối chiếu địa chỉ với xác nhận đặt phòng trước khi khởi hành.</Text>
          <Pressable style={styles.contextConfirm} onPress={() => setDialogVisible(false)} accessibilityRole="button"><Text style={styles.contextConfirmText}>Xong</Text></Pressable>
        </ScrollView></Animated.View>
      </View>
    </Modal>

    <Modal visible={galleryVisible} animationType={dialogMotion.reduced ? 'none' : 'fade'} onRequestClose={() => setGalleryVisible(false)}>
      <View style={[styles.gallery, { paddingTop: insets.top + 8, paddingBottom: insets.bottom }]}>
        <View style={styles.galleryHeader}><Text style={styles.galleryTitle}>Ảnh chỗ ở</Text><Pressable style={styles.galleryClose} onPress={() => setGalleryVisible(false)} accessibilityLabel="Đóng thư viện ảnh" accessibilityRole="button"><X size={24} color={COLORS.photoText} /></Pressable></View>
        <ScrollView contentContainerStyle={styles.galleryList}>{propertyImages.map((source, index) => <StayImage key={index} source={source} style={styles.galleryImage} resizeMode="cover" />)}</ScrollView>
      </View>
    </Modal>
  </MotionScreen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  scroll: { flexGrow: 1 },
  heroActions: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  heroGradient: { position: 'absolute', top: 0, left: 0 },
  roundAction: { width: 48, height: 48, borderRadius: RADII.full, backgroundColor: COLORS.bgSurface, borderWidth: 1, borderColor: COLORS.borderLight, alignItems: 'center', justifyContent: 'center', shadowColor: '#0A2E26', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.12, shadowRadius: 2.5, elevation: 4 },
  backAction: { width: 48, height: 48, backgroundColor: COLORS.bgSurface, borderWidth: 1, borderColor: COLORS.borderControl, shadowOpacity: 0, elevation: 0 },
  body: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.xxl },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flexShrink: 1, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 34 },
  ratingPill: { minHeight: 28, paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADII.full, backgroundColor: COLORS.bgSecondary, flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingText: { textAlign: 'center', color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  locationLine: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  locationText: { flex: 1, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  aboutSection: { marginTop: SPACING.section, gap: 8 },
  locationSection: { marginTop: SPACING.section, gap: 8 },
  section: { paddingTop: SPACING.section },
  sectionTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  description: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 26 },
  readMore: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  readMoreText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  mapAddress: { color: COLORS.inkSubtle, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18 },
  reviewLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  reviewRating: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 },
  reviewCount: { color: COLORS.inkSoft, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  reviewsSection: { marginTop: SPACING.section, paddingTop: 24, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  reviewsSummary: { flexWrap: 'wrap', gap: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reviewScore: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 8 },
  reviewStars: { flexDirection: 'row', alignItems: 'center' },
  guestReviews: { marginTop: 24, gap: 12 },
  reviewHint: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  reviewFilters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  reviewFilter: { minWidth: 48, minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center' },
  selectedReviewFilter: { backgroundColor: COLORS.primaryActive },
  reviewFilterText: { textAlign: 'center', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  selectedReviewFilterText: { color: COLORS.onPrimary },
  reviewCard: { minHeight: 117, padding: 16, gap: 10, borderRadius: 16, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: COLORS.bgSurface },
  reviewCardText: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  helperText: { color: COLORS.inkSubtle, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: RADII.full },
  hostName: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  compareCard: { minHeight: 80, marginVertical: 16, padding: 16, gap: 12, borderWidth: 1, borderColor: COLORS.borderTealSoft, borderRadius: RADII.lg, backgroundColor: COLORS.surfaceMint, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  compareCopy: { flex: 1, minWidth: 0, gap: 4 },
  compareTitle: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 16 },
  compareSubtitle: { color: COLORS.inkSoft, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12 },
  contextRoot: { flex: 1, padding: 20, justifyContent: 'center', backgroundColor: COLORS.bgSecondary },
  contextCard: { maxHeight: '100%', width: '100%', maxWidth: 440, alignSelf: 'center', borderRadius: 20, backgroundColor: COLORS.bgSurface, overflow: 'hidden' },
  contextContent: { padding: 24, alignItems: 'center', gap: 16 },
  contextTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 24, textAlign: 'center' },
  contextDescription: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  contextConfirm: { alignSelf: 'stretch', minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  contextConfirmText: { textAlign: 'center', color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  contextCancel: { alignSelf: 'stretch', minHeight: 48, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  contextCancelText: { textAlign: 'center', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  toastRoot: { flex: 1, backgroundColor: COLORS.bgSecondary, justifyContent: 'flex-end', paddingHorizontal: 20, paddingBottom: 92 },
  toastCard: { minHeight: 52, paddingVertical: 12, borderRadius: 16, paddingHorizontal: 20, justifyContent: 'center', backgroundColor: COLORS.bgSecondary },
  toastText: { color: COLORS.photoText, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  gallery: { flex: 1, backgroundColor: COLORS.overlayBlack },
  galleryHeader: { minHeight: 56, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  galleryTitle: { flex: 1, color: COLORS.photoText, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20 },
  galleryClose: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' },
  galleryList: { gap: 8, padding: 8 },
  galleryImage: { width: '100%', height: 220, borderRadius: RADII.md },
});

export { styles as detailStyles };
