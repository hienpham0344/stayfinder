import { useScreenLayout } from '../ui/useScreenLayout';
import { AppText as Text } from '../ui/AppText';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADII, TYPOGRAPHY } from '../../constants/tokens';
import { Sparkles } from '../../constants/icons';
import { canOpenExternalOfferUrl, comparisonUsesHttp, fetchRoomComparison, isNumericalBestValue, parseVndAmount } from '../../services/roomPriceComparison';
import type { ComparisonResponse, ComparisonScenario, MockComparisonRoom, RoomOffer, RoomOfferSearch, SourceResult } from '../../services/roomPriceComparison';
import { travelNights } from '../../utils/frontendState';
import { formatVnd } from '../live/LiveUi';
import { useOverlayMotion } from '../ui/useOverlayMotion';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';

interface ComparePricesModalProps {
  visible: boolean;
  onClose: () => void;
  roomName: string;
  search: RoomOfferSearch | null;
  mockRoom?: MockComparisonRoom;
  unavailableReason?: string;
  checkoutNote?: string;
  onContinueBooking?: () => void;
}

const providers = [
  { id: 'BOOKING_COM', name: 'Booking.com', image: require('../../assets/figma/property-completion/booking-com.jpeg') },
  { id: 'AGODA', name: 'Agoda', image: require('../../assets/figma/property-completion/agoda.jpeg') },
] as const;

const scenarios: { id: ComparisonScenario; label: string }[] = [
  { id: 'bothAvailable', label: 'Cả hai có giá' },
  { id: 'agodaTimeout', label: 'Agoda chưa trả giá' },
];

const mealLabels = {
  ROOM_ONLY: 'Không gồm bữa ăn',
  BREAKFAST_INCLUDED: 'Có bữa sáng',
  HALF_BOARD: 'Gồm 2 bữa mỗi ngày',
  FULL_BOARD: 'Gồm 3 bữa mỗi ngày',
  ALL_INCLUSIVE: 'Trọn gói',
  UNKNOWN: 'Chưa rõ chế độ ăn',
};

const statusLabels = {
  TIMEOUT: 'Chưa nhận được giá',
  SOLD_OUT: 'Hết phòng cho kỳ ở này',
  NOT_MAPPED: 'Chưa đối chiếu được hạng phòng',
  NOT_CONNECTED: 'Chưa kết nối nguồn giá',
  NO_COMPARABLE_RATE: 'Chưa có gói giá phù hợp',
  PROVIDER_ERROR: 'Không thể tải báo giá từ nguồn này',
};

type ComparisonResult = ComparisonResponse['result'];
function savingsAgainst(offer: RoomOffer, alternatives: readonly RoomOffer[]) {
  const policy = offer.cancellationPolicy.trim();
  if (offer.mealPlan === 'UNKNOWN' || !policy || policy === 'Chưa rõ') return 0;
  const matches = alternatives.filter((other) =>
    other.mealPlan === offer.mealPlan && other.cancellationPolicy.trim() === policy);
  if (!matches.length) return 0;
  return Math.min(...matches.map((other) => other.totalStayPrice)) - offer.totalStayPrice;
}

function fallbackDirectSource(search: RoomOfferSearch, mockRoom?: MockComparisonRoom): SourceResult | undefined {
  if (!mockRoom) return undefined;
  const unitPrice = parseVndAmount(mockRoom.price);
  const nights = travelNights(search.checkIn, search.checkOut);
  if (unitPrice === null || nights < 1) return undefined;
  if (Number.isInteger(mockRoom.capacity) && mockRoom.capacity > 0 && search.adults > mockRoom.capacity) {
    return { status: 'NO_COMPARABLE_RATE', offers: [] };
  }
  return {
    status: 'AVAILABLE',
    offers: [{
      totalStayPrice: mockRoom.stayTotal ?? unitPrice * nights,
      mealPlan: 'ROOM_ONLY',
      cancellationPolicy: 'Đặt trực tiếp trên StayFinder',
      quotedAt: new Date().toISOString(),
      bookingUrl: '',
      bestValue: false,
      pricePerNight: unitPrice,
      taxesAndFees: 0,
    }],
  };
}

function QuoteResults({ search, scenario, mockRoom, checkoutNote }: {
  search: RoomOfferSearch;
  scenario: ComparisonScenario;
  mockRoom?: MockComparisonRoom;
  checkoutNote?: string;
}) {
  const { accommodationId, roomId, checkIn, checkOut, adults, rooms, currency } = search;
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [linkError, setLinkError] = useState('');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = comparisonUsesHttp ? setTimeout(() => {
      controller.abort();
      if (active) {
        setError('Máy chủ so sánh giá chưa phản hồi. Vui lòng thử lại.');
        setResult(null);
        setLoading(false);
        active = false;
      }
    }, 15000) : undefined;
    fetchRoomComparison({ accommodationId, roomId, checkIn, checkOut, adults, rooms, currency }, scenario, controller.signal, mockRoom)
      .then(({ result: next }) => { if (active) setResult(next); })
      .catch((failure: unknown) => {
        if (active) {
          setResult(null);
          setError(failure instanceof Error ? failure.message : 'Không thể tải báo giá.');
        }
      })
      .finally(() => {
        clearTimeout(timeout);
        if (active) setLoading(false);
      });
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [accommodationId, roomId, checkIn, checkOut, adults, rooms, currency, scenario, attempt, mockRoom]);

  function retry() {
    setLinkError('');
    setLoading(true);
    setError('');
    setAttempt((current) => current + 1);
  }

  const retryButton = (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: loading }} disabled={loading}
      onPress={retry} style={styles.retryButton}>
      <Text style={styles.retryText}>{loading ? 'Đang thử lại…' : 'Thử lại'}</Text>
    </Pressable>
  );

  if (!result) {
    return error ? <View style={styles.card}><Text accessibilityRole="alert" style={styles.detail}>{error}</Text>{retryButton}</View>
      : <View style={styles.loading}><ActivityIndicator color={COLORS.primary} />
        <Text accessibilityLiveRegion="polite" style={styles.detail}>Đang tải báo giá…</Text></View>;
  }

  const directSource = result.sources.STAYFINDER ?? fallbackDirectSource(search, mockRoom);
  const datedTotal = mockRoom?.stayTotal;
  const directOffers = directSource?.status === 'AVAILABLE' ? directSource.offers : [];
  const priceMismatch = datedTotal != null && directOffers.some((offer) => offer.totalStayPrice !== datedTotal);
  const bookingOffers = result.sources.BOOKING_COM.status === 'AVAILABLE' ? result.sources.BOOKING_COM.offers : [];
  const agodaOffers = result.sources.AGODA.status === 'AVAILABLE' ? result.sources.AGODA.offers : [];
  const otaOffers = [...bookingOffers, ...agodaOffers];
  const allTotals = [...directOffers, ...otaOffers].map((offer) => offer.totalStayPrice);
  const lowestTotal = allTotals.length ? Math.min(...allTotals) : null;
  const lowestOtaTotal = otaOffers.length ? Math.min(...otaOffers.map((offer) => offer.totalStayPrice)) : null;

  return <View style={styles.offers} accessibilityLiveRegion="polite">
    <View style={styles.modeBadgeRow}>
      <View style={[styles.modeBadge, result.dataMode === 'LIVE' ? styles.modeBadgeLive : styles.modeBadgeSandbox]}>
        <Text style={[styles.modeBadgeText, result.dataMode === 'LIVE' ? styles.modeBadgeTextLive : styles.modeBadgeTextSandbox]}>
          {result.dataMode === 'LIVE' ? 'Dữ liệu trực tuyến' : 'Dữ liệu mô phỏng (Sandbox OTA)'}
        </Text>
      </View>
    </View>
    {directSource && <View style={[styles.card, styles.directCard]}>
      <View style={styles.providerRow}>
        <View style={styles.provider}>
          <View style={[styles.providerIcon, styles.directIcon]}>
            <Sparkles size={15} color={COLORS.onPrimary} />
          </View>
          <Text style={styles.providerName}>StayFinder</Text>
          <View style={styles.directTag}><Text style={styles.directTagText}>Giá trực tiếp</Text></View>
        </View>
      </View>
      {priceMismatch && <Text accessibilityRole="alert" style={styles.detail}>Giá đã thay đổi từ {formatVnd(datedTotal)}. Vui lòng kiểm tra lại khi thanh toán.</Text>}
      {directSource.status === 'AVAILABLE' ? directOffers.map((offer, index) => {
        const isBestValue = lowestTotal !== null && offer.totalStayPrice <= lowestTotal;
        const directSavings = lowestOtaTotal !== null ? lowestOtaTotal - offer.totalStayPrice : 0;
        return <View key={index} style={styles.offer}>
          <View style={styles.priceRow}>
            <Text style={styles.price}>{formatVnd(offer.totalStayPrice)}</Text>
            {isBestValue && <View style={styles.bestBadge}><Text style={styles.bestBadgeText}>Giá tốt nhất</Text></View>}
          </View>
          <Text style={styles.detail}>{mealLabels[offer.mealPlan]} · {offer.cancellationPolicy}</Text>
          {directSavings > 0 && <Text style={styles.savings}>Tiết kiệm {formatVnd(directSavings)} so với giá OTA thấp nhất</Text>}
          <Text style={styles.promoNote}>
            {checkoutNote ?? 'Mã khuyến mãi của Đối tác và voucher điểm thưởng StayFinder có thể giảm thêm tại bước Thanh toán.'}
          </Text>
        </View>;
      }) : <>
        <Text style={styles.detail}>{statusLabels[directSource.status]}</Text>
        {(directSource.status === 'TIMEOUT' || directSource.status === 'PROVIDER_ERROR') && retryButton}
      </>}
    </View>}
    {providers.map(({ id, name, image }) => {
      const source = result.sources[id];
      const otherOta = result.sources[id === 'AGODA' ? 'BOOKING_COM' : 'AGODA'];
      const comparisonPool = [...directOffers, ...(otherOta.status === 'AVAILABLE' ? otherOta.offers : [])];
      return <View key={id} style={styles.card}>
        <View style={styles.provider}>
          <View style={styles.providerIcon}><Image source={image} resizeMode="cover" style={styles.providerImage} /></View>
          <Text style={styles.providerName}>{name}</Text>
        </View>
        {source.status === 'AVAILABLE' ? source.offers.map((offer, index) => {
          const savings = savingsAgainst(offer, comparisonPool);
          const externalUrl = offer.deepLinkUrl ?? offer.bookingUrl;
          const showExternalLink = canOpenExternalOfferUrl(externalUrl, result.dataMode);
          const isBestOta = isNumericalBestValue(offer.totalStayPrice, lowestTotal);
          return <View key={index} style={styles.offer}>
            <View style={styles.priceRow}>
              <Text style={styles.price}>{formatVnd(offer.totalStayPrice)}</Text>
              {isBestOta && <View style={styles.bestBadge}><Text style={styles.bestBadgeText}>Giá tốt nhất</Text></View>}
            </View>
            <Text style={styles.detail}>{mealLabels[offer.mealPlan]} · {offer.cancellationPolicy}</Text>
            <Text style={styles.quoteTime}>Báo giá lúc {new Date(offer.quotedAt).toLocaleTimeString('vi-VN')}</Text>
            {savings > 0 && <Text style={styles.savings}>Tiết kiệm {formatVnd(savings)}</Text>}
            {showExternalLink && <Pressable accessibilityRole="link" style={styles.retryButton} onPress={() => {
              setLinkError('');
              void Linking.openURL(externalUrl).catch(() => setLinkError(`Không mở được liên kết đặt phòng của ${name}.`));
            }}><Text style={styles.retryText}>Xem giá tại {name}</Text></Pressable>}
          </View>;
        }) : <>
          <Text style={styles.detail}>{source.status === 'TIMEOUT' && attempt > 0 && !loading
            ? 'Đã thử lại, vẫn chưa nhận được giá.' : statusLabels[source.status]}</Text>
          {(source.status === 'TIMEOUT' || source.status === 'PROVIDER_ERROR') && retryButton}
        </>}
      </View>;
    })}
    {!!linkError && <Text accessibilityRole="alert" style={styles.detail}>{linkError}</Text>}
  </View>;
}

export function ComparePricesModal({ visible, onClose, roomName, search, mockRoom, unavailableReason, checkoutNote, onContinueBooking }: ComparePricesModalProps) {
  const insets = useSafeAreaInsets();
  const { gutter } = useScreenLayout();
  const { height } = useUserWindowDimensions();
  const [sheetHeight, setSheetHeight] = useState(0);
  const [scenario, setScenario] = useState<ComparisonScenario>('bothAvailable');
  const motion = useOverlayMotion(visible, { distance: sheetHeight || height });

  return <Modal visible={motion.presented} transparent animationType="none" onRequestClose={onClose}>
    <View style={styles.overlay}>
      <Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}>
        <Pressable style={styles.backdrop} onPress={onClose} accessible={false} />
      </Animated.View>
      <Animated.View testID="compare-prices-panel" accessibilityViewIsModal
        onLayout={(event) => setSheetHeight(Math.round(event.nativeEvent.layout.height))}
        style={[styles.sheet, { paddingBottom: insets.bottom, maxHeight: Math.max(0, height - insets.top - 16) }, motion.panelStyle]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng bảng so sánh" style={styles.handleArea} onPress={onClose}>
          <View style={styles.handle} />
        </Pressable>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>So sánh giá phòng</Text>
            <Text style={styles.providerName}>{roomName}</Text>
            {search && <Text style={styles.detail}>{search.checkIn.split('-').reverse().join('/')} – {search.checkOut.split('-').reverse().join('/')} · {search.adults} người lớn · {search.rooms} phòng</Text>}
          </View>
          {search ? <>
            {!comparisonUsesHttp && <View style={styles.controls}>
              <Text style={styles.controlLabel}>Giá mô phỏng</Text>
              {__DEV__ && <View style={styles.switches}>
                {scenarios.map(({ id, label }) => <Pressable key={id} accessibilityRole="button"
                  accessibilityState={{ selected: id === scenario }} onPress={() => setScenario(id)}
                  style={[styles.switch, id === scenario && styles.selectedSwitch]}>
                  <Text style={[styles.switchText, id === scenario && styles.selectedSwitchText]}>{label}</Text>
                </Pressable>)}
              </View>}
            </View>}
            <Text style={styles.detail}>Tổng cho {travelNights(search.checkIn, search.checkOut)} đêm · Đã gồm thuế và phí bắt buộc</Text>
            {visible && <QuoteResults
              key={[search.accommodationId, search.roomId, search.checkIn, search.checkOut, search.adults, search.rooms, search.currency, scenario].join('|')}
              search={search} scenario={scenario} mockRoom={mockRoom} checkoutNote={checkoutNote} />}
          </> : <Text style={styles.detail}>{unavailableReason ?? 'Chưa có dữ liệu để so sánh phòng này.'}</Text>}
          {onContinueBooking && <Pressable accessibilityRole="button" onPress={onContinueBooking} style={styles.bookingButton}>
            <Text style={styles.bookingText}>Tiếp tục đặt với StayFinder</Text>
          </Pressable>}
        </ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    width: '100%', maxWidth: 600, alignSelf: 'center', maxHeight: '100%',
    borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: COLORS.bgSurface, overflow: 'hidden',
  },
  handleArea: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 48, height: 5, borderRadius: RADII.full, backgroundColor: COLORS.borderControl },
  content: { paddingHorizontal: 20, paddingBottom: 20, gap: 14 },
  header: { gap: 4 },
  title: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 22, lineHeight: 30 },
  detail: { flexShrink: 1, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  controls: { gap: 6 },
  controlLabel: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, lineHeight: 18 },
  switches: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switch: { minHeight: 48, paddingHorizontal: 14, justifyContent: 'center', borderColor: COLORS.borderControl, borderWidth: 1, borderRadius: RADII.full },
  selectedSwitch: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  switchText: { color: COLORS.textPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  selectedSwitchText: { color: COLORS.onPrimary },
  offers: { gap: 10 },
  modeBadgeRow: { flexDirection: 'row', alignItems: 'center' },
  modeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.full, borderWidth: 1 },
  modeBadgeSandbox: { backgroundColor: COLORS.bgSecondary, borderColor: COLORS.borderControl },
  modeBadgeLive: { backgroundColor: COLORS.surfaceMint, borderColor: COLORS.primary },
  modeBadgeText: { fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12, lineHeight: 16 },
  modeBadgeTextSandbox: { color: COLORS.textSecondary },
  modeBadgeTextLive: { color: COLORS.primary },
  card: { borderRadius: 16, borderWidth: 1, borderColor: COLORS.borderLight, padding: 14, gap: 8 },
  directCard: { borderColor: COLORS.primary, backgroundColor: COLORS.bgCard },
  providerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  provider: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  providerIcon: { width: 28, height: 28, borderRadius: RADII.full, overflow: 'hidden', backgroundColor: COLORS.bgWhite },
  directIcon: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primary },
  directTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.borderControl },
  directTagText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12, lineHeight: 16 },
  providerImage: { position: 'absolute', height: '100%', width: '183.51%', left: '-41.76%' },
  providerName: { flexShrink: 1, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 16, lineHeight: 22 },
  offer: { gap: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  price: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, lineHeight: 26 },
  bestBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADII.full, backgroundColor: COLORS.primary },
  bestBadgeText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12, lineHeight: 16 },
  quoteTime: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18 },
  savings: { color: COLORS.accentOrange, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  promoNote: { marginTop: 2, color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 18 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  retryButton: { alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.borderControl },
  retryText: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  bookingButton: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', borderRadius: RADII.md, backgroundColor: COLORS.primary },
  bookingText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 15, textAlign: 'center' },
});
