import { useScreenLayout } from '../ui/useScreenLayout';
import { AppText as Text } from '../ui/AppText';
import { MotionScreen } from '../ui/MotionScreen';
import { useOverlayMotion } from '../ui/useOverlayMotion';
import { StayImage } from '../ui/StayImage';
import { useAppNotice } from '../ui/AppNotice';
import { STAY_CATALOG, stayImage } from '../../constants/stayCatalog';
import { useWishlist, useReservations } from '../../state/AppState';
import { formatMoney } from '../../utils/frontendState';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, FlatList, Modal, Platform, Pressable, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import { ArrowLeft, Heart, Star } from '../../constants/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADII, SHADOWS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { Se121SharedAsset } from '../ui/Se121SharedAssets';

type Tab = 'all' | 'upcoming' | 'dream';

export type WishlistStay = {
  id: string;
  title: string;
  location: string;
  price: string;
  rating?: string | number;
  hasPrice?: boolean;
  image?: import('react-native').ImageSourcePropType;
};

const TABS: { key: Tab; title: string }[] = [
  { key: 'all', title: 'Tất cả' },
  { key: 'upcoming', title: "Sắp lưu trú" },
  { key: 'dream', title: "Chưa đặt phòng" },
];

const WISHLIST_ASSETS = {
  back: require('../../assets/figma/se121-parity/wishlist/back.svg'),
  more: require('../../assets/figma/se121-parity/wishlist/more.svg'),
  heartSaved: require('../../assets/figma/se121-parity/wishlist/heart-saved.svg'),
  ratingStar: require('../../assets/figma/se121-parity/wishlist/rating-star.svg'),
};

function WishlistCard({ stay, onRemove, onOpen, disabled }: { stay: WishlistStay; onRemove: () => void; onOpen: () => void; disabled: boolean }) {
  return (
    <View style={styles.card}>
      <Pressable style={styles.cardTap} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Xem ${stay.title}`}>
        <View style={styles.imageWrap}>
          <StayImage source={stay.image} style={styles.image} resizeMode="cover" />

          {stay.rating && <View style={styles.ratingBadge}>
            <Se121SharedAsset source={WISHLIST_ASSETS.ratingStar} width={13.333} height={12.667} nativeFallback={<Star size={13} color={COLORS.warning} fill={COLORS.warning} />} />
            <Text style={styles.ratingText}>{stay.rating}</Text>
          </View>}
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle}>{stay.title}</Text>
          {!!stay.location && <Text style={styles.city}>{stay.location}</Text>}
          <View style={styles.priceBlock}>
            <Text style={styles.price}>{stay.price}</Text>
            {stay.hasPrice !== false && <Text style={styles.night}>/ đêm</Text>}
          </View>
        </View>
      </Pressable>
          <Pressable hitSlop={6} disabled={disabled} accessibilityState={{ disabled }} accessibilityRole="button" style={styles.heartButton} onPress={(event) => { event.stopPropagation(); onRemove(); }} accessibilityLabel={`Bỏ lưu ${stay.title}`}>
            <Se121SharedAsset source={WISHLIST_ASSETS.heartSaved} width={20} height={18.35} nativeFallback={<Heart size={20} color="#FF5285" fill="#FF5285" />} />
          </Pressable>
    </View>
  );
}

function EmptyWishlist() {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>Bạn chưa lưu chỗ ở nào</Text>
      <Text style={styles.emptyText}>Nhấn biểu tượng trái tim ở chỗ ở bạn quan tâm để xem lại tại đây.</Text>
      <Pressable style={styles.exploreButton} onPress={() => router.replace('/')} accessibilityLabel="Khám phá chỗ ở" accessibilityRole="button">
        <Text style={styles.exploreText}>Khám phá chỗ ở</Text>
      </Pressable>
    </View>
  );
}

export function WishlistExperience() {
  const notify = useAppNotice();
  const [tab, setTab] = useState<Tab>('all');
  const { savedIds, toggleWishlist } = useWishlist();
  const { bookings } = useReservations();
  const [lastRemoved, setLastRemoved] = useState<string | null>(null);
  useEffect(() => { if (!lastRemoved) return; const timer = setTimeout(() => setLastRemoved(null), 4500); return () => clearTimeout(timer); }, [lastRemoved]);
  const upcomingIds = bookings.filter((booking) => booking.status === 'upcoming').map((booking) => booking.stayId);
  const stays: WishlistStay[] = STAY_CATALOG.filter((stay) => savedIds.includes(stay.id) && (tab === 'all' || (tab === 'upcoming' ? upcomingIds.includes(stay.id) : !upcomingIds.includes(stay.id)))).map((stay) => ({ id: stay.id, title: stay.title, location: `${stay.location.city}, ${stay.location.province}`, price: formatMoney(stay.pricePerNight), rating: stay.rating.toFixed(2), image: stayImage(stay) }));

  return <WishlistLayout stays={stays} tab={tab} setTab={setTab} onOpen={(id) => router.push(`/room/${id}` as never)}
    onRemove={(id) => { toggleWishlist(id); notify("Đã bỏ lưu chỗ ở.", { toast: false }); setLastRemoved(id); }}
    undo={lastRemoved ? () => { if (!savedIds.includes(lastRemoved)) { toggleWishlist(lastRemoved); notify("Đã khôi phục chỗ ở đã lưu."); } setLastRemoved(null); } : undefined} />;
}

export function WishlistLayout({ stays, onOpen, onRemove, undo, disabled = false, tab = 'all', setTab, empty, header, footer, refresh, refreshing = false }: {
  stays: WishlistStay[]; onOpen: (id: string) => void; onRemove: (id: string) => void;
  undo?: () => void; disabled?: boolean; tab?: Tab; setTab?: (value: Tab) => void;
  empty?: React.ReactElement; header?: React.ReactElement; footer?: React.ReactElement;
  refresh?: () => void; refreshing?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width, gutter } = useScreenLayout();
  const tabsRef = useRef<ScrollViewInstance>(null);
  const [showInfo, setShowInfo] = useState(false);
  const infoMotion = useOverlayMotion(showInfo, { kind: 'dialog' });

  return (
    <MotionScreen style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable style={styles.iconButton} onPress={() => router.replace('/')} accessibilityLabel="Về trang chủ" accessibilityRole="button">
          <Se121SharedAsset source={WISHLIST_ASSETS.back} width={16} nativeFallback={<ArrowLeft size={16} color={COLORS.primary} />} />
        </Pressable>
        <Text style={styles.headerTitle}>Yêu thích</Text>
        <Pressable style={styles.iconButton} onPress={() => setShowInfo(true)} accessibilityLabel="Hướng dẫn quản lý chỗ ở đã lưu" accessibilityRole="button">
          <Se121SharedAsset source={WISHLIST_ASSETS.more} width={4} height={16} nativeFallback={<View />} />
        </Pressable>
      </View>
      {setTab && <ScrollView ref={tabsRef} horizontal showsHorizontalScrollIndicator={false} style={[styles.tabsScroll, { marginHorizontal: gutter }]} contentContainerStyle={styles.tabs}>
        {TABS.map((item) => (
          <Pressable key={item.key} onPress={() => { setTab(item.key); requestAnimationFrame(() => tabsRef.current?.scrollTo({ x: 0, animated: false })); }} style={styles.tabTouchTarget} accessibilityRole="tab" accessibilityState={{ selected: tab === item.key }} aria-selected={tab === item.key}>
            <View style={[styles.tab, tab === item.key && styles.activeTab, tab === 'all' && item.key === 'all' && styles.activeAllTab]}><Text style={[styles.tabText, tab === item.key && styles.activeTabText]}>{item.title}</Text></View>
          </Pressable>
        ))}
      </ScrollView>}
      <FlatList
        data={stays}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <WishlistCard stay={item} disabled={disabled} onOpen={() => onOpen(item.id)} onRemove={() => onRemove(item.id)} />}
        contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={empty ?? <EmptyWishlist />}
        ListHeaderComponent={header} ListFooterComponent={footer} refreshing={refreshing} onRefresh={refresh}
      />
      {undo && <View style={{ marginHorizontal: gutter, marginBottom: 8, padding: 16, gap: 12, flexWrap: 'wrap', backgroundColor: COLORS.primaryContainer, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text accessibilityLiveRegion="polite" style={{ color: COLORS.textPrimary, flexGrow: 1, flexBasis: 120 }}>Đã bỏ lưu chỗ ở</Text><Pressable style={{ minWidth: 48, minHeight: 48, justifyContent: 'center' }} disabled={disabled} accessibilityState={{ disabled }} onPress={undo} accessibilityRole="button"><Text style={{ color: COLORS.primaryLight, fontFamily: TYPOGRAPHY.families.bold }}>Hoàn tác</Text></Pressable></View>}
      <Modal visible={infoMotion.presented} transparent animationType="none" onRequestClose={() => setShowInfo(false)}>
        <View pointerEvents={showInfo ? 'auto' : 'none'} style={styles.infoOverlay}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: COLORS.bgSecondary }, infoMotion.backdropStyle]}>
            <Pressable style={styles.infoScrim} onPress={() => setShowInfo(false)} accessibilityLabel="Đóng hướng dẫn" accessibilityRole="button" />
          </Animated.View>
          <Animated.View accessibilityViewIsModal style={[styles.infoFrame, { width: Math.min(width - 40, 350) }, infoMotion.panelStyle]}><ScrollView contentContainerStyle={styles.infoCard}>
            <Text style={styles.infoTitle}>Quản lý chỗ ở đã lưu</Text>
            <Text style={styles.infoDescription}>{setTab ? "Nhấn trái tim để bỏ lưu. Các tab giúp bạn xem chỗ ở sắp lưu trú hoặc chưa đặt phòng." : "Mở chỗ ở để xem phòng và giá, hoặc nhấn trái tim để bỏ lưu."}</Text>
            <Pressable style={styles.infoAction} onPress={() => setShowInfo(false)} accessibilityRole="button"><Text style={styles.infoActionText}>Xong</Text></Pressable>
          </ScrollView></Animated.View>
        </View>
      </Modal>
    </MotionScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bgMain },
  header: { minHeight: SIZES.appBar, paddingHorizontal: SPACING.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconButton: { width: SIZES.iconButton, height: SIZES.iconButton, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flexShrink: 1, textAlign: 'center', color: COLORS.primary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 24, lineHeight: 32, letterSpacing: -0.24 },
  tabsScroll: { flexGrow: 0, flexShrink: 0, marginBottom: SPACING.lg, marginHorizontal: SPACING.xl },
  tabs: { paddingVertical: SPACING.xs, gap: SPACING.sm, alignItems: 'center' },
  tabTouchTarget: { minHeight: 48, justifyContent: 'center' },
  tab: { minHeight: 40, paddingVertical: 10, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 1, borderColor: COLORS.borderDark, borderRadius: RADII.full, backgroundColor: COLORS.bgSecondary },
  activeTab: { backgroundColor: COLORS.primary },
  activeAllTab: { borderWidth: 0 },
  tabText: { color: COLORS.textPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  activeTabText: { color: COLORS.onPrimary },
  list: { paddingHorizontal: SPACING.xl, paddingTop: 0, paddingBottom: SPACING.xxl, flexGrow: 1 },
  card: { borderRadius: 12, marginBottom: SPACING.lg, overflow: 'hidden', backgroundColor: COLORS.bgSurface },
  cardTap: { flexGrow: 1 },
  imageWrap: { height: 192, backgroundColor: COLORS.bgCard },
  image: { width: '100%', height: '100%' },
  heartButton: { minWidth: 48, minHeight: 48, position: 'absolute', top: SPACING.lg, right: SPACING.lg, width: 48, height: 48, borderRadius: RADII.full, backgroundColor: COLORS.bgSurface, alignItems: 'center', justifyContent: 'center', ...SHADOWS.cardSubtle, ...(Platform.OS === 'web' ? { backdropFilter: 'blur(2px)' } as ViewStyle : {}) },
  ratingBadge: { position: 'absolute', bottom: SPACING.lg, left: SPACING.lg, minHeight: 24, paddingVertical: 4, borderRadius: RADII.md, backgroundColor: COLORS.bgSurface, paddingHorizontal: SPACING.sm, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, ...(Platform.OS === 'web' ? { backdropFilter: 'blur(2px)' } as ViewStyle : {}) },
  ratingText: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.bold, fontSize: TYPOGRAPHY.sizes.xs, lineHeight: TYPOGRAPHY.lineHeights.xs },
  cardBody: { minHeight: 0, padding: SPACING.lg, gap: SPACING.sm },
  cardTitle: { color: COLORS.dark, fontFamily: TYPOGRAPHY.families.semibold, fontSize: TYPOGRAPHY.sizes.lg, lineHeight: TYPOGRAPHY.lineHeights.lg },
  city: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular, fontSize: TYPOGRAPHY.sizes.base, lineHeight: TYPOGRAPHY.lineHeights.base },
  priceBlock: { marginTop: SPACING.sm, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 4 },
  price: { color: COLORS.primaryActive, fontFamily: TYPOGRAPHY.families.bold, fontSize: TYPOGRAPHY.sizes.lg, lineHeight: TYPOGRAPHY.lineHeights.md },
  night: { color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.medium, fontSize: TYPOGRAPHY.sizes.xs, lineHeight: TYPOGRAPHY.lineHeights.xs },
  empty: { paddingVertical: SPACING.xxl, gap: SPACING.lg },
  emptyTitle: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: TYPOGRAPHY.sizes.lg, lineHeight: 25 },
  emptyText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: TYPOGRAPHY.sizes.base, lineHeight: 22 },
  exploreButton: { minHeight: 48, paddingVertical: 12, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderRadius: RADII.md, backgroundColor: COLORS.primaryActive },
  exploreText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: TYPOGRAPHY.sizes.base, lineHeight: 18 },
  infoOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  infoScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.35)' },
  infoFrame: { maxHeight: '90%', borderRadius: 20, overflow: 'hidden' },
  infoCard: { padding: 24, borderRadius: 20, backgroundColor: COLORS.bgSurface, gap: 16, alignItems: 'center', overflow: 'hidden' },
  infoTitle: { width: '100%', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 20, lineHeight: 24, textAlign: 'center' },
  infoDescription: { width: '100%', color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.regular, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  infoAction: { width: '100%', minHeight: 48, paddingVertical: 12, borderRadius: 12, backgroundColor: COLORS.primaryActive, alignItems: 'center', justifyContent: 'center' },
  infoActionText: { color: COLORS.onPrimary, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
  infoCancel: { width: '100%', minHeight: 48, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  infoCancelText: { color: COLORS.inkNavy, fontFamily: TYPOGRAPHY.families.semibold, fontSize: 14, lineHeight: 20 },
});
