import { useScreenLayout } from '../ui/useScreenLayout';
import { AppText as Text } from '../ui/AppText';
import { MotionScreen } from '../ui/MotionScreen';
import { StayImage } from '../ui/StayImage';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowRight, BedDouble, CircleCheck, Flame, Ruler, Users } from '../../constants/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { findStay, stayImage } from '../../constants/stayCatalog';
import { useBookingDraft } from '../../state/AppState';
import { availableRoom, formatMoney, quoteBooking, roomCanHost, travelNights, validTravelDates } from '../../utils/frontendState';
import { MissingStay } from '../ui/MissingStay';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { demoRoomOffer } from '../../utils/demoRoomOffer';
import { ComparePricesModal } from './ComparePricesModal';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';

export function RoomSelectionExperience() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { draft, beginBooking } = useBookingDraft();
  const stay = findStay(id || draft.stayId);
  const insets = useSafeAreaInsets();
  const { gutter } = useScreenLayout();
  const { width, fontScale } = useUserWindowDimensions();
  const compact = width <= 340;
  const stackedFooter = compact || fontScale > 1.2;
  const [selectedRoomIndex, setSelectedRoomIndex] = useState(() => stay?.roomTiers?.findIndex((room) => room.id === availableRoom(stay, draft, draft.stayId === stay.id ? draft.tierId : undefined)?.id) ?? -1);
  const [comparing, setComparing] = useState(false);
  const selectedTierId = stay?.roomTiers?.[selectedRoomIndex]?.id ?? '';
  const selectedRoom = stay?.roomTiers?.[selectedRoomIndex];
  const canContinue = !!selectedRoom && roomCanHost(selectedRoom, draft) && validTravelDates(draft.checkIn, draft.checkOut);
  const comparison = demoRoomOffer(selectedRoom?.id, draft);
  const nights = travelNights(draft.checkIn, draft.checkOut);
  const rooms = stay?.roomTiers?.map((tier) => ({ id: tier.id, name: tier.name, price: formatMoney(tier.pricePerNight), guests: `Tối đa ${tier.maxGuests} khách`, size: `${tier.sizeSqm} m²`, bed: tier.bedType, amenities: [tier.includesBreakfast ? "Có bữa sáng" : "Chỉ gồm phòng", 'Wi-Fi'], badge: tier.availableCount <= 3 ? "Còn ít phòng" : "Còn phòng", availability: roomCanHost(tier, draft) ? `Còn ${tier.availableCount} phòng` : "Không đủ chỗ cho nhóm khách này", image: stayImage(stay, tier.id) })) ?? [];
  if (!stay) return <MissingStay />;
  const continueBooking = () => {
    if (!canContinue) return;
    setComparing(false);
    beginBooking(stay.id, selectedTierId);
    router.push('/booking/guest-info' as never);
  };

  return <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
    <View style={styles.header}>
      <Pressable style={styles.back} onPress={() => router.back()} accessibilityLabel="Quay lại" accessibilityRole="button">
        <Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/back.svg')} width={16} nativeFallback={<ArrowLeft size={16} color={COLORS.inkSoft} />} />
      </Pressable>
      <Text style={styles.headerTitle}>StayFinder</Text>
      <View style={styles.back} />
    </View>
    <View style={styles.stepIndicator} accessibilityLabel="Bước 1 trong 4">{[0, 1, 2, 3].map((segment) => <View key={segment} style={[styles.stepSegment, segment === 0 && styles.stepSegmentActive]} />)}</View>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.list, { paddingBottom: 24, paddingHorizontal: gutter }]} showsVerticalScrollIndicator={false}>
      {rooms.map((room, index) => {
        const selected = index === selectedRoomIndex;
        const isSuite = index > 0;

        return <React.Fragment key={room.id}><Pressable
          style={({ pressed }) => [styles.card, isSuite && styles.suiteCard, selected && styles.selectedCard, pressed && styles.cardPressed]}
          disabled={!roomCanHost(stay.roomTiers![index], draft)}
          onPress={() => setSelectedRoomIndex(index)}
          accessibilityRole="radio"
          accessibilityState={{ checked: selected, disabled: !roomCanHost(stay.roomTiers![index], draft) }}
          accessibilityLabel={room.name + ', ' + room.price + ' mỗi đêm'}
          aria-checked={selected} aria-disabled={!roomCanHost(stay.roomTiers![index], draft)}
        >
          <View style={styles.imageWrap}>
            <StayImage source={room.image} style={styles.image} accessibilityLabel={room.name} />
            <View style={[styles.badge, room.badge === "Còn ít phòng" ? styles.limitedBadge : styles.availableBadge]}>
              {room.badge === "Còn ít phòng"
                ? <Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/high-demand.svg')} width={9.3333} height={11.0833} nativeFallback={<Flame size={11} color={COLORS.onPrimary} />} />
                : <Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/available.svg')} width={11.6667} height={11.6667} nativeFallback={<CircleCheck size={12} color={COLORS.onPrimary} />} />}
              <Text style={styles.badgeText}>{room.badge}</Text>
            </View>
          </View>
          <View style={styles.cardBody}>
            <View style={styles.titleRow}>
              <Text style={[styles.roomTitle, compact && styles.compactRoomTitle]}>{room.name}</Text>
              <View style={styles.priceColumn}><Text style={styles.cardPrice}>{room.price}</Text><Text style={styles.night}>/ đêm</Text></View>
            </View>
            <View style={styles.specRow}>
              <View style={styles.spec}><Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/guests.svg')} width={12} nativeFallback={<Users size={16} color={COLORS.inkSoft} />} /><Text style={styles.specText}>{room.guests}</Text></View>
              <View style={styles.spec}><Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/size.svg')} width={12.7631} nativeFallback={<Ruler size={16} color={COLORS.inkSoft} />} /><Text style={styles.specText}>{room.size}</Text></View>
              <View style={styles.spec}><Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/bed.svg')} width={15} height={10.5} nativeFallback={<BedDouble size={16} color={COLORS.inkSoft} />} /><Text style={styles.specText} >{room.bed}</Text></View>
            </View>
            <View style={styles.amenities}>{room.amenities.map((amenity) => <View key={amenity} style={styles.chip}><Text style={styles.chipText}>{amenity}</Text></View>)}</View>
            <View style={styles.cardFooter}>
              <View style={styles.availability}>
                {room.badge === "Còn ít phòng"
                  ? <Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/rooms-left.svg')} width={14.6667} height={12.6667} nativeFallback={<Flame size={15} color={COLORS.errorDark} />} />
                  : <Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/instant-confirmation.svg')} width={10.6667} height={13.3333} nativeFallback={<CircleCheck size={15} color={COLORS.primary} />} />}
                <Text style={[styles.roomsLeft, room.badge === "Còn phòng" && styles.instantConfirmation]}>{room.availability}</Text>
              </View>
              <View style={[styles.selectButton, selected && styles.selectButtonActive]}><Text style={[styles.selectText, selected && styles.selectTextActive]}>{selected ? "Đã chọn" : "Chọn phòng"}</Text></View>
            </View>
          </View>
        </Pressable>
          {selected && canContinue && <CompareSelectedRoom onPress={() => setComparing(true)} roomName={room.name} />}
        </React.Fragment>;
      })}
    </ScrollView>
    <View style={[styles.footer, stackedFooter && styles.stackedFooter, { paddingBottom: Math.max(16, insets.bottom), paddingHorizontal: gutter }]}>
      <View style={[styles.footerPriceWrap, stackedFooter && styles.stackedFooterPrice]}><Text style={styles.footerLabel}>Tổng cho {nights} đêm · {draft.rooms} phòng</Text><Text style={styles.footerPrice}>{canContinue ? formatMoney(quoteBooking(stay, { ...draft, tierId: selectedTierId }, 0).roomTotal, true) : "Không còn phòng phù hợp"}</Text></View>
      <Pressable disabled={!canContinue} accessibilityState={{ disabled: !canContinue }} style={[styles.continueButton, stackedFooter && styles.stackedContinue, !canContinue && { opacity: 0.45 }]} onPress={continueBooking} accessibilityLabel="Tiếp tục nhập thông tin khách" accessibilityRole="button" aria-disabled={!canContinue}>
        <Text style={styles.continueText}>Tiếp tục</Text>
        <Se121SharedAsset source={require('../../assets/figma/se121-parity/room-selection/continue.svg')} width={12.4999} nativeFallback={<ArrowRight size={18} color={COLORS.onPrimary} />} />
      </Pressable>
    </View>
    <ComparePricesModal visible={comparing} onClose={() => setComparing(false)} roomName={selectedRoom?.name ?? stay.title}
      search={canContinue ? comparison.search : null} unavailableReason={comparison.unavailableReason}
      onContinueBooking={canContinue ? continueBooking : undefined} />
  </MotionScreen>;
}

export function CompareSelectedRoom({ roomName, onPress }: { roomName: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="So sánh giá" accessibilityHint={roomName} onPress={onPress} style={styles.compare}>
    <View style={styles.compareCopy}><Text style={styles.compareTitle}>So sánh giá</Text><Text style={styles.specText}>{roomName}</Text></View>
    <ArrowRight size={18} color={COLORS.primary} />
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  header: { minHeight: SIZES.appBar, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flexShrink: 1, textAlign: 'center', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 },
  stepIndicator: { height: 24, marginTop: 6, paddingHorizontal: SPACING.xl, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  stepSegment: { flex: 1, height: 4, borderRadius: RADII.full, backgroundColor: COLORS.borderMuted },
  stepSegmentActive: { backgroundColor: COLORS.primary },
  list: { paddingHorizontal: SPACING.xl, paddingTop: 20, gap: 16 },
  card: { borderRadius: RADII.md, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: COLORS.bgSurface,  },
  suiteCard: { borderColor: COLORS.borderLight, backgroundColor: COLORS.primaryContainer },
  selectedCard: { borderColor: COLORS.actionTeal },
  cardPressed: { opacity: 0.92 },
  imageWrap: { height: 192, backgroundColor: COLORS.bgCard, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: 16, left: 16, maxWidth: '90%', minHeight: 24, paddingVertical: 4, paddingHorizontal: 12, borderRadius: RADII.full, flexDirection: 'row', alignItems: 'center', gap: 4, ...SHADOWS.cardSubtle },
  limitedBadge: { backgroundColor: COLORS.accentOrange },
  availableBadge: { backgroundColor: COLORS.primaryActive },
  badgeText: { flexShrink: 1, color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  cardBody: { padding: 16, gap: 12, justifyContent: 'space-between' },
  titleRow: { gap: 8, alignItems: 'flex-start' },
  roomTitle: { flexShrink: 1, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  compactRoomTitle: { fontSize: 18, lineHeight: 24 },
  priceColumn: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 4 },
  cardPrice: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 },
  night: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  specRow: { marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  spec: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', flexShrink: 1 },
  specText: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  amenities: { minHeight: 36, marginTop: 8, paddingTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chip: { minHeight: 26, maxWidth: '100%', paddingHorizontal: 13, paddingVertical: 5, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADII.full, justifyContent: 'center' },
  chipText: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  cardFooter: { minHeight: 48, gap: 8, flexWrap: 'wrap', marginTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  availability: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  roomsLeft: { flexShrink: 1, color: COLORS.errorDark, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  instantConfirmation: { color: COLORS.primary },
  selectButton: { maxWidth: '100%', minHeight: 48, paddingVertical: 10, minWidth: 92, paddingHorizontal: 24, borderWidth: 1, borderColor: COLORS.primaryActive, borderRadius: RADII.full, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center' },
  selectButtonActive: { minWidth: 112, paddingHorizontal: 25, backgroundColor: COLORS.primaryActive },
  selectText: { textAlign: 'center', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  selectTextActive: { color: COLORS.onPrimary },
  compare: { minHeight: 66, padding: 14, borderWidth: 1, borderColor: COLORS.borderTealSoft, backgroundColor: COLORS.surfaceMint,
    borderRadius: RADII.lg, flexDirection: 'row', alignItems: 'center', gap: 12 },
  compareCopy: { flex: 1, minWidth: 0, gap: 3 },
  compareTitle: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 16 },
  footer: { flexShrink: 0, minHeight: 84, paddingTop: 17, paddingHorizontal: SPACING.xl, backgroundColor: COLORS.bgSurface, borderTopWidth: 1, borderTopColor: COLORS.borderLight, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,  },
  stackedFooter: { flexDirection: 'column', alignItems: 'stretch' },
  stackedFooterPrice: { flex: 0 },
  stackedContinue: { maxWidth: '100%', alignSelf: 'stretch' },
  footerPriceWrap: { flex: 1, minWidth: 0 },
  footerLabel: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  footerPrice: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 24 },
  continueButton: { minHeight: 52, maxWidth: '50%', paddingVertical: 12, paddingHorizontal: 16, borderRadius: RADII.md, backgroundColor: COLORS.primaryActive, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  continueText: { flexShrink: 1, textAlign: 'center', color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
});

export const selectionStyles = styles;
