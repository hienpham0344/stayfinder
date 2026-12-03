import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { ApiAccommodationDetail, ApiReview, ApiRoom, stayApi } from '../../services/api';
import { useLiveState } from '../../state/LiveState';
import { validTravelDates } from '../../utils/frontendState';
import { COLORS, TYPOGRAPHY } from '../../constants/tokens';
import { LiveButton, LiveField, LiveMessage, LiveScreen, LiveStayCard, formatVnd } from './LiveUi';

function CatalogList() {
  const { catalog, catalogError, catalogLoading, catalogHasMore, loadMoreCatalog, favoriteIds, token, toggleFavorite, refreshCatalog } = useLiveState();
  const [error, setError] = useState('');
  const matches = catalog;
  if (catalogLoading) return <LiveMessage text="Đang tải chỗ ở…" loading />;
  if (catalogError) return <View><LiveMessage text={catalogError} /><LiveButton title="Thử lại" onPress={() => void refreshCatalog()} /></View>;
  return <View>
    {!!error && <LiveMessage text={error} />}
    {matches.length === 0 ? <LiveMessage text="Không tìm thấy chỗ ở phù hợp." /> : matches.map((stay) =>
      <LiveStayCard key={stay.id} stay={stay} saved={favoriteIds.includes(stay.id)}
        onPress={() => router.push(`/room/${stay.id}` as never)}
        onSave={() => {
          if (!token) { router.push('/auth/demo?mode=login' as never); return; }
          void toggleFavorite(stay.id).catch((failure) => setError(failure instanceof Error ? failure.message : 'Không thể cập nhật wishlist.'));
        }} />)}
    {catalogHasMore && <LiveButton secondary title="Tải thêm chỗ ở" onPress={() => void loadMoreCatalog()} />}
  </View>;
}

export function LiveHomeScreen() {
  const { refreshCatalog } = useLiveState();
  useFocusEffect(useCallback(() => { void refreshCatalog({}); }, [refreshCatalog]));
  return <LiveScreen title="StayFinder" refresh={() => void refreshCatalog()}>
    <Text style={styles.subheading}>Tìm nơi lưu trú từ dữ liệu thật</Text>
    <LiveButton title="Tìm kiếm và chọn ngày" onPress={() => router.push('/(tabs)/search')} />
    <View style={styles.section}><CatalogList /></View>
  </LiveScreen>;
}

export function LiveSearchScreen() {
  const { trip, setTrip, refreshCatalog } = useLiveState();
  const [query, setQuery] = useState('');
  useFocusEffect(useCallback(() => {
    if (!validTravelDates(trip.checkIn, trip.checkOut) || trip.guests < 1) return;
    const timer = setTimeout(() => { void refreshCatalog({ q: query, checkIn: trip.checkIn, checkOut: trip.checkOut, guests: trip.guests }); }, 300);
    return () => clearTimeout(timer);
  }, [query, trip.checkIn, trip.checkOut, trip.guests, refreshCatalog]));
  return <LiveScreen title="Tìm chỗ ở">
    <LiveField label="Tên hoặc địa chỉ" value={query} onChangeText={setQuery} placeholder="Bạn muốn đi đâu?" />
    <View style={styles.row}>
      <View style={styles.flex}><LiveField label="Nhận phòng (YYYY-MM-DD)" value={trip.checkIn} onChangeText={(checkIn) => setTrip((current) => ({ ...current, checkIn }))} /></View>
      <View style={styles.flex}><LiveField label="Trả phòng (YYYY-MM-DD)" value={trip.checkOut} onChangeText={(checkOut) => setTrip((current) => ({ ...current, checkOut }))} /></View>
    </View>
    <LiveField label="Số khách" value={String(trip.guests)} keyboardType="numeric"
      onChangeText={(value) => setTrip((current) => ({ ...current, guests: Number(value) || 0 }))} />
    {!validTravelDates(trip.checkIn, trip.checkOut) || trip.guests < 1 ?
      <LiveMessage text="Chọn ngày hợp lệ và ít nhất một khách trước khi chọn phòng." /> :
      <Text style={styles.hint}>Phòng trống được kiểm tra theo ngày ở bước chọn phòng.</Text>}
    {validTravelDates(trip.checkIn, trip.checkOut) && trip.guests > 0 &&
      <View style={styles.section}><CatalogList /></View>}
  </LiveScreen>;
}

export function LiveStayDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { favoriteIds, token, toggleFavorite, setTrip, checkFavoriteStatus } = useLiveState();
  const [detail, setDetail] = useState<ApiAccommodationDetail | null>(null);
  const [reviews, setReviews] = useState<ApiReview[]>([]);
  const [reviewPage, setReviewPage] = useState({ number: 0, hasMore: false, total: 0, loading: false });
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true); setError('');
    void stayApi.accommodation(id).then((nextDetail) => {
      if (active) { setDetail(nextDetail); setLoading(false); }
      void stayApi.reviews(id).then((page) => {
        if (!active) return;
        setReviews(page.content);
        setReviewPage({ number: page.number, hasMore: !page.last && page.number + 1 < page.totalPages, total: page.totalElements, loading: false });
      }).catch(() => { if (active) { setReviews([]); setReviewPage({ number: 0, hasMore: false, total: 0, loading: false }); } });
      if (token) void checkFavoriteStatus([id]).catch(() => undefined);
    }).catch((failure) => { if (active) { setError(failure instanceof Error ? failure.message : 'Không thể tải chỗ ở.'); setLoading(false); } });
    return () => { active = false; };
  }, [id, token, checkFavoriteStatus]);
  const loadMoreReviews = () => {
    if (reviewPage.loading || !reviewPage.hasMore) return;
    setReviewPage((current) => ({ ...current, loading: true }));
    void stayApi.reviews(id, { page: reviewPage.number + 1 }).then((page) => {
      setReviews((current) => [...current, ...page.content.filter((item) => !current.some((old) => old.id === item.id))]);
      setReviewPage({ number: page.number, hasMore: !page.last && page.number + 1 < page.totalPages, total: page.totalElements, loading: false });
    }).catch(() => setReviewPage((current) => ({ ...current, loading: false })));
  };
  return <LiveScreen title={detail?.accommodation.name || 'Chi tiết chỗ ở'} back>
    {loading ? <LiveMessage text="Đang tải chi tiết…" loading /> : error ? <LiveMessage text={error} /> : detail && <>
      {!!actionError && <LiveMessage text={actionError} />}
      {detail.images[0]?.url ? <Image source={{ uri: detail.images[0].url }} style={styles.hero} resizeMode="cover" /> : <View style={[styles.hero, styles.noImage]}><Text style={styles.hint}>Chưa có ảnh</Text></View>}
      <Text style={styles.address}>{detail.accommodation.address || 'Địa chỉ chưa cập nhật'}</Text>
      <Text style={styles.description}>{detail.accommodation.description || 'Chưa có mô tả.'}</Text>
      <Text style={styles.price}>Giá tham khảo từ {formatVnd(detail.accommodation.basePrice)} / đêm</Text>
      {detail.features.length > 0 && <Text style={styles.description}>Tiện ích: {detail.features.map((item) => item.name).join(' · ')}</Text>}
      <LiveButton title="Xem phòng trống" onPress={() => {
        setTrip((current) => ({ ...current, accommodationId: detail.accommodation.id, roomId: '' }));
        router.push(`/room/select?id=${detail.accommodation.id}` as never);
      }} />
      <LiveButton secondary title={favoriteIds.includes(detail.accommodation.id) ? 'Bỏ khỏi wishlist' : 'Lưu vào wishlist'} onPress={() => {
        if (!token) { router.push('/auth/demo?mode=login' as never); return; }
        void toggleFavorite(detail.accommodation.id).catch((failure) => setActionError(failure instanceof Error ? failure.message : 'Không thể cập nhật wishlist.'));
      }} />
      <Text style={styles.sectionTitle}>Đánh giá ({reviewPage.total || reviews.length})</Text>
      {reviews.length === 0 ? <Text style={styles.hint}>Chưa có đánh giá.</Text> : reviews.map((review) =>
        <View key={review.id} style={styles.review}><Text style={styles.reviewRating}>{'★'.repeat(review.rating)}</Text><Text style={styles.description}>{review.comment}</Text></View>)}
      {reviewPage.hasMore && <LiveButton secondary title={reviewPage.loading ? 'Đang tải…' : 'Xem thêm đánh giá'} disabled={reviewPage.loading} onPress={loadMoreReviews} />}
    </>}
  </LiveScreen>;
}

export function LiveRoomSelectionScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { trip, setTrip } = useLiveState();
  const accommodationId = id || trip.accommodationId;
  const [rooms, setRooms] = useState<ApiRoom[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [roomPage, setRoomPage] = useState({ number: 0, hasMore: false, loadingMore: false });
  const roomsGen = useRef(0);
  const valid = validTravelDates(trip.checkIn, trip.checkOut) && trip.guests >= 1;
  useEffect(() => {
    const gen = ++roomsGen.current;
    if (!accommodationId || !valid) { setRooms([]); setRoomPage({ number: 0, hasMore: false, loadingMore: false }); return; }
    let active = true;
    setLoading(true); setError('');
    setRoomPage({ number: 0, hasMore: false, loadingMore: false });
    void stayApi.rooms(accommodationId, trip.checkIn, trip.checkOut, trip.guests)
      .then((page) => {
        if (!active || roomsGen.current !== gen) return;
        setRooms(page.content);
        setRoomPage({ number: page.number, hasMore: !page.last && page.number + 1 < page.totalPages, loadingMore: false });
      })
      .catch((failure) => { if (active && roomsGen.current === gen) setError(failure instanceof Error ? failure.message : 'Không thể tải phòng.'); })
      .finally(() => { if (active && roomsGen.current === gen) setLoading(false); });
    return () => { active = false; if (roomsGen.current === gen) roomsGen.current += 1; };
  }, [accommodationId, trip.checkIn, trip.checkOut, trip.guests, valid]);
  const loadMoreRooms = () => {
    if (roomPage.loadingMore || !roomPage.hasMore) return;
    const gen = roomsGen.current;
    setRoomPage((current) => ({ ...current, loadingMore: true }));
    void stayApi.rooms(accommodationId, trip.checkIn, trip.checkOut, trip.guests, { page: roomPage.number + 1 }).then((page) => {
      if (roomsGen.current !== gen) return;
      setRooms((current) => [...current, ...page.content.filter((item) => !current.some((old) => old.id === item.id))]);
      setRoomPage({ number: page.number, hasMore: !page.last && page.number + 1 < page.totalPages, loadingMore: false });
    }).catch((failure) => {
      if (roomsGen.current !== gen) return;
      setError(failure instanceof Error ? failure.message : 'Không thể tải thêm phòng.');
      setRoomPage((current) => ({ ...current, loadingMore: false }));
    });
  };
  return <LiveScreen title="Chọn phòng" back>
    <View style={styles.row}>
      <View style={styles.flex}><LiveField label="Nhận phòng" value={trip.checkIn} onChangeText={(checkIn) => setTrip((current) => ({ ...current, checkIn }))} /></View>
      <View style={styles.flex}><LiveField label="Trả phòng" value={trip.checkOut} onChangeText={(checkOut) => setTrip((current) => ({ ...current, checkOut }))} /></View>
    </View>
    <LiveField label="Số khách" value={String(trip.guests)} keyboardType="numeric" onChangeText={(value) => setTrip((current) => ({ ...current, guests: Number(value) || 0 }))} />
    {!valid ? <LiveMessage text="Ngày nhận phòng/trả phòng hoặc số khách không hợp lệ." /> :
      loading ? <LiveMessage text="Đang kiểm tra phòng…" loading /> : error ? <LiveMessage text={error} /> :
        rooms.length === 0 ? <LiveMessage text="Không có phòng trống cho ngày đã chọn." /> : rooms.map((room) =>
          <View key={room.id} style={styles.room}>
            <Text style={styles.roomTitle}>{room.name}</Text>
            {!!room.description && <Text style={styles.description}>{room.description}</Text>}
            <Text style={styles.price}>{formatVnd(room.price)} / đêm</Text>
            <LiveButton title="Chọn phòng này" disabled={room.price == null || room.price <= 0} onPress={() => {
              setTrip((current) => ({ ...current, accommodationId, roomId: room.id }));
              router.push('/booking/checkout');
            }} />
          </View>)}
    {valid && !loading && !error && roomPage.hasMore && <LiveButton secondary title={roomPage.loadingMore ? 'Đang tải…' : 'Xem thêm phòng'} disabled={roomPage.loadingMore} onPress={loadMoreRooms} />}
  </LiveScreen>;
}

const styles = StyleSheet.create({
  subheading: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, marginBottom: 12 },
  section: { marginTop: 22 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  hint: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 20, marginBottom: 10 },
  address: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 15, marginBottom: 14 },
  description: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 15, lineHeight: 23, marginBottom: 12 },
  price: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.bold, fontSize: 17, marginBottom: 12 },
  hero: { width: '100%', height: 220, borderRadius: 18, marginBottom: 16 },
  noImage: { backgroundColor: COLORS.bgSecondary, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: 20, marginTop: 24, marginBottom: 12 },
  review: { padding: 14, backgroundColor: COLORS.bgSurface, borderRadius: 14, marginBottom: 10 },
  reviewRating: { color: COLORS.primary, fontSize: 17, marginBottom: 5 },
  room: { backgroundColor: COLORS.bgSurface, borderRadius: 18, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: COLORS.borderLight },
  roomTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 19, marginBottom: 8 },
});
