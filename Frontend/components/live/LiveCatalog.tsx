import { useScreenLayout } from '../ui/useScreenLayout';
import { AppText as Text } from '../ui/AppText';
import { useReducedMotion } from '../ui/useReducedMotion';
import { tripQuery } from '../search/catalogSelection';
import React, { useCallback, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ApiAccommodationDetail, ApiError, stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { travelNights } from '../../utils/frontendState';
import { COLORS } from '../../constants/tokens';
import { LiveButton, LiveField, LiveMessage, LiveScreen, formatVnd } from './LiveUi';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, BedDouble, CalendarDays, Check, ChevronRight, Heart, ImageOff, MapPin, Star, Users, X } from '../../constants/icons';
import { AmenityGrid } from '../room/AmenityGrid';
import { ImageCarousel } from '../room/ImageCarousel';
import { PriceFooter } from '../room/PriceFooter';
import { detailStyles as detailUi } from '../room/RoomDetailExperience';
import { CompareSelectedRoom, selectionStyles as selectUi } from '../room/RoomSelectionExperience';
import { LiveRoomComparison, useAvailableRooms, useRoomCheckout, useRoomRoute } from '../room/LiveRoomFlow';
import { isBookableRoom, selectedRooms, type TravelParty } from '../room/liveRoomChoice';
import { useCatalogPages } from '../room/useCatalogPages';
import { MissingStay } from '../ui/MissingStay';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';
import { MotionScreen } from '../ui/MotionScreen';
import { StayImage } from '../ui/StayImage';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { useAppNotice } from '../ui/AppNotice';

function backToStays() {
  if (router.canGoBack()) router.back();
  else router.replace('/search');
}


function StayReviews({ id }: { id: string }) {
  const {token} = useLiveState();
  const load = useCallback((page: number) => stayApi.reviews(id, { page }), [id]);
  const reviews = useCatalogPages(id, load);
  return <View style={[detailUi.reviewsSection, sectionStyles.gap]}>
    <Text accessibilityRole="header" style={detailUi.sectionTitle}>Đánh giá của khách{reviews.total > 0 ? ` (${reviews.total})` : ''}</Text>
    {reviews.items.map((review) => <View key={review.id} style={detailUi.reviewCard}>
      <View style={detailUi.reviewLine}><Star size={16} fill={COLORS.accentOrange} color={COLORS.accentOrange} />
        <Text style={detailUi.ratingText}>{review.rating}/5</Text></View>
      {!!review.comment && <Text style={detailUi.description}>{review.comment}</Text>}
      {!!token && <LiveButton secondary title="Báo cáo đánh giá" onPress={() => router.push({pathname:'/support',params:{kind:'REVIEW',targetId:review.id}})} />}
      {!!review.reply && <View style={{ borderLeftWidth: 2, borderLeftColor: COLORS.borderControl, paddingLeft: 12, gap: 4 }}>
        <Text style={detailUi.ratingText}>Phản hồi từ chỗ ở</Text>
        <Text style={detailUi.description}>{review.reply}</Text>
      </View>}
    </View>)}
    {reviews.loading && (reviews.items.length ? <RefreshStatus label="Đang cập nhật đánh giá…" /> : <LoadingSkeleton variant="compact" label="Đang tải đánh giá…" />)}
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
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { gutter } = useScreenLayout();
  const { catalog, favoriteIds, token, toggleFavorite, checkFavoriteStatus } = useLiveState();
  const notify = useAppNotice();
  const [detail, setDetail] = useState<ApiAccommodationDetail | null>(null);
  const [failure, setFailure] = useState('');
  const [unavailableStay, setUnavailableStay] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [actionError, setActionError] = useState('');
  const [favoriteReady, setFavoriteReady] = useState(false);
  const [favoriteAttempt, setFavoriteAttempt] = useState(0);
  const savingFavorite = useRef(false);
  const saveSession = useRef(0);
  const [gallery, setGallery] = useState(false);
  const [comparing, setComparing] = useState(false);
  const rooms = useAvailableRooms(id, party, preferredId, !!preferredId);
  const book = useRoomCheckout(party);
  useFocusEffect(useCallback(() => {
    let current = true;
    setFailure(''); setLoading(true);
    void stayApi.accommodation(id).then((item) => {
      if (current) { setDetail(item); setUnavailableStay(false); }
    }).catch((error) => {
      if (!current) return;
      if (error instanceof ApiError && [403, 404].includes(error.status)) { setDetail(null); setUnavailableStay(true); }
      setFailure(error instanceof Error ? error.message : 'Không thể tải chỗ ở.');
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [id, attempt]));
  useFocusEffect(useCallback(() => {
    let active = true;
    setFavoriteReady(false); setActionError('');
    if (token) void checkFavoriteStatus([id]).then(() => { if (active) setFavoriteReady(true); })
      .catch((error) => { if (active) setActionError(error instanceof Error ? error.message : 'Không tải được trạng thái yêu thích.'); });
    return () => { active = false; };
  }, [token, id, favoriteAttempt, checkFavoriteStatus]));
  useFocusEffect(useCallback(() => {
    saveSession.current += 1;
    savingFavorite.current = false;
    return () => { saveSession.current += 1; };
  }, [token, id]));
  if (unavailableStay) return <LiveScreen title="Chi tiết chỗ ở">
    {loading ? <LoadingSkeleton variant="detail" label="Đang kiểm tra chỗ ở…" /> : <LiveMessage text={failure} />}
    {!!failure && <LiveButton title="Thử lại" onPress={() => setAttempt((n) => n + 1)} />}
    <LiveButton secondary title="Quay lại tìm kiếm" onPress={backToStays} />
  </LiveScreen>;

  const stay = detail?.accommodation ?? catalog.find((entry) => entry.id === id);
  const images = [...new Set(detail?.images.map((image) => image.url).filter(Boolean) ?? [])];
  if (!images.length && stay?.thumbnailUrl) images.push(stay.thumbnailUrl);
  const saved = favoriteIds.includes(id);
  const room = rooms.room;
  const split = !room && preferredId && rooms.items.some((item) =>
    item.id === preferredId && isBookableRoom(item, id, 1));
  const unavailable = !rooms.valid ? 'Chọn lại ngày ở hoặc số khách.' : rooms.error || (split ? 'Chọn nhiều phòng để đủ chỗ cho cả nhóm.' : rooms.loading ? 'Đang kiểm tra phòng…' : preferredId ? 'Phòng đã chọn không còn trống cho chuyến đi này.' : 'Không có phòng trống cho chuyến đi này.');
  const selectRooms = () => router.push(`/room/select?${tripQuery(id, party, split ? preferredId : room?.id)}` as never);
  return <MotionScreen style={detailUi.screen}>
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
      <View>
        {images.length ? <ImageCarousel images={images} onOpen={() => setGallery(true)} /> :
          <View style={sectionStyles.noPhoto}>{!!detail && <><ImageOff size={28} color={COLORS.textMuted} /><Text style={detailUi.helperText}>Chưa có ảnh chỗ ở</Text></>}</View>}
        <View style={[detailUi.heroActions, { top: insets.top + 6 }]}>
          <Pressable style={detailUi.roundAction} onPress={backToStays} accessibilityRole="button" accessibilityLabel="Quay lại"><ArrowLeft size={20} color={COLORS.dark} /></Pressable>
          <Pressable style={detailUi.roundAction} accessibilityRole="button" accessibilityLabel={saved ? 'Bỏ lưu chỗ ở' : 'Lưu chỗ ở'}
            disabled={!!token && !favoriteReady} accessibilityState={{ selected: saved, disabled: !!token && !favoriteReady }} onPress={() => {
              if (!token) { router.push('/auth/demo?mode=login'); return; }
              if (!favoriteReady || savingFavorite.current) return;
              savingFavorite.current = true;
              setActionError('');
              const session = saveSession.current;
              void toggleFavorite(id).then(() => {
                if (session === saveSession.current) notify(saved ? 'Đã bỏ lưu chỗ ở' : 'Đã lưu chỗ ở');
              }).catch((error) => {
                if (session === saveSession.current) setActionError(error instanceof Error ? error.message : 'Không cập nhật được danh sách yêu thích.');
              }).finally(() => {
                if (session === saveSession.current) savingFavorite.current = false;
              });
            }}><Heart size={20} fill={saved ? COLORS.accentRed : 'none'} color={saved ? COLORS.accentRed : COLORS.dark} /></Pressable>
        </View>
      </View>
      <View style={[detailUi.body, { paddingHorizontal: gutter }]}>
        <Text accessibilityRole="header" style={detailUi.title}>{stay?.name || 'Chi tiết chỗ ở'}</Text>
        {!!stay?.address && <View style={detailUi.locationLine}><MapPin size={16} color={COLORS.textSecondary} /><Text style={detailUi.locationText}>{stay.address}</Text></View>}
        {loading && (detail ? <RefreshStatus label="Đang cập nhật chi tiết…" /> : <LoadingSkeleton variant="compact" label="Đang tải chi tiết…" />)}
        {!!failure && <><LiveMessage text={failure} /><LiveButton secondary title="Thử tải lại chi tiết" onPress={() => setAttempt((n) => n + 1)} /></>}
        {!!actionError && <><LiveMessage text={actionError} /><LiveButton secondary title="Tải lại trạng thái yêu thích" onPress={() => setFavoriteAttempt((value) => value + 1)} /></>}
        {!!detail?.features.length && <AmenityGrid title="Tiện nghi nổi bật" amenities={detail.features.map((item) => ({ ...item, icon: 'CheckCircle2' }))} />}
        {!!stay?.description && <View style={detailUi.aboutSection}><Text style={detailUi.sectionTitle}>Về chỗ ở này</Text><Text style={detailUi.description}>{stay.description}</Text></View>}
        <View style={detailUi.aboutSection}>
          <Text style={detailUi.sectionTitle}>Phòng cho chuyến đi của bạn</Text>
          <View style={detailUi.locationLine}><CalendarDays size={16} color={COLORS.primary} /><Text style={detailUi.locationText}>{partyLabel(party)}</Text></View>
          {room ? <Text style={detailUi.description}>{room.name} · Trung bình {formatVnd(room.price)} / đêm</Text> : <LiveMessage loading={rooms.loading} text={unavailable} />}
          {room && rooms.loading && <RefreshStatus label="Đang cập nhật phòng trống…" />}
          {!!rooms.error && <>{room && <LiveMessage text={rooms.error} />}<LiveButton secondary title="Kiểm tra lại phòng" onPress={rooms.loadMore} /></>}
          <Pressable accessibilityRole="button" onPress={selectRooms} style={detailUi.compareCard}>
            <View style={detailUi.compareCopy}><Text style={detailUi.compareTitle}>Xem phòng trống</Text><Text style={detailUi.compareSubtitle}>Chọn phòng hoặc đổi ngày ở</Text></View><ChevronRight size={19} color={COLORS.primary} />
          </Pressable>
        </View>
        {!!token && <LiveButton secondary title="Báo cáo chỗ nghỉ" onPress={() => router.push({pathname:'/support',params:{kind:'PROPERTY',targetId:id}})} />}
        <StayReviews id={id} />
      </View>
    </ScrollView>
    <PriceFooter pricePerNight={room?.price ?? 0} eyebrowLabel={room?.stayTotal != null ? `Tổng cho ${travelNights(party.checkIn, party.checkOut)} đêm` : 'Giá phòng'} unitLabel={room && room.stayTotal == null ? '/ đêm' : ''}
      priceLabel={room ? formatVnd(room.stayTotal ?? room.price) : rooms.loading ? 'Đang kiểm tra…' : 'Chưa có giá'} onCompare={() => setComparing(true)} />
    <LiveRoomComparison visible={comparing} onClose={() => setComparing(false)} party={party} room={rooms.verified ? room : undefined} onBook={book} reason={rooms.verified && room ? undefined : unavailable} />
    <Modal visible={gallery} animationType={reduced ? 'none' : 'fade'} onRequestClose={() => setGallery(false)}>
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
  const { gutter } = useScreenLayout();
  const { width, fontScale } = useUserWindowDimensions();
  const stackedFooter = width < 400 || fontScale > 1.2;
  const [party, setParty] = useState(initialParty);
  const [editing, setEditing] = useState(false);
  const [ids, setIds] = useState<string[]>(preferredId ? [preferredId] : []);
  const [comparing, setComparing] = useState(false);
  const matchingTrip = initialParty.checkIn === party.checkIn && initialParty.checkOut === party.checkOut && initialParty.guests === party.guests;
  const rooms = useAvailableRooms(id, party, matchingTrip ? preferredId : undefined, true);
  const nights = travelNights(party.checkIn, party.checkOut);
  const selected = selectedRooms(rooms.items, id, ids, party.guests, nights);
  const ready = rooms.verified && selected.ready;
  const single = ids.length === 1 && ready ? selected.rooms[0] : undefined;
  const book = useRoomCheckout(party);
  function updateParty(next: Partial<TravelParty>) {
    setParty((old) => ({ ...old, ...next }));
    setIds([]);
  }

  return <MotionScreen style={[selectUi.screen, { paddingTop: insets.top }]}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}>
    <View style={selectUi.header}>
      <Pressable style={selectUi.back} onPress={backToStays} accessibilityLabel="Quay lại" accessibilityRole="button"><ArrowLeft size={20} color={COLORS.dark} /></Pressable>
      <Text style={selectUi.headerTitle}>StayFinder</Text><View style={selectUi.back} />
    </View>
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[selectUi.list, { paddingBottom: 24, paddingHorizontal: gutter }]}>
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
      {rooms.valid && rooms.loading && (rooms.items.length ? <RefreshStatus label="Đang cập nhật phòng trống…" /> : <LoadingSkeleton label="Đang kiểm tra phòng trống…" />)}
      {!!rooms.error && <><LiveMessage text={rooms.error} /><LiveButton secondary title="Thử tải lại phòng" onPress={rooms.loadMore} /></>}
      {rooms.valid && !rooms.loading && !rooms.error && !rooms.items.length && <LiveMessage text="Không có phòng trống cho ngày đã chọn." />}
      {rooms.valid && <Text style={selectUi.specText}>Chọn một hoặc nhiều phòng cho {party.guests} khách. Mỗi phòng cần ít nhất một khách.</Text>}
      {rooms.valid && ids.length > 0 && rooms.verified && selected.rooms.length !== ids.length &&
        <LiveButton secondary title="Phòng đã chọn không còn trống · Chọn lại" onPress={() => setIds([])} />}
      {rooms.items.map((room) => {
        const checked = ids.includes(room.id);
        const canBook = isBookableRoom(room, id, 1) && (checked || party.guests === 1 || ids.length < party.guests);
        return <React.Fragment key={room.id}><Pressable style={[selectUi.card, sectionStyles.roomCard, checked && selectUi.selectedCard]}
          disabled={!canBook} accessibilityRole="checkbox" aria-checked={checked} accessibilityState={{ checked, disabled: !canBook }}
          accessibilityLabel={`${room.name}, trung bình ${formatVnd(room.price)} mỗi đêm${room.stayTotal != null ? ', tổng ' + formatVnd(room.stayTotal) : ''}`} onPress={() => setIds((current) => current.includes(room.id)
            ? current.filter((value) => value !== room.id) : party.guests === 1 ? [room.id] : [...current, room.id])}>
          <View style={sectionStyles.roomCardBody}>
            <View style={selectUi.titleRow}><Text style={selectUi.roomTitle}>{room.name}</Text>
              <View style={selectUi.priceColumn}><Text style={selectUi.cardPrice}>{formatVnd(room.price)}</Text><Text style={selectUi.night}>TB / đêm</Text></View>
            </View>
            {room.stayTotal != null && <Text style={selectUi.specText}>Tổng cho {nights} đêm · {formatVnd(room.stayTotal)}</Text>}
            {room.capacity != null && <View style={selectUi.spec}><Users size={16} color={COLORS.inkSoft} /><Text style={selectUi.specText}>Tối đa {room.capacity} khách</Text></View>}
            {!!room.description && <Text style={selectUi.specText}>{room.description}</Text>}
            <View style={selectUi.cardFooter}><View style={selectUi.availability}><BedDouble size={16} color={COLORS.primary} />
              <Text style={[selectUi.roomsLeft, selectUi.instantConfirmation]}>{canBook ? 'Còn trống' : 'Chưa thể đặt'}</Text></View>
              <View style={[selectUi.selectButton, checked && selectUi.selectButtonActive, sectionStyles.check]}>{checked && <Check size={14} color={COLORS.onPrimary} />}<Text style={[selectUi.selectText, checked && selectUi.selectTextActive]}>{checked ? 'Đã chọn' : 'Chọn phòng'}</Text></View>
            </View>
          </View>
        </Pressable>
          {checked && single && <CompareSelectedRoom roomName={room.name} onPress={() => setComparing(true)} />}
        </React.Fragment>;
      })}
      {rooms.more && !rooms.error && <LiveButton secondary title="Xem thêm phòng" onPress={rooms.loadMore} disabled={rooms.loading} />}
    </ScrollView>
    <View style={[selectUi.footer, stackedFooter && selectUi.stackedFooter, { paddingBottom: Math.max(16, insets.bottom), paddingHorizontal: gutter }]}>
      <View style={[selectUi.footerPriceWrap, stackedFooter && selectUi.stackedFooterPrice]}><Text style={selectUi.footerLabel}>Tổng cho {nights > 0 ? nights : '—'} đêm · {ids.length} phòng</Text>
        <Text style={selectUi.footerPrice}>{!ids.length ? 'Chưa chọn' : rooms.verified && selected.rooms.length === ids.length ? formatVnd(selected.stayTotal) : '—'}</Text>
        {ids.length > 0 && selected.capacity < party.guests && <Text style={selectUi.footerLabel}>Còn thiếu {party.guests - selected.capacity} chỗ</Text>}
      </View>
      <Pressable style={[selectUi.continueButton, stackedFooter && selectUi.stackedContinue, !ready && sectionStyles.disabled]} accessibilityRole="button" disabled={!ready}
        accessibilityState={{ disabled: !ready }} onPress={() => ready && book(selected.rooms[0], ids, selected.stayTotal)}>
        <Text style={selectUi.continueText}>Tiếp tục</Text><ArrowRight size={16} color={COLORS.onPrimary} /></Pressable>
    </View>
    <LiveRoomComparison visible={comparing} onClose={() => setComparing(false)} room={single} party={party} onBook={book} />
  </KeyboardAvoidingView></MotionScreen>;
}

const sectionStyles = StyleSheet.create({
  gap: { gap: 12 },
  noPhoto: { height: 256, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: COLORS.bgSecondary },
  dates: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 52, paddingVertical: 12, borderRadius: 16, paddingHorizontal: 12, backgroundColor: COLORS.surfaceMint },
  form: { paddingHorizontal: 8 },
  check: { flexDirection: 'row', gap: 5 },
  roomCard: { height: undefined },
  roomCardBody: { gap: 12, padding: 16 },
  disabled: { opacity: 0.45 },
});
