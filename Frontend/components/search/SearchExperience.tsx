import { AppTextInput as TextInput } from '../ui/AppTextInput';
import { AppText as Text } from '../ui/AppText';
import { useScreenLayout } from '../ui/useScreenLayout';
import { MotionScreen } from '../ui/MotionScreen';
import { useUserWindowDimensions } from '../ui/useUserWindowDimensions';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Map, MapPin, Search, SlidersHorizontal, Star, X } from '../../constants/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetWrapper } from '../ui/BottomSheetWrapper';
import { Button } from '../ui/Button';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';
import { SearchResultCard } from './SearchResultCard';
import { STAY_CATALOG } from '../../constants/stayCatalog';
import { useBookingDraft } from '../../state/AppState';
import { SearchFilters, dateKey, parseTravelDate, travelNights, validTravelDates, formatDateRange, formatMoney, filterCatalog } from '../../utils/frontendState';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { Stay } from '../../types/stay';
import { useLiveState } from '../../state/LiveState';
import type { BookingDraft } from '../../utils/frontendState';
import { catalogQuery, emptyCatalogFilters, validPriceRange, type CatalogFilters } from './catalogSelection';
import { LIVE_SEARCH_SORT_OPTIONS, resolveLiveSearchSort, type LiveSortPresetId } from '../../utils/frontendFlows';
import { useGuestCatalog, useCatalogMetadata } from './useGuestCatalog';
import { LoadingSkeleton, RefreshStatus } from '../ui/AsyncFeedback';
import { LiveMessage } from '../live/LiveUi';
import { Input } from '../ui/Input';
import { PropertyFavorite } from '../home/PropertyCardData';

type Sheet = 'criteria' | 'destination' | 'dates' | 'guests' | 'filters' | null;
type StayType = Stay['type'];
type SortBy = 'recommended' | 'price' | 'rating';
const TYPES: { value: StayType; label: string }[] = [
  { value: 'Hotel', label: 'Khách sạn' }, { value: 'Homestay', label: 'Homestay' },
  { value: 'Resort', label: 'Khu nghỉ dưỡng' }, { value: 'Villas', label: 'Biệt thự' },
];
const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'recommended', label: "Phù hợp nhất" },
  { value: 'price', label: "Giá tăng dần" },
  { value: 'rating', label: "Đánh giá cao nhất" },
];
const MAX_DEMO_PRICE_VND = 10_000_000;
const PRICE_STOPS = [
  { position: 0, price: 0 },
  { position: 20, price: 500_000 },
  { position: 27.19, price: 1_000_000 },
  { position: 62.82, price: 2_500_000 },
  { position: 70, price: 3_500_000 },
  { position: 100, price: MAX_DEMO_PRICE_VND },
];
const priceForPosition = (position: number) => {
  for (let index = 1; index < PRICE_STOPS.length; index += 1) {
    const from = PRICE_STOPS[index - 1];
    const to = PRICE_STOPS[index];
    if (position <= to.position) return from.price + ((position - from.position) / (to.position - from.position)) * (to.price - from.price);
  }
  return MAX_DEMO_PRICE_VND;
};
const DESTINATIONS = [
  { city: 'Đà Nẵng, Việt Nam', country: 'Việt Nam', recent: true },
  { city: 'Đà Lạt, Việt Nam', country: 'Việt Nam', recent: false },
  { city: 'Hội An, Việt Nam', country: 'Việt Nam', recent: false },
  { city: 'Phú Quốc, Việt Nam', country: 'Việt Nam', recent: false },
];
const normalHeaderBackAsset = require('../../assets/figma/search-completion/13-1213-header-back.svg');
const normalHeaderMapAsset = require('../../assets/figma/search-completion/13-1213-header-map.svg');
const MONTH_FORMAT = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric' });
const MONTH_SHORT_FORMAT = new Intl.DateTimeFormat('vi-VN', { month: 'short' });
const dateLabel = (start: Date | null, end: Date | null) => !start ? "Chọn ngày lưu trú" : end ? `${start.getDate()} ${MONTH_SHORT_FORMAT.format(start)} — ${end.getDate()} ${MONTH_SHORT_FORMAT.format(end)}` : `${start.getDate()} ${MONTH_SHORT_FORMAT.format(start)} — Chọn ngày trả phòng`;
const criteriaDateLabel = (start: Date | null, end: Date | null) => start && end ? formatDateRange(dateKey(start), dateKey(end)) : "Chọn ngày lưu trú";

type SearchDraft = Pick<BookingDraft, 'adults' | 'children' | 'rooms' | 'checkIn' | 'checkOut'>;
export function SearchExperience() {
  const { draft, patchDraft, beginBooking } = useBookingDraft();
  return <SearchForm draft={draft} patchDraft={patchDraft} beginBooking={beginBooking} />;
}

export function LiveSearchExperience() {
  const { trip, setTrip } = useLiveState();
  return <SearchForm live draft={{ checkIn: trip.checkIn, checkOut: trip.checkOut, adults: trip.guests, children: 0, rooms: 1 }}
    patchDraft={(next) => setTrip((old) => ({ ...old, checkIn: next.checkIn, checkOut: next.checkOut,
      guests: next.adults + next.children, accommodationId: '', roomId: '' }))} />;
}

function SearchForm({ draft, patchDraft, beginBooking, live = false }: {
  draft: SearchDraft; patchDraft: (draft: SearchDraft) => void;
  beginBooking?: (id: string, roomId?: string) => void; live?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [catalogFilters, setCatalogFilters] = useState(emptyCatalogFilters);
  const [editingFilters, setEditingFilters] = useState(emptyCatalogFilters);
  const [liveSort, setLiveSort] = useState<LiveSortPresetId>('newest');
  const [editingLiveSort, setEditingLiveSort] = useState<LiveSortPresetId>('newest');
  const [searchError, setSearchError] = useState('');
  const { entry, category, typeId } = useLocalSearchParams<{ entry?: string; category?: string; typeId?: string }>();
  const { height, width, fontScale } = useUserWindowDimensions();
  const { gutter } = useScreenLayout();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [destinationQuery, setDestinationQuery] = useState('');
  const [destination, setDestination] = useState('');
  const [adults, setAdults] = useState(draft.adults);
  const [children, setChildren] = useState(draft.children);
  const [rooms, setRooms] = useState(draft.rooms);
  const [start, setStart] = useState<Date | null>(parseTravelDate(draft.checkIn));
  const [end, setEnd] = useState<Date | null>(parseTravelDate(draft.checkOut));
  const today = new Date();
  const maxGuests = live ? 100 : 12;
  const pickerSnapshot = useRef({ adults, children, rooms, start, end });
  const openPicker = (next: 'dates' | 'guests') => {
    pickerSnapshot.current = { adults, children, rooms, start, end };
    if (next === 'dates') {
      const first = start ?? today;
      setMonthOffset(Math.max(0, (first.getFullYear() - today.getFullYear()) * 12 + first.getMonth() - today.getMonth()));
    }
    setSheet(next);
  };
  const cancelPicker = () => {
    const saved = pickerSnapshot.current;
    setAdults(saved.adults); setChildren(saved.children); setRooms(saved.rooms);
    setStart(saved.start); setEnd(saved.end); setSearchError(''); setSheet('criteria');
  };
  const [monthOffset, setMonthOffset] = useState(0);
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState(MAX_DEMO_PRICE_VND);
  const [minPosition, setMinPosition] = useState(0);
  const [maxPosition, setMaxPosition] = useState(100);
  const [rating, setRating] = useState(0);
  const [types, setTypes] = useState<StayType[]>([]);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<SortBy>('recommended');
  const [applied, setApplied] = useState<SearchFilters>({ destination: '', adults: draft.adults, children: draft.children, rooms: draft.rooms, minPrice: 0, maxPrice: MAX_DEMO_PRICE_VND, rating: 0, types: [], amenities: [], sortBy: 'recommended' });
  useEffect(() => {
    if (category !== 'all' && !TYPES.some((item) => item.value === category)) return;
    const selected: StayType[] = category === 'all' ? [] : [category as StayType];
    setTypes(selected);
    setApplied((current) => ({ ...current, types: selected }));
  }, [category]);
  useEffect(() => {
    if (!live || !typeId) return;
    const id = typeId === 'all' ? '' : typeId;
    setCatalogFilters((current) => ({ ...current, typeId: id }));
    setEditingFilters((current) => ({ ...current, typeId: id }));
    router.setParams({ typeId: undefined });
  }, [live, typeId]);
  useEffect(() => {
    if (!live) return;
    setStart(parseTravelDate(draft.checkIn)); setEnd(parseTravelDate(draft.checkOut));
    setAdults(draft.adults);
  }, [live, draft.checkIn, draft.checkOut, draft.adults]);
  const appliedPositions = useRef({ min: 0, max: 100 });
  const [sortMenuVisible, setSortMenuVisible] = useState(false);
  const filterScrollRef = useRef<ScrollViewInstance>(null);
  const priceTrackWidth = useRef(334);
  const priceTrackX = useRef(28);
  const priceTrackRef = useRef<ViewInstance>(null);
  const pricePositions = useRef({ min: 0, max: 100 });
  const activePriceThumb = useRef<'min' | 'max'>('min');
  const setPriceAt = (pageX: number) => {
    const position = Math.max(0, Math.min(100, ((pageX - priceTrackX.current) / priceTrackWidth.current) * 100));
    if (activePriceThumb.current === 'min') {
      const next = Math.min(position, pricePositions.current.max - 3);
      pricePositions.current.min = next;
      setMinPosition(next);
      setMinPrice(Math.max(0, Math.min(MAX_DEMO_PRICE_VND, Math.round(priceForPosition(next) / 50_000) * 50_000)));
    } else {
      const next = Math.max(position, pricePositions.current.min + 3);
      pricePositions.current.max = next;
      setMaxPosition(next);
      setMaxPrice(Math.max(0, Math.min(MAX_DEMO_PRICE_VND, Math.round(priceForPosition(next) / 50_000) * 50_000)));
    }
  };
  const priceResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      const position = ((event.nativeEvent.pageX - priceTrackX.current) / priceTrackWidth.current) * 100;
      activePriceThumb.current = Math.abs(position - pricePositions.current.min) <= Math.abs(position - pricePositions.current.max) ? 'min' : 'max';
      setPriceAt(event.nativeEvent.pageX);
    },
    onPanResponderMove: (_, gesture) => setPriceAt(gesture.moveX),
  })).current;
  useEffect(() => {
    if (entry === 'criteria' || entry === 'filters' || entry === 'destination') {
      setSheet(entry);
      router.setParams({ entry: undefined, origin: undefined });
    }
  }, [entry]);
  useEffect(() => {
    setSortMenuVisible(false);
  }, [sheet]);

  const resetFilters = () => {
    pricePositions.current = { min: 0, max: 100 };
    setMinPosition(0);
    setMaxPosition(100);
    setMinPrice(0);
    setMaxPrice(MAX_DEMO_PRICE_VND);
    setRating(0);
    setTypes([]);
    setAmenities([]);
    setSortBy('recommended');
    setSortMenuVisible(false);
  };

  const results = useMemo(() => live ? [] : filterCatalog(STAY_CATALOG, applied), [live, applied]);
  const month = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
  const emptyDays = (month.getDay() + 6) % 7;
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: emptyDays + dayCount }, (_, index) => index - emptyDays + 1);
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, index) => days.slice(index * 7, index * 7 + 7));
  const daySize = Math.min(48, (width - 40) / 7);
  const dayHeight = Math.max(48, Math.ceil(24 * fontScale) + 16);
  const nights = start && end ? Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000) : null;
  const apply = () => {
    if (!start || !end || !validTravelDates(dateKey(start), dateKey(end))) { setSearchError("Chọn ngày nhận phòng từ hôm nay và ngày trả phòng sau đó."); setSheet('dates'); return; }
    if (live && travelNights(dateKey(start), dateKey(end)) > 365) {
      setSearchError("Chọn kỳ lưu trú không quá 365 đêm."); setSheet('dates'); return;
    }
    if (live && !validPriceRange(editingFilters)) { setSheet('filters'); return; }
    if (live) { setCatalogFilters(editingFilters); setLiveSort(editingLiveSort); }
    setApplied({ destination, adults, children, rooms, minPrice, maxPrice, rating, types: [...types], amenities: [...amenities], sortBy });
    appliedPositions.current = { min: minPosition, max: maxPosition };
    patchDraft({ checkIn: dateKey(start), checkOut: dateKey(end), adults, children, rooms });
    setSearchError(''); setSheet(null);
  };
  const closeSheet = () => {
    setEditingFilters(catalogFilters);
    setEditingLiveSort(liveSort);
    setDestination(applied.destination); setAdults(live ? draft.adults : applied.adults); setChildren(applied.children); setRooms(applied.rooms);
    setMinPrice(applied.minPrice); setMaxPrice(applied.maxPrice); setRating(applied.rating); setTypes([...applied.types]); setAmenities([...applied.amenities]); setSortBy(applied.sortBy);
    pricePositions.current = { ...appliedPositions.current }; setMinPosition(appliedPositions.current.min); setMaxPosition(appliedPositions.current.max);
    setStart(parseTravelDate(draft.checkIn)); setEnd(parseTravelDate(draft.checkOut)); setSearchError(''); setSheet(null);
  };
  const chooseDate = (day: number) => {
    const selected = new Date(month.getFullYear(), month.getMonth(), day);
    if (dateKey(selected) < dateKey(new Date())) return;
    if (!start || end || selected <= start) { setStart(selected); setEnd(null); } else setEnd(selected);
  };
  const toggleType = (type: StayType) => setTypes((previous) => previous.includes(type) ? previous.filter((item) => item !== type) : [...previous, type]);
  const toggleAmenity = (amenity: string) => setAmenities((previous) => previous.includes(amenity) ? previous.filter((item) => item !== amenity) : [...previous, amenity]);
  const selectedSort = SORT_OPTIONS.find((option) => option.value === sortBy)!;
  const criteriaDates = sheet ? criteriaDateLabel(start, end) : formatDateRange(draft.checkIn, draft.checkOut);
  const availableDestinations = (live ? [] : DESTINATIONS).filter((item) => item.city.toLowerCase().includes(destinationQuery.trim().toLowerCase()) || item.country.toLowerCase().includes(destinationQuery.trim().toLowerCase()));

  return <MotionScreen style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}>
      <Pressable style={s.iconButton} accessibilityRole="button" accessibilityLabel="Về trang chủ" onPress={() => router.replace('/')}>
        <Se121SharedAsset source={normalHeaderBackAsset} width={16} nativeFallback={<ArrowLeft size={16} color={COLORS.primary} />} />
      </Pressable>
      <Pressable style={s.headerCenter} accessibilityRole="button" accessibilityLabel="Sửa thông tin tìm kiếm" onPress={() => setSheet('criteria')}><Text style={s.headerTitle}>{applied.destination || "Tất cả điểm đến"}</Text><Text style={s.headerSubtitle}>{criteriaDates} · {live ? draft.adults : applied.adults + applied.children} khách · {applied.rooms} phòng</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Đổi điểm đến" onPress={() => setSheet('destination')} style={s.iconButton}><Se121SharedAsset source={normalHeaderMapAsset} width={18} nativeFallback={<Map size={18} color={COLORS.primary} />} /></Pressable>
    </View>
    {live ? <LiveSearchResults destination={applied.destination} filters={catalogFilters} sortPreset={liveSort} onSelectSort={(next) => { setLiveSort(next); setEditingLiveSort(next); }} onChangeSearch={() => setSheet('criteria')} /> :
      <FlatList ListHeaderComponent={<Text style={{ color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, marginBottom: 16 }}>{results.length} chỗ ở · {applied.destination || "Tất cả điểm đến"}</Text>} data={results} keyExtractor={(item) => item.id} renderItem={({ item }) => <SearchResultCard stay={item} onPress={() => { beginBooking?.(item.id, item.matchedTierId); router.push(`/room/${item.id}` as never); }} />} contentContainerStyle={[s.list, { paddingHorizontal: gutter }]} showsVerticalScrollIndicator={false} ListEmptyComponent={<View style={s.empty}><Text style={s.emptyTitle}>Không tìm thấy chỗ ở</Text><Text style={s.emptyDescription}>Thử điểm đến khác hoặc thay đổi ngày lưu trú.</Text><Button title="Đổi tìm kiếm" size="md" fullWidth onPress={() => { resetFilters(); setSheet('criteria'); }} style={s.emptyButton} /></View>} />}
    {(live || results.length > 0) && <Pressable style={s.filterFab} accessibilityRole="button" accessibilityLabel="Mở bộ lọc" onPress={() => setSheet('filters')}><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/search-fab.svg')} width={18} nativeFallback={<SlidersHorizontal size={18} color={COLORS.onPrimary} />} /><Text style={s.filterFabText}>Bộ lọc</Text></Pressable>}

    <BottomSheetWrapper visible={sheet !== null} onClose={closeSheet} variant={sheet === 'criteria' ? 'searchCriteria' : sheet === 'filters' ? 'searchFilters' : sheet === 'destination' ? 'searchDestination' : sheet === 'dates' ? 'searchDates' : sheet === 'guests' ? 'searchGuests' : undefined}>
      {sheet === 'criteria' && <View style={s.criteriaBody}>
        <Text style={s.criteriaTitle}>Tìm chỗ ở</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Chọn điểm đến" style={s.tile} onPress={() => setSheet('destination')}><Text style={s.tileLabel}>Điểm đến</Text><Text style={s.tileText}>{destination || "Tất cả điểm đến"}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Chọn ngày" style={s.tile} onPress={() => openPicker('dates')}><Text style={s.tileLabel}>Ngày lưu trú</Text><Text style={s.tileText}>{criteriaDates}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Chọn số khách và phòng" style={s.tile} onPress={() => openPicker('guests')}><Text style={s.tileLabel}>Khách và phòng</Text><Text style={s.tileText}>{live ? `${adults} khách · 1 phòng` : `${adults} người lớn · ${children} trẻ em · ${rooms} phòng`}</Text></Pressable>
        <Button title="Tìm chỗ ở" size="md" fullWidth onPress={apply} /><Pressable style={s.cancel} onPress={closeSheet} accessibilityRole="button"><Text style={s.cancelText}>Hủy</Text></Pressable>
      </View>}
      {sheet === 'destination' && <View style={s.sheetBody}>
        <Text style={s.pickerTitle}>Chọn điểm đến</Text>
        <View style={s.searchField}><Search size={20} color={COLORS.inkSubtle} /><TextInput value={destinationQuery} maxLength={live ? 200 : undefined} onChangeText={setDestinationQuery} placeholder="Tìm thành phố, quốc gia hoặc chỗ ở" placeholderTextColor={COLORS.inkSubtle} style={s.searchInput} />{destinationQuery.length > 0 && <Pressable onPress={() => setDestinationQuery('')} accessibilityLabel="Xóa điểm đến đang nhập" accessibilityRole="button" style={s.iconButton}><X size={20} color={COLORS.inkSubtle} /></Pressable>}</View>
        {!!destinationQuery.trim() && <Pressable accessibilityRole="button" accessibilityLabel={`Tìm ${destinationQuery.trim()}`} style={s.destinationRow} onPress={() => { setDestination(destinationQuery.trim()); setDestinationQuery(''); setSheet('criteria'); }}><Search size={20} color={COLORS.primary} style={{ flexShrink: 0 }} /><Text style={s.destinationName}>Tìm “{destinationQuery.trim()}”</Text></Pressable>}
        {live && <Pressable accessibilityRole="button" style={s.destinationRow} onPress={() => { setDestination(''); setDestinationQuery(''); setSheet('criteria'); }}>
          <MapPin size={20} color={COLORS.primary} /><Text style={s.destinationName}>Tất cả điểm đến</Text>
        </Pressable>}
        <ScrollView style={s.destinationScroll} contentContainerStyle={s.destinationList} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {availableDestinations.some((item) => item.recent) && <Text style={s.smallLabel}>Tìm kiếm gần đây</Text>}
          {availableDestinations.filter((item) => item.recent).map((item) => <Pressable key={item.city} style={s.destinationRow} onPress={() => { setDestination(item.city); setDestinationQuery(''); setSheet('criteria'); }} accessibilityRole="button" accessibilityLabel={item.city}><MapPin size={20} color={COLORS.primary} /><View style={s.destinationCopy}><Text numberOfLines={1} style={s.destinationName}>{item.city}</Text><Text numberOfLines={1} style={s.destinationProvince}>{item.country}</Text></View></Pressable>)}
          {availableDestinations.some((item) => !item.recent) && <Text style={s.smallLabel}>Gợi ý điểm đến</Text>}
          {availableDestinations.filter((item) => !item.recent).map((item) => <Pressable key={item.city} style={s.destinationRow} onPress={() => { setDestination(item.city); setDestinationQuery(''); setSheet('criteria'); }} accessibilityRole="button" accessibilityLabel={item.city}><MapPin size={20} color={COLORS.primary} /><View style={s.destinationCopy}><Text numberOfLines={1} style={s.destinationName}>{item.city}</Text><Text numberOfLines={1} style={s.destinationProvince}>{item.country}</Text></View></Pressable>)}
        </ScrollView>
      </View>}
      {sheet === 'dates' && <View style={s.sheetBody}>
        <Text style={s.pickerTitle}>Chọn ngày lưu trú</Text>
        <View style={s.monthBar}><Pressable style={s.monthButton} accessibilityRole="button" accessibilityLabel="Tháng trước" disabled={monthOffset === 0} accessibilityState={{ disabled: monthOffset === 0 }} onPress={() => setMonthOffset(Math.max(0, monthOffset - 1))} aria-disabled={monthOffset === 0}><ChevronLeft size={18} color={COLORS.primary} /></Pressable><Text style={s.monthText}>{MONTH_FORMAT.format(month)}</Text><Pressable style={s.monthButton} accessibilityRole="button" accessibilityLabel="Tháng sau" onPress={() => setMonthOffset(monthOffset + 1)}><ChevronRight size={18} color={COLORS.primary} /></Pressable></View>
        <View style={s.weekdays}>{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day, index) => <Text key={`${day}-${index}`} style={[s.weekday, { width: daySize }]}>{day}</Text>)}</View>
        <View style={s.calendar}>{weeks.map((week, weekIndex) => <View key={weekIndex} style={s.week}>{Array.from({ length: 7 }, (_, index) => { const day = week[index] ?? 0; const date = new Date(month.getFullYear(), month.getMonth(), day); const active = day > 0 && (start?.getTime() === date.getTime() || end?.getTime() === date.getTime()); const between = day > 0 && start && end && date > start && date < end; return <Pressable key={index} accessibilityRole="button" accessibilityLabel={day > 0 ? dateKey(date) : undefined} accessibilityState={{ disabled: day < 1 || dateKey(date) < dateKey(new Date()), selected: active }} disabled={day < 1 || dateKey(date) < dateKey(new Date())} onPress={() => chooseDate(day)} style={[s.day, { width: daySize, minHeight: dayHeight }, active && s.dayActive, between && s.dayBetween]} aria-disabled={day < 1 || dateKey(date) < dateKey(new Date())} aria-pressed={active}><Text style={[s.dayText, day > 0 && dateKey(date) < dateKey(new Date()) && { opacity: 0.3 }, (active || between) && s.dayTextSelected, active && s.dayTextActive]}>{day > 0 ? day : ''}</Text></Pressable>; })}</View>)}</View>
        {!!searchError && <Text accessibilityRole="alert" style={{ color: COLORS.error, marginBottom: 8 }}>{searchError}</Text>}<View style={s.dateSummary}><View style={s.dateSummaryCopy}><Text style={s.dateSummaryRange}>{dateLabel(start, end)}</Text>{nights !== null && <Text style={s.dateSummaryNights}>{nights} đêm</Text>}</View>{start && <Text style={s.dateSummaryYear}>{start.getFullYear()}{end && end.getFullYear() !== start.getFullYear() ? `–${end.getFullYear()}` : ''}</Text>}</View><Button title="Áp dụng" size="md" fullWidth textStyle={s.pickerApplyText} disabled={!start || !end || !validTravelDates(dateKey(start), dateKey(end))} onPress={() => setSheet('criteria')} /><Pressable hitSlop={{ top: 6, bottom: 6 }} style={s.pickerCancel} onPress={cancelPicker} accessibilityRole="button"><Text style={s.pickerCancelText}>Hủy</Text></Pressable>
      </View>}
      {sheet === 'guests' && <View style={s.sheetBody}>
        <Text style={s.pickerTitle}>Khách và phòng</Text>
        {(live ? [{ label: "Khách", hint: "Số khách ở chung một phòng", value: adults, minimum: 1, setter: setAdults }] : [{ label: "Người lớn", hint: "Từ 18 tuổi", value: adults, minimum: 1, setter: setAdults }, { label: "Trẻ em", hint: "Dưới 18 tuổi", value: children, minimum: 0, setter: setChildren }, { label: "Phòng", hint: "Số phòng cần đặt", value: rooms, minimum: 1, setter: setRooms }]).map(({ label, hint, value, minimum, setter }) => <View key={label} style={s.counterRow}><View style={s.counterCopy}><Text style={s.tileText}>{label}</Text><Text style={s.counterHint}>{hint}</Text></View><View style={s.counterControls}><Pressable accessibilityRole="button" accessibilityLabel={`Giảm số ${label.toLocaleLowerCase('vi-VN')}`} accessibilityState={{ disabled: value <= minimum }} disabled={value <= minimum} hitSlop={6} style={s.counterButton} onPress={() => setter(Math.max(minimum, value - 1))} aria-disabled={value <= minimum}><Text style={s.counterSymbol}>−</Text></Pressable><Text style={s.counterValue}>{value}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Tăng số ${label.toLocaleLowerCase('vi-VN')}`} accessibilityState={{ disabled: value >= maxGuests }} disabled={value >= maxGuests} hitSlop={6} style={s.counterButton} onPress={() => setter(Math.min(maxGuests, value + 1))} aria-disabled={value >= maxGuests}><Text style={s.counterSymbol}>+</Text></Pressable></View></View>)}
        <Button title="Áp dụng" size="md" fullWidth textStyle={s.pickerApplyText} onPress={() => setSheet('criteria')} /><Pressable hitSlop={{ top: 6, bottom: 6 }} style={s.pickerCancel} onPress={cancelPicker} accessibilityRole="button"><Text style={s.pickerCancelText}>Hủy</Text></Pressable>
      </View>}
      {sheet === 'filters' && live && <LiveFilterSheet value={editingFilters} change={setEditingFilters} sortPreset={editingLiveSort} changeSort={setEditingLiveSort} apply={apply} />}
      {sheet === 'filters' && !live && <View style={s.filterBody}>
        <View style={s.filterModalHeader}><Text style={s.filterModalTitle}>Bộ lọc</Text><Pressable accessibilityRole="button" hitSlop={8} accessibilityLabel="Đặt lại bộ lọc" style={s.resetButton} onPress={resetFilters}><Text style={s.filterModalReset}>Đặt lại</Text></Pressable></View>
        <ScrollView ref={filterScrollRef} onContentSizeChange={() => { if (sortMenuVisible) filterScrollRef.current?.scrollToEnd({ animated: true }); }} style={{ maxHeight: Math.min(443, height * 0.525) }} contentContainerStyle={s.filterScroll} showsVerticalScrollIndicator={false}>
          <View style={[s.filterSection, s.priceSection]}><Text style={s.sectionTitle}>Khoảng giá</Text>
            <View style={s.priceTrackWrap}><View ref={priceTrackRef} {...priceResponder.panHandlers} onLayout={(event) => { priceTrackWidth.current = event.nativeEvent.layout.width; priceTrackRef.current?.measureInWindow((x) => { priceTrackX.current = x; }); }} accessibilityRole="adjustable" accessibilityLabel={`Khoảng giá từ ${formatMoney(minPrice)} đến ${formatMoney(maxPrice)}`} accessibilityValue={{ min: 0, max: MAX_DEMO_PRICE_VND, now: maxPrice }} accessibilityActions={[{ name: 'increment', label: "Tăng giá tối đa" }, { name: 'decrement', label: "Giảm giá tối đa" }]} onAccessibilityAction={(event) => { const next = Math.max(minPrice, Math.min(MAX_DEMO_PRICE_VND, maxPrice + (event.nativeEvent.actionName === 'increment' ? 100_000 : -100_000))); setMaxPrice(next); const stop = PRICE_STOPS.findIndex((item) => item.price >= next); const upper = PRICE_STOPS[Math.max(1, stop)]; const lower = PRICE_STOPS[Math.max(0, stop - 1)]; const position = lower.position + (next - lower.price) / (upper.price - lower.price) * (upper.position - lower.position); setMaxPosition(position); pricePositions.current.max = position; }} style={s.priceTrack}><View style={s.priceRail} /><View style={[s.priceTrackActive, { left: `${minPosition}%`, right: `${100 - maxPosition}%` }]} /><View style={[s.priceThumb, { left: `${minPosition}%`, marginLeft: -12 }]} /><View style={[s.priceThumb, { left: `${maxPosition}%`, marginLeft: -12 }]} /></View><View style={s.priceEnds}><Text style={s.priceLabel}>{formatMoney(minPrice)}</Text><Text style={s.priceLabel}>{formatMoney(maxPrice)}</Text></View></View>
          </View>
          <View style={s.filterSection}><Text style={s.sectionTitle}>Điểm đánh giá</Text><View style={s.optionWrap}>{[1, 2, 3, 4, 5].map((value) => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: rating === value }} aria-checked={rating === value} onPress={() => setRating(rating === value ? 0 : value)} style={[s.option, s.ratingOption, rating === value && s.starOptionActive]}><Text style={[s.optionText, rating === value && s.optionTextActive]}>{value}</Text><Star width={13.333} height={12.667} fill="none" color={rating === value ? COLORS.onPrimary : COLORS.textMuted} /></Pressable>)}</View></View>
          <View style={s.filterSection}><Text style={s.sectionTitle}>Loại chỗ ở</Text><View style={s.typeOptions}>{TYPES.map(({ value, label }) => <Pressable key={value} accessibilityRole="checkbox" accessibilityState={{ checked: types.includes(value) }} aria-checked={types.includes(value)} style={s.typeRow} onPress={() => toggleType(value)}><View style={[s.checkbox, types.includes(value) && s.checkboxChecked]}>{types.includes(value) && <Check size={20} strokeWidth={2.5} color={COLORS.onPrimary} />}</View><Text style={s.typeText}>{label}</Text></Pressable>)}</View></View>
          <View style={s.filterSection}><Text style={s.sectionTitle}>Tiện ích</Text><View style={s.typeOptions}>{['Wi-Fi', 'Pool', 'Breakfast', 'Parking'].map((amenity) => <Pressable key={amenity} accessibilityRole="checkbox" accessibilityState={{ checked: amenities.includes(amenity) }} aria-checked={amenities.includes(amenity)} style={s.typeRow} onPress={() => toggleAmenity(amenity)}><View style={[s.checkbox, amenities.includes(amenity) && s.checkboxChecked]}>{amenities.includes(amenity) && <Check size={20} strokeWidth={2.5} color={COLORS.onPrimary} />}</View><Text style={s.typeText}>{({ 'Wi-Fi': 'Wi-Fi', Pool: 'Hồ bơi', Breakfast: 'Bữa sáng', Parking: 'Chỗ đậu xe' } as Record<string, string>)[amenity]}</Text></Pressable>)}</View></View>
          <View style={s.filterSection}><Text style={s.sectionTitle}>Sắp xếp</Text><Pressable accessibilityRole="button" accessibilityState={{ expanded: sortMenuVisible }} aria-expanded={sortMenuVisible} accessibilityLabel={`Sắp xếp: ${selectedSort.label}`} onPress={() => setSortMenuVisible((visible) => !visible)} style={s.sortSelect}><Text style={s.sortSelectText}>{selectedSort.label}</Text><View style={sortMenuVisible ? s.sortChevronOpen : undefined}><Se121SharedAsset source={require('../../assets/figma/exhaust-account-completion/filter-caret.svg')} width={12} height={7.4} nativeFallback={<ChevronDown size={12} color={COLORS.inkSubtle} />} /></View></Pressable>{sortMenuVisible && <View style={s.sortMenu}>{SORT_OPTIONS.map((option) => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: option.value === sortBy }} aria-checked={option.value === sortBy} onPress={() => { setSortBy(option.value); setSortMenuVisible(false); }} style={[s.sortMenuOption, option.value === sortBy && s.sortMenuOptionSelected]}><Text style={[s.sortMenuOptionText, option.value === sortBy && s.sortMenuOptionTextSelected]}>{option.label}</Text>{option.value === sortBy && <Check size={18} color={COLORS.primary} />}</Pressable>)}</View>}</View>
        </ScrollView><View style={s.filterFooter}><Button title="Áp dụng bộ lọc" size="lg" fullWidth onPress={apply} /></View>
      </View>}
    </BottomSheetWrapper>
  </MotionScreen>;
}

function LiveSearchResults({ destination, filters, sortPreset, onSelectSort, onChangeSearch }: {
  destination: string;
  filters: CatalogFilters;
  sortPreset: LiveSortPresetId;
  onSelectSort: (next: LiveSortPresetId) => void;
  onChangeSearch: () => void;
}) {
  const { trip } = useLiveState();
  const { gutter } = useScreenLayout();
  const { checkIn, checkOut, guests } = trip;
  const query = useMemo(
    () => ({ ...catalogQuery(destination, { checkIn, checkOut, guests }, filters), ...resolveLiveSearchSort(sortPreset) }),
    [destination, checkIn, checkOut, guests, filters, sortPreset],
  );
  const catalog = useGuestCatalog(query);
  return <FlatList data={catalog.catalog} contentContainerStyle={[s.list, { paddingHorizontal: gutter }]}
    showsVerticalScrollIndicator={false} keyExtractor={(item) => item.id}
    ListHeaderComponent={<>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.liveSortBar}>
        {LIVE_SEARCH_SORT_OPTIONS.map((option) => {
          const selected = option.id === sortPreset;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onSelectSort(option.id)}
              style={[s.liveSortChip, selected && s.liveSortChipActive]}
            >
              <Text style={[s.liveSortChipText, selected && s.liveSortChipTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {catalog.refreshing && <RefreshStatus label="Đang cập nhật kết quả…" />}
      {!!catalog.catalogError && <><LiveMessage text={catalog.catalogError} /><Button title="Tìm lại" onPress={() => void catalog.retry()} /></>}
      {catalog.hasResult && <Text style={s.resultCount}>{catalog.catalog.length}{catalog.catalogHasMore ? '+' : ''} chỗ ở · {destination || "Tất cả điểm đến"}</Text>}
      {!!catalog.actionError && <><LiveMessage text={catalog.actionError} /><Button title="Cập nhật danh sách đã lưu" onPress={catalog.retryFavorites} /></>}
    </>}
    renderItem={({ item }) => <View>
      <SearchResultCard accommodation={item} onPress={() => catalog.open(item)} />
      <PropertyFavorite id={item.id} style={s.resultFavorite} action={{ saved: catalog.favoriteIds.includes(item.id),
        disabled: catalog.disableSave, onPress: () => void catalog.save(item.id) }} />
    </View>}
    ListEmptyComponent={catalog.catalogLoading ? <LoadingSkeleton label="Đang tìm chỗ ở…" variant="list" />
      : catalog.catalogError || catalog.refreshing ? undefined :
      <View style={s.empty}><Text style={s.emptyTitle}>Không tìm thấy chỗ ở</Text><Text style={s.emptyDescription}>Thử điểm đến, ngày lưu trú hoặc bộ lọc khác.</Text>
        <Button title="Đổi tìm kiếm" onPress={onChangeSearch} /></View>}
    ListFooterComponent={catalog.catalogHasMore ? <>
      {!!catalog.moreError && <LiveMessage text={catalog.moreError} />}
      <Button title={catalog.moreError ? "Thử tải thêm" : "Xem thêm chỗ ở"} disabled={catalog.refreshing}
        loading={catalog.loadingMore} onPress={() => void catalog.loadMore()} />
    </> : undefined} />;
}

function LiveFilterSheet({ value, change, sortPreset, changeSort, apply }: {
  value: CatalogFilters;
  change: (next: CatalogFilters) => void;
  sortPreset: LiveSortPresetId;
  changeSort: (next: LiveSortPresetId) => void;
  apply: () => void;
}) {
  const metadata = useCatalogMetadata();
  const valid = validPriceRange(value);
  return <View style={s.filterBody}>
    <View style={s.filterModalHeader}><Text style={s.filterModalTitle}>Bộ lọc</Text>
      <Pressable accessibilityRole="button" style={s.resetButton} onPress={() => { change(emptyCatalogFilters); changeSort('newest'); }}><Text style={s.filterModalReset}>Đặt lại</Text></Pressable></View>
    <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={s.filterScroll} showsVerticalScrollIndicator={false}>
      <View style={s.filterSection}><Text style={s.sectionTitle}>Sắp xếp kết quả</Text><View style={s.optionWrap}>
        {LIVE_SEARCH_SORT_OPTIONS.map((option) => <Button key={option.id} title={option.label} size="sm" variant={option.id === sortPreset ? 'primary' : 'outline'}
          onPress={() => changeSort(option.id)} />)}
      </View></View>
      <View style={s.filterSection}><Text style={s.sectionTitle}>Giá mỗi đêm (VND)</Text>
        <Input label="Thấp nhất" keyboardType="numeric" value={value.minPrice} onChangeText={(minPrice) => change({ ...value, minPrice })} />
        <Input label="Cao nhất" keyboardType="numeric" value={value.maxPrice} onChangeText={(maxPrice) => change({ ...value, maxPrice })} />
        {!valid && <Text accessibilityRole="alert" style={s.invalid}>Nhập số tiền nguyên; giá cao nhất không được nhỏ hơn giá thấp nhất.</Text>}
      </View>
      {metadata.error ? <><LiveMessage text={metadata.error} /><Button title="Tải lại bộ lọc" onPress={metadata.retry} /></> :
        !metadata.data ? <LiveMessage text="Đang tải bộ lọc…" loading /> : <>
          {metadata.data.types.length > 0 && <View style={s.filterSection}><Text style={s.sectionTitle}>Loại chỗ ở</Text><View style={s.optionWrap}>
            {metadata.data.types.map((type) => <Button key={type.id} title={type.name} size="sm" variant={type.id === value.typeId ? 'primary' : 'outline'}
              onPress={() => change({ ...value, typeId: type.id === value.typeId ? '' : type.id })} />)}
          </View></View>}
          {metadata.data.features.length > 0 && <View style={s.filterSection}><Text style={s.sectionTitle}>Tiện ích</Text>
            {metadata.data.features.map((feature) => {
              const selected = value.featureIds.includes(feature.id);
              const disabled = !selected && value.featureIds.length >= 20;
              return <Pressable disabled={disabled} key={feature.id} accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled }} style={s.typeRow}
                onPress={() => change({ ...value, featureIds: selected ? value.featureIds.filter((id) => id !== feature.id) : [...value.featureIds, feature.id] })}>
                <View style={[s.checkbox, selected && s.checkboxChecked]}>{selected && <Check size={18} color={COLORS.onPrimary} />}</View>
                <Text style={s.typeText}>{feature.name}</Text></Pressable>;
            })}
          </View>}
        </>}
    </ScrollView><View style={s.filterFooter}><Button title="Áp dụng bộ lọc" disabled={!valid} size="lg" fullWidth onPress={apply} /></View>
  </View>;
}

const s = StyleSheet.create({
  liveSortBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 14 },
  liveSortChip: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: COLORS.bgCard, alignItems: 'center', justifyContent: 'center' },
  liveSortChipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primary },
  liveSortChipText: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 13, lineHeight: 18 },
  liveSortChipTextActive: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold },
  resetButton: { minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: 8 },
  resultCount: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, marginBottom: 16 },
  resultFavorite: { position: 'absolute', top: 6, left: 6, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bgSurface },
  invalid: { color: COLORS.error, fontFamily: TYPOGRAPHY.families.regular },
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  header: { minHeight: SIZES.appBar, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.sm },
  iconButton: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 4 },
  headerTitle: { flexShrink: 1, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  headerSubtitle: { textAlign: 'center', color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 16 },
  list: { paddingHorizontal: SPACING.xl, paddingTop: 16, paddingBottom: 24, flexGrow: 1 },
  filterFab: { alignSelf: 'center', marginVertical: 8, minWidth: 116, minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, borderRadius: RADII.full, backgroundColor: COLORS.actionTeal, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, ...SHADOWS.elevated_layer2 },
  filterFabText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  empty: { marginTop: 24, paddingVertical: 24, gap: 16 },
  emptyTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  emptyDescription: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22 },
  emptyButton: { minHeight: 48, marginTop: 0 },
  sheetBody: { gap: 12, paddingBottom: 4 },
  pickerTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  criteriaBody: { gap: 12 },
  criteriaTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28, marginBottom: 0 },
  tile: { minHeight: 76, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: COLORS.surfacePale, justifyContent: 'flex-start', gap: 6 },
  tileLabel: { color: COLORS.inkSubtle, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 16 },
  tileText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 22 },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14 },
  pickerCancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  pickerCancelText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 20 },
  pickerApplyText: { fontSize: 14, lineHeight: 20 },
  searchField: { minHeight: 52, paddingHorizontal: 14, borderWidth: 1, borderColor: COLORS.borderControl, borderRadius: RADII.lg, backgroundColor: COLORS.surfaceMint, flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 12, paddingHorizontal: 0, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24 },
  smallLabel: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 12, lineHeight: 18 },
  destinationScroll: { maxHeight: 330 },
  destinationList: { gap: 12 },
  destinationRow: { minHeight: 56, paddingVertical: 10, paddingHorizontal: 14, borderRadius: RADII.lg, backgroundColor: COLORS.surfaceSage, flexDirection: 'row', alignItems: 'center', gap: 12 },
  destinationCopy: { flex: 1, minWidth: 0, justifyContent: 'center' },
  destinationName: { minWidth: 0, flexShrink: 1, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.medium, fontSize: 14, lineHeight: 20 },
  destinationProvince: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18 },
  monthBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  monthButton: { width: 48, height: 48, borderRadius: RADII.full, backgroundColor: COLORS.surfaceSage, alignItems: 'center', justifyContent: 'center' },
  monthText: { flex: 1, textAlign: 'center', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 16, lineHeight: 24 },
  weekdays: { minHeight: 24, flexDirection: 'row', justifyContent: 'space-between' },
  calendar: { minHeight: 230, gap: 4 },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  weekday: { textAlign: 'center', color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 18 },
  day: { borderRadius: RADII.full, alignItems: 'center', justifyContent: 'center' },
  dayActive: { backgroundColor: COLORS.primaryActive },
  dayBetween: { backgroundColor: COLORS.bgSecondary },
  dayText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 20 },
  dayTextSelected: { fontFamily: TYPOGRAPHY.families.semibold },
  dayTextActive: { color: COLORS.onPrimary },
  dayTextPast: { color: COLORS.borderSage },
  dateSummary: { minHeight: 62, paddingVertical: 10, columnGap: 12, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: COLORS.surfacePale, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateSummaryCopy: { flex: 1, minWidth: 0 },
  dateSummaryRange: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 22 },
  dateSummaryNights: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18 },
  dateSummaryYear: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 12, lineHeight: 18, textAlign: 'right', flexShrink: 0 },
  counterRow: { minHeight: 72, paddingVertical: 12, gap: 8, flexWrap: 'wrap', paddingHorizontal: 14, borderRadius: 14, backgroundColor: COLORS.bgSurface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  counterCopy: { flexGrow: 1, flexBasis: 90, minWidth: 0 },
  counterHint: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 12, lineHeight: 18 },
  counterControls: { flexShrink: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  counterButton: { width: 48, minHeight: 48, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.borderControl, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center' },
  counterSymbol: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.medium, fontSize: 20, lineHeight: 24 },
  counterValue: { minWidth: 28, textAlign: 'center', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 16, lineHeight: 24 },
  filterBody: { gap: 0, marginHorizontal: -20 },
  filterModalHeader: { minHeight: 61, paddingHorizontal: 20, paddingBottom: 17, paddingTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  filterModalTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 28 },
  filterModalReset: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  filterFooter: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20, borderTopWidth: 1, borderTopColor: COLORS.borderLight, backgroundColor: COLORS.bgSurface, ...SHADOWS.stickyCTA_layer1 },
  filterScroll: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, gap: 24 },
  filterSection: { gap: 16 },
  priceSection: { gap: 32 },
  priceTrackWrap: { paddingHorizontal: 8, gap: 16 },
  priceTrack: { height: 48, position: 'relative' },
  priceRail: { position: 'absolute', left: 0, right: 0, top: 22, height: 4, borderRadius: RADII.full, backgroundColor: COLORS.borderLight },
  priceTrackActive: { position: 'absolute', top: 22, height: 4, borderRadius: RADII.full, backgroundColor: COLORS.primary },
  priceThumb: { position: 'absolute', top: 12, width: 24, height: 24, borderRadius: RADII.full, borderWidth: 2, borderColor: COLORS.primary, backgroundColor: COLORS.bgSurface, ...SHADOWS.cardSubtle },
  priceEnds: { flexDirection: 'row', justifyContent: 'space-between' },
  priceLabel: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  sectionTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  optionWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { minHeight: 48, minWidth: 60, paddingHorizontal: 11, borderRadius: RADII.full, borderWidth: 1, borderColor: COLORS.borderControl, justifyContent: 'center' },
  optionActive: { borderColor: COLORS.actionTeal, backgroundColor: COLORS.actionTeal },
  starOptionActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primary },
  optionText: { color: COLORS.textMuted, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  optionTextActive: { color: COLORS.onPrimary },
  ratingOption: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  typeOptions: { gap: 8 },
  typeRow: { minHeight: 48, paddingLeft: 7, flexDirection: 'row', alignItems: 'center', gap: 15 },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: COLORS.borderControl, borderRadius: RADII.lg, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { borderColor: COLORS.primary, backgroundColor: COLORS.primary },
  typeText: { minWidth: 0, flexShrink: 1, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24 },
  sortSelect: { minHeight: 52, paddingHorizontal: 16, borderWidth: 1, borderColor: COLORS.borderControl, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sortSelectText: { minWidth: 0, flexShrink: 1, color: COLORS.dark, fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24 },
  sortChevronOpen: { transform: [{ rotate: '180deg' }] },
  sortMenu: { borderWidth: 1, borderTopWidth: 0, borderColor: COLORS.borderControl, backgroundColor: COLORS.bgSurface, ...SHADOWS.cardSubtle },
  sortMenuOption: { minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sortMenuOptionSelected: { backgroundColor: COLORS.surfaceMint },
  sortMenuOptionText: { minWidth: 0, flexShrink: 1, color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 20 },
  sortMenuOptionTextSelected: { color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold },
});
