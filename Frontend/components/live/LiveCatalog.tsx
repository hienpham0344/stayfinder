import { tripQuery } from '../search/catalogSelection';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ApiAccommodationDetail, stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { travelNights } from '../../utils/frontendState';
import { COLORS, SIZES } from '../../constants/tokens';
import { LiveButton, LiveField, LiveMessage, LiveScreen, formatVnd } from './LiveUi';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, BedDouble, CalendarDays, Check, ChevronRight, Heart, ImageOff, MapPin, Star, Users, X } from '../../constants/icons';
import { AmenityGrid } from '../room/AmenityGrid';
import { ImageCarousel } from '../room/ImageCarousel';
import { PriceFooter } from '../room/PriceFooter';
import { detailStyles as detailUi } from '../room/RoomDetailExperience';
import { CompareSelectedRoom, selectionStyles as selectUi } from '../room/RoomSelectionExperience';
import { LiveRoomComparison, useAvailableRooms, useRoomCheckout, useRoomRoute } from '../room/LiveRoomFlow';
import { isBookableRoom, roomForTrip, type TravelParty } from '../room/liveRoomChoice';
import { useCatalogPages } from '../room/useCatalogPages';
import { MissingStay } from '../ui/MissingStay';
import { MotionScreen } from '../ui/MotionScreen';
import { StayImage } from '../ui/StayImage';

function backToStays() {
  if (router.canGoBack()) router.back();
  else router.replace('/search');
}

function StayReviews({ id }: { id: string }) {
  const load = useCallback((page: number) => stayApi.reviews(id, { page }), [id]);
  const reviews = useCatalogPages(id, load);
  return <View style={[detailUi.reviewsSection, sectionStyles.gap]}>
    <Text accessibilityRole="header" style={detailUi.sectionTitle}>Đánh giá của khách{reviews.total > 0 ? ` (${reviews.total})` : ''}</Text>
    {reviews.items.map((review) => <View key={review.id} style={detailUi.reviewCard}>
      <View style={detailUi.reviewLine}><Star size={16} fill={COLORS.accentOrange} color={COLORS.accentOrange} />
        <Text style={detailUi.ratingText}>{review.rating}/5</Text></View>
      {!!review.comment && <Text style={detailUi.description}>{review.comment}</Text>}
      {!!review.reply && <View style={{ borderLeftWidth: 2, borderLeftColor: COLORS.borderControl, paddingLeft: 12, gap: 4 }}>
        <Text style={detailUi.ratingText}>Phản hồi từ chỗ ở</Text>
        <Text style={detailUi.description}>{review.reply}</Text>
      </View>}
    </View>)}
    {reviews.loading && <LiveMessage loading text="Đang tải đánh giá…" />}
    {!!reviews.error && <LiveMessage text={reviews.error} />}
    {!reviews.loading && !reviews.error && !reviews.items.length && <Text style={detailUi.description}>Chưa có đánh giá.</Text>}
    {(reviews.more || !!reviews.error) && <LiveButton secondary disabled={reviews.loading}
      title={reviews.error ? 'Thử tải lại đánh giá' : 'Xem thêm đánh giá'} onPress={reviews.loadMore} />}
  </View>;
}

function viewTravelDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : '—';
}

function partyLabel(party: TravelParty) {
  return `${viewTravelDate(party.checkIn)} – ${viewTravelDate(party.checkOut)} · ${party.guests || 0} khách`;
}

export function LiveStayDetailScreen() {
  const { id, party, preferredId } = useRoomRoute();
  if (!id) return <MissingStay message="Chưa chọn chỗ ở." />;
  return <StayDetail key={id} id={id} party={party} preferredId={preferredId} />;
}

type StayProps = { id: string; party: TravelParty; preferredId?: string };

function StayDetail({ id, party, preferredId }: StayProps) {
  const insets = useSafeAreaInsets();
  const { favoriteIds, token, toggleFavorite, checkFavoriteStatus } = useLiveState();
  const [detail, setDetail] = useState<ApiAccommodationDetail | null>(null);
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [actionError, setActionError] = useState('');
  const [favoriteReady, setFavoriteReady] = useState(false);
  const [favoriteAttempt, setFavoriteAttempt] = useState(0);
  const savingFavorite = useRef(false);
  const [gallery, setGallery] = useState(false);
  const [comparing, setComparing] = useState(false);
  const rooms = useAvailableRooms(id, party, preferredId);
  const book = useRoomCheckout(party);
  useEffect(() => {
    let current = true;
    setFailure('');
    void stayApi.accommodation(id).then((item) => { if (current) setDetail(item); })
      .catch((error) => { if (current) setFailure(error instanceof Error ? error.message : 'Không thể tải chỗ ở.'); });
    return () => { current = false; };
  }, [id, attempt]);
  useFocusEffect(useCallback(() => {
    let active = true;
    setFavoriteReady(false); setActionError('');
    if (token) void checkFavoriteStatus([id]).then(() => { if (active) setFavoriteReady(true); })
      .catch((error) => { if (active) setActionError(error instanceof Error ? error.message : 'Không tải được trạng thái yêu thích.'); });
    return () => { active = false; };
  }, [token, id, favoriteAttempt, checkFavoriteStatus]));
  if (!detail) return <LiveScreen title="Chi tiết chỗ ở">
    <LiveMessage loading={!failure} text={failure || 'Đang tải chi tiết…'} />
    {!!failure && <LiveButton title="Thử lại" onPress={() => setAttempt((n) => n + 1)} />}
    <LiveButton secondary title="Quay lại tìm kiếm" onPress={backToStays} />
  </LiveScreen>;

  const stay = detail.accommodation;
  const images = [...new Set(detail.images.map((image) => image.url).filter(Boolean))];
  const saved = favoriteIds.includes(id);
  const room = rooms.room;
  const unavailable = !rooms.valid ? 'Chọn lại ngày ở hoặc số khách.' : rooms.error || (rooms.loading ? 'Đang kiểm tra phòng…' : preferredId ? 'Phòng đã chọn không còn trống cho chuyến đi này.' : 'Không có phòng trống cho chuyến đi này.');
  const selectRooms = () => router.push(`/room/select?${tripQuery(id, party, room?.id)}` as never);
  return <MotionScreen style={detailUi.screen}>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 124 + insets.bottom }}>
      <View>
        {images.length ? <ImageCarousel images={images} onOpen={() => setGallery(true)} /> :
          <View style={sectionStyles.noPhoto}><ImageOff size={28} color={COLORS.textMuted} /><Text style={detailUi.helperText}>Chưa có ảnh chỗ ở</Text></View>}
        <View style={[detailUi.heroActions, { top: insets.top + 6 }]}>
          <Pressable style={detailUi.roundAction} onPress={backToStays} accessibilityRole="button" accessibilityLabel="Quay lại"><ArrowLeft size={20} color={COLORS.dark} /></Pressable>
          <Pressable style={detailUi.roundAction} accessibilityRole="button" accessibilityLabel={saved ? 'Bỏ lưu chỗ ở' : 'Lưu chỗ ở'}
            disabled={!!token && !favoriteReady} accessibilityState={{ selected: saved, disabled: !!token && !favoriteReady }} onPress={() => {
              if (!token) { router.push('/auth/demo?mode=login'); return; }
              if (!favoriteReady || savingFavorite.current) return;
              savingFavorite.current = true;
              setActionError('');
              void toggleFavorite(id).catch((error) => setActionError(error instanceof Error ? error.message : 'Không cập nhật được danh sách yêu thích.'))
                .finally(() => { savingFavorite.current = false; });
            }}><Heart size={20} fill={saved ? COLORS.accentRed : 'none'} color={saved ? COLORS.accentRed : COLORS.dark} /></Pressable>
        </View>
      </View>
      <View style={detailUi.body}>
        <Text accessibilityRole="header" style={detailUi.title}>{stay.name}</Text>
        {!!stay.address && <View style={detailUi.locationLine}><MapPin size={16} color={COLORS.textSecondary} /><Text style={detailUi.locationText}>{stay.address}</Text></View>}
        {!!actionError && <><LiveMessage text={actionError} /><LiveButton secondary title="Tải lại trạng thái yêu thích" onPress={() => setFavoriteAttempt((value) => value + 1)} /></>}
        {detail.features.length > 0 && <AmenityGrid title="Tiện nghi nổi bật" amenities={detail.features.map((item) => ({ ...item, icon: 'CheckCircle2' }))} />}
        {!!stay.description && <View style={detailUi.aboutSection}><Text style={detailUi.sectionTitle}>Về chỗ ở này</Text><Text style={detailUi.description}>{stay.description}</Text></View>}
        <View style={detailUi.aboutSection}>
          <Text style={detailUi.sectionTitle}>Phòng cho chuyến đi của bạn</Text>
          <View style={detailUi.locationLine}><CalendarDays size={16} color={COLORS.primary} /><Text style={detailUi.locationText}>{partyLabel(party)}</Text></View>
          {room ? <Text style={detailUi.description}>{room.name} · {formatVnd(room.price)} / đêm</Text> : <LiveMessage loading={rooms.loading} text={unavailable} />}
          {!!rooms.error && <LiveButton secondary title="Kiểm tra lại phòng" onPress={rooms.loadMore} />}
          <Pressable accessibilityRole="button" onPress={selectRooms} style={detailUi.compareCard}>
            <View style={detailUi.compareCopy}><Text style={detailUi.compareTitle}>Xem phòng trống</Text><Text style={detailUi.compareSubtitle}>Chọn phòng hoặc đổi ngày ở</Text></View><ChevronRight size={19} color={COLORS.primary} />
          </Pressable>
        </View>
        <StayReviews id={id} />
      </View>
    </ScrollView>
    <PriceFooter pricePerNight={room?.price ?? 0} eyebrowLabel="Giá phòng" unitLabel={room ? '/ đêm' : ''}
      priceLabel={room ? formatVnd(room.price) : rooms.loading ? 'Đang kiểm tra…' : 'Chưa có giá'} onCompare={() => setComparing(true)} />
    <LiveRoomComparison visible={comparing} onClose={() => setComparing(false)} party={party} room={room} onBook={book} reason={room ? undefined : unavailable} />
    <Modal visible={gallery} animationType="fade" onRequestClose={() => setGallery(false)}>
      <View style={[detailUi.gallery, { paddingTop: insets.top }]}><View style={detailUi.galleryHeader}>
        <Text style={detailUi.galleryTitle}>Ảnh chỗ ở</Text><Pressable accessibilityRole="button" accessibilityLabel="Đóng thư viện ảnh" onPress={() => setGallery(false)} style={detailUi.galleryClose}><X size={24} color={COLORS.photoText} /></Pressable>
      </View><ScrollView contentContainerStyle={detailUi.galleryList}>{images.map((uri) => <StayImage key={uri} source={{ uri }} style={detailUi.galleryImage} />)}</ScrollView></View>
    </Modal>
  </MotionScreen>;
}

export function LiveRoomSelectionScreen() {
  const route = useRoomRoute();
  return route.id ? <RoomSelection key={tripQuery(route.id, route.party, route.preferredId)} {...route} /> : <MissingStay message="Chưa chọn chỗ ở." />;
}

function RoomSelection({ id, party: initialParty, preferredId }: StayProps) {
  const insets = useSafeAreaInsets();
  const [party, setParty] = useState(initialParty);
  const [editing, setEditing] = useState(false);
  const [selectedId, setSelectedId] = useState(preferredId);
  const [comparing, setComparing] = useState(false);
  const matchingTrip = initialParty.checkIn === party.checkIn && initialParty.checkOut === party.checkOut && initialParty.guests === party.guests;
  const rooms = useAvailableRooms(id, party, matchingTrip ? preferredId : undefined);
  const selected = roomForTrip(rooms.items, id, party.guests, selectedId);
  const book = useRoomCheckout(party);
  const nights = travelNights(party.checkIn, party.checkOut);
  function updateParty(next: Partial<TravelParty>) {
    setParty((old) => ({ ...old, ...next }));
    setSelectedId(undefined);
  }

  return <MotionScreen style={[selectUi.screen, { paddingTop: insets.top }]}>
    <View style={selectUi.header}>
      <Pressable style={selectUi.back} onPress={backToStays} accessibilityLabel="Quay lại" accessibilityRole="button"><ArrowLeft size={20} color={COLORS.dark} /></Pressable>
      <Text style={selectUi.headerTitle}>StayFinder</Text><View style={selectUi.back} />
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[selectUi.list, { paddingBottom: SIZES.stickyCta + insets.bottom + 40 }]}>
      <Text style={detailUi.title} accessibilityRole="header">Chọn phòng</Text>
      <Pressable style={sectionStyles.dates} onPress={() => setEditing(!editing)} accessibilityRole="button" accessibilityState={{ expanded: editing }}>
        <CalendarDays size={18} color={COLORS.primary} /><Text style={detailUi.locationText}>{partyLabel(party)}</Text><Text style={detailUi.readMoreText}>{editing ? 'Đóng' : 'Chỉnh sửa'}</Text>
      </Pressable>
      {(editing || !rooms.valid) && <View style={sectionStyles.form}>
        <LiveField label="Ngày nhận phòng" placeholder="YYYY-MM-DD" value={party.checkIn} onChangeText={(checkIn) => updateParty({ checkIn })} />
        <LiveField label="Ngày trả phòng" placeholder="YYYY-MM-DD" value={party.checkOut} onChangeText={(checkOut) => updateParty({ checkOut })} />
        <LiveField label="Số khách" keyboardType="numeric" value={party.guests ? String(party.guests) : ''} onChangeText={(v) => updateParty({ guests: Number(v) })} />
      </View>}
      {!rooms.valid && <LiveMessage text="Chọn ngày nhận và trả phòng trong khoảng 1–365 đêm, từ 1 đến 100 khách." />}
      {rooms.valid && rooms.loading && <LiveMessage loading text="Đang kiểm tra phòng trống…" />}
      {!!rooms.error && <><LiveMessage text={rooms.error} /><LiveButton secondary title="Thử tải lại phòng" onPress={rooms.loadMore} /></>}
      {rooms.valid && !rooms.loading && !rooms.error && !rooms.items.length && <LiveMessage text="Không có phòng trống cho ngày đã chọn." />}
      {rooms.items.map((room) => {
        const checked = room.id === selected?.id;
        const canBook = isBookableRoom(room, id, party.guests);
        return <React.Fragment key={room.id}><Pressable style={[selectUi.card, sectionStyles.roomCard, checked && selectUi.selectedCard]}
          disabled={!canBook} accessibilityRole="radio" accessibilityState={{ checked, disabled: !canBook }}
          accessibilityLabel={`${room.name}, ${formatVnd(room.price)} mỗi đêm`} onPress={() => setSelectedId(room.id)}>
          <View style={sectionStyles.roomCardBody}>
            <View style={selectUi.titleRow}><Text style={selectUi.roomTitle}>{room.name}</Text>
              <View style={selectUi.priceColumn}><Text style={selectUi.cardPrice}>{formatVnd(room.price)}</Text><Text style={selectUi.night}>/ đêm</Text></View>
            </View>
            {room.capacity != null && <View style={selectUi.spec}><Users size={16} color={COLORS.inkSoft} /><Text style={selectUi.specText}>Tối đa {room.capacity} khách</Text></View>}
            {!!room.description && <Text style={selectUi.specText}>{room.description}</Text>}
            <View style={selectUi.cardFooter}><View style={selectUi.availability}><BedDouble size={16} color={COLORS.primary} />
              <Text style={[selectUi.roomsLeft, selectUi.instantConfirmation]}>{canBook ? 'Còn trống' : 'Chưa thể đặt'}</Text></View>
              <View style={[selectUi.selectButton, checked && selectUi.selectButtonActive, sectionStyles.check]}>{checked && <Check size={14} color={COLORS.onPrimary} />}<Text style={[selectUi.selectText, checked && selectUi.selectTextActive]}>{checked ? 'Đã chọn' : 'Chọn phòng'}</Text></View>
            </View>
          </View>
        </Pressable>
          {checked && <CompareSelectedRoom roomName={room.name} onPress={() => setComparing(true)} />}
        </React.Fragment>;
      })}
      {rooms.more && !rooms.error && <LiveButton secondary title="Xem thêm phòng" onPress={rooms.loadMore} disabled={rooms.loading} />}
    </ScrollView>
    <View style={[selectUi.footer, { paddingBottom: Math.max(16, insets.bottom) }]}>
      <View style={selectUi.footerPriceWrap}><Text style={selectUi.footerLabel}>Tổng cho {nights > 0 ? nights : '—'} đêm · 1 phòng</Text>
        <Text style={selectUi.footerPrice}>{selected ? formatVnd(selected.price * nights) : 'Chưa chọn'}</Text></View>
      <Pressable style={[selectUi.continueButton, !selected && sectionStyles.disabled]} accessibilityRole="button" disabled={!selected}
        accessibilityState={{ disabled: !selected }} onPress={() => selected && book(selected)}>
        <Text style={selectUi.continueText}>Tiếp tục</Text><ArrowRight size={16} color={COLORS.onPrimary} /></Pressable>
    </View>
    <LiveRoomComparison visible={comparing} onClose={() => setComparing(false)} room={selected} party={party} onBook={book} />
  </MotionScreen>;
}

const sectionStyles = StyleSheet.create({
  gap: { gap: 12 },
  noPhoto: { height: 256, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: COLORS.bgSecondary },
  dates: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 52, borderRadius: 16, paddingHorizontal: 12, backgroundColor: COLORS.surfaceMint },
  form: { paddingHorizontal: 8 },
  check: { flexDirection: 'row', gap: 5 },
  roomCard: { height: undefined },
  roomCardBody: { gap: 12, padding: 16 },
  disabled: { opacity: 0.45 },
});
