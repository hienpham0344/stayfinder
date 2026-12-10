import { AppText as Text } from '../../components/ui/AppText';
import React, { useEffect, useMemo, useState } from 'react';
import { View, FlatList, ScrollView, StyleSheet, TouchableOpacity, StatusBar,  } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { HomeHeader } from '../../components/home/HomeHeader';
import { useScreenLayout } from '../../components/ui/useScreenLayout';
import { NoticeHistory } from '../../components/ui/AppNotice';
import { PromoBanner } from '../../components/home/PromoBanner';
import { CategoryScroll, type CategoryItem } from '../../components/home/CategoryScroll';
import { PropertyCardHorizontal } from '../../components/home/PropertyCardHorizontal';
import { PropertyCardVertical } from '../../components/home/PropertyCardVertical';
import { STAY_CATALOG } from '../../constants/stayCatalog';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { MotionScreen } from '../../components/ui/MotionScreen';
import { MotionView } from '../../components/ui/MotionView';
import { apiEnabled, stayApi, type ApiAccommodation } from '../../services/api';
import { demoCardData, liveCardData, type FavoriteAction, type PropertyCardData } from '../../components/home/PropertyCardData';
import { useCatalogMetadata, useGuestCatalog } from '../../components/search/useGuestCatalog';
import { useLiveState } from '../../state/LiveState';
import { LoadingSkeleton, RefreshStatus } from '../../components/ui/AsyncFeedback';
import { LiveMessage } from '../../components/live/LiveUi';
import { Button } from '../../components/ui/Button';

export default function HomeScreen() {
  return apiEnabled ? <LiveHomeScreen /> : <DemoHomeScreen />;
}

function DemoHomeScreen() {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const categoryStays = STAY_CATALOG.filter((stay) => selectedCategory === 'all' || stay.type === selectedCategory);
  const popular = categoryStays.filter((stay) => stay.isPopularNearYou);
  const listing = (stay: (typeof STAY_CATALOG)[number], horizontal: boolean) => ({
    card: demoCardData(stay, horizontal), open: () => router.push(`/room/${stay.id}` as never),
  });
  return <HomeContent selectedCategory={selectedCategory} selectCategory={setSelectedCategory}
    horizontal={categoryStays.slice(0, 4).map((stay) => listing(stay, true))}
    vertical={(popular.length ? popular : categoryStays.slice(0, 3)).map((stay) => listing(stay, false))}
    seeAll={() => router.push(`/search?category=${selectedCategory}` as never)} demo />;
}

function LiveHomeScreen() {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const { token, trip: { checkIn, checkOut, guests } } = useLiveState();
  const query = useMemo(() => ({ checkIn, checkOut, guests, typeId: selectedCategory === 'all' ? undefined : selectedCategory }),
    [checkIn, checkOut, guests, selectedCategory]);
  const [recommendedStays, setRecommendedStays] = useState<ApiAccommodation[]>([]);
  const recommendedFavoriteIds = useMemo(() => recommendedStays.map((stay) => stay.id), [recommendedStays]);
  const catalog = useGuestCatalog(query, recommendedFavoriteIds);
  const metadata = useCatalogMetadata();
  const [recommendationsLoading, setRecommendationsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setRecommendationsLoading(true);
    void stayApi.recommendations({ limit: 6, checkIn, checkOut, guests }, token ?? undefined, controller.signal)
      .then((items) => {
        if (active) setRecommendedStays(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (active) setRecommendedStays([]);
      })
      .finally(() => {
        if (active) setRecommendationsLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [token, checkIn, checkOut, guests]);

  const items = [{ id: 'all', name: "Tất cả chỗ ở", iconName: 'Flame' },
    ...(metadata.data?.types ?? []).map((type) => ({ ...type, iconName: 'Building2' }))];
  const toListing = (stay: ApiAccommodation): HomeListing => ({
    card: liveCardData(stay), open: () => catalog.open(stay),
    favorite: { saved: catalog.favoriteIds.includes(stay.id), disabled: catalog.disableSave, onPress: () => void catalog.save(stay.id) },
  });
  const listings = catalog.catalog.map(toListing);
  const recommendedListings = recommendedStays.map(toListing);
  const recommendationsSection = (
    <View style={styles.sectionContainer}>
      <View style={[styles.sectionHeader, { marginBottom: 6 }]}>
        <View style={styles.recommendationHeaderCopy}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Gợi ý dành cho bạn</Text>
          <Text style={styles.recommendationSubtitle}>
            {token
              ? 'Đề xuất dựa trên sở thích và lịch sử lưu trú của bạn'
              : 'Đề xuất nổi bật · Đăng nhập để cá nhân hóa theo gu du lịch của bạn'}
          </Text>
        </View>
        {!token && (
          <TouchableOpacity
            onPress={() => router.push('/auth/demo?mode=login' as never)}
            style={styles.headerActionTouch}
            accessibilityRole="button"
          >
            <Text style={styles.seeAllText}>Đăng nhập</Text>
          </TouchableOpacity>
        )}
      </View>
      {recommendationsLoading && recommendedListings.length === 0 ? (
        <View style={styles.verticalListContainer}>
          <LoadingSkeleton label="Đang tải gợi ý dành cho bạn…" variant="compact" />
        </View>
      ) : recommendedListings.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalScrollContent}>
          {recommendedListings.map(({ card, open, favorite }, index) => (
            <MotionView key={`rec-${card.id}`} delay={index * 20}>
              <PropertyCardHorizontal stay={card} onPress={open} favorite={favorite} />
            </MotionView>
          ))}
        </ScrollView>
      ) : (
        <View style={styles.verticalListContainer}>
          <View style={styles.recommendationFallbackCard}>
            <Text style={styles.recommendationFallbackText}>
              {token
                ? 'Lưu thêm chỗ ở yêu thích hoặc đổi ngày tìm kiếm để StayFinder gợi ý sát nhu cầu hơn.'
                : 'Đăng nhập để nhận danh sách chỗ ở gợi ý phù hợp với sở thích và ngân sách của bạn.'}
            </Text>
            {!token && (
              <Button title="Đăng nhập để cá nhân hóa" size="sm" onPress={() => router.push('/auth/demo?mode=login' as never)} />
            )}
          </View>
        </View>
      )}
    </View>
  );

  return <HomeContent selectedCategory={selectedCategory} selectCategory={setSelectedCategory} categories={items}
    recommendations={recommendationsSection}
    horizontal={listings.slice(0, 4)} vertical={listings.slice(4)}
    seeAll={() => router.push({ pathname: '/search', params: { typeId: selectedCategory } } as never)}
    feedback={<>
      {metadata.error && <><LiveMessage text={metadata.error} /><Button title="Tải lại loại chỗ ở" onPress={metadata.retry} /></>}
      {catalog.refreshing && <RefreshStatus label="Đang cập nhật chỗ ở…" />}
      {catalog.catalogLoading ? <LoadingSkeleton label="Đang tải chỗ ở…" variant="list" /> : catalog.catalogError ?
        <><LiveMessage text={catalog.catalogError} /><Button title="Thử lại" onPress={() => void catalog.retry()} /></> :
        !listings.length && !catalog.refreshing ? <LiveMessage text="Chưa có chỗ ở thuộc loại này." /> : null}
      {!!catalog.actionError && <><LiveMessage text={catalog.actionError} /><Button title="Cập nhật danh sách đã lưu" onPress={catalog.retryFavorites} /></>}
    </>}
    more={catalog.catalogHasMore && <>
      {!!catalog.moreError && <LiveMessage text={catalog.moreError} />}
      <Button title={catalog.moreError ? "Thử tải thêm" : "Xem thêm chỗ ở"} disabled={catalog.refreshing}
        loading={catalog.loadingMore} onPress={() => void catalog.loadMore()} />
    </>} />;
}

type HomeListing = { card: PropertyCardData; open: () => void; favorite?: FavoriteAction };
function HomeContent({ selectedCategory, selectCategory, categories, recommendations, horizontal, vertical, seeAll, feedback, more, demo = false }: {
  selectedCategory: string; selectCategory: (id: string) => void; categories?: CategoryItem[];
  recommendations?: React.ReactNode;
  horizontal: HomeListing[]; vertical: HomeListing[]; seeAll: () => void;
  feedback?: React.ReactNode; more?: React.ReactNode; demo?: boolean;
}) {
  const router = useRouter();
  const { gutter } = useScreenLayout();
  const [showNotifications, setShowNotifications] = useState(false);
  const openSearch = (entry: 'criteria' | 'destination' | 'filters') => {
    router.push({ pathname: '/search', params: { entry, origin: 'home', ...(demo ? {} : { typeId: selectedCategory }) } } as never);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <MotionScreen style={styles.container}>
        <FlatList
          data={vertical}
          keyExtractor={(item) => item.card.id}
          initialNumToRender={4}
          maxToRenderPerBatch={6}
          windowSize={7}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          ListHeaderComponent={<>
            <HomeHeader
              onSearchPress={() => openSearch('criteria')}
              onFilterPress={() => openSearch('filters')}
              onLocationPress={() => openSearch('destination')}
              onNotificationPress={() => setShowNotifications((visible) => !visible)}
              notificationsOpen={showNotifications}
            />
            {showNotifications && <NoticeHistory onClose={() => setShowNotifications(false)} />}
            <PromoBanner onPress={seeAll} />

            <CategoryScroll
              selectedCategory={selectedCategory}
              items={categories}
              onSelectCategory={selectCategory}
            />

            {recommendations}
            {feedback && <View style={[styles.verticalListContainer, { paddingHorizontal: gutter }]}>{feedback}</View>}
            {horizontal.length > 0 && <View style={styles.sectionContainer}>
              <View style={[styles.sectionHeader, { paddingHorizontal: gutter }]}>
                <Text style={styles.sectionTitle} accessibilityRole="header">Khám phá chỗ ở</Text>
                <TouchableOpacity onPress={seeAll} style={{ minHeight: 48, justifyContent: 'center', flexShrink: 0 }} accessibilityRole="button"><Text style={styles.seeAllText}>Xem tất cả</Text></TouchableOpacity>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.horizontalScrollContent, { paddingHorizontal: gutter }]}>
                {horizontal.map(({ card, open, favorite }, index) => <MotionView key={card.id} delay={index * 20}>
                  <PropertyCardHorizontal stay={card} onPress={open} favorite={favorite} />
                </MotionView>)}
              </ScrollView>
            </View>}
            {vertical.length > 0 && <View style={[styles.sectionHeader, { paddingHorizontal: gutter }]}>
              <Text style={styles.sectionTitle} accessibilityRole="header">Chỗ ở khác</Text>
              <TouchableOpacity onPress={seeAll} style={{ minHeight: 48, justifyContent: 'center', flexShrink: 0 }} accessibilityRole="button"><Text style={styles.seeAllText}>Xem tất cả</Text></TouchableOpacity>
            </View>}
          </>}
          renderItem={({ item }) => <View style={[styles.verticalListContainer, { paddingHorizontal: gutter }]}>
            <PropertyCardVertical stay={item.card} onPress={item.open} favorite={item.favorite} />
          </View>}
          ListFooterComponent={<View style={vertical.length > 0 && styles.footerAfterCards}>
            {more && <View style={[styles.verticalListContainer, { paddingHorizontal: gutter }]}>{more}</View>}
          </View>}
        />
      </MotionScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bgMain,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.bgMain,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  footerAfterCards: {
    paddingTop: SPACING.section,
  },
  sectionContainer: {
    marginBottom: SPACING.section,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xl,
    marginBottom: 14,
  },
  sectionTitle: {
    fontFamily: TYPOGRAPHY.families.regular,
    flexShrink: 1,
    marginRight: 12,
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: COLORS.dark,
  },
  seeAllText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.primary,
  },
  horizontalScrollContent: {
    paddingHorizontal: SPACING.xl,
    gap: SPACING.lg,
  },
  verticalListContainer: {
    paddingHorizontal: SPACING.xl,
  },
  recommendationHeaderCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    marginRight: 12,
  },
  recommendationSubtitle: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  headerActionTouch: {
    minHeight: 48,
    justifyContent: 'center',
    flexShrink: 0,
  },
  recommendationFallbackCard: {
    marginTop: 8,
    padding: 16,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.bgCard,
    gap: 12,
  },
  recommendationFallbackText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
});
