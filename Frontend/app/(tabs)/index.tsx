import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { HomeHeader } from '../../components/home/HomeHeader';
import { PromoBanner } from '../../components/home/PromoBanner';
import { CategoryScroll, type CategoryItem } from '../../components/home/CategoryScroll';
import { PropertyCardHorizontal } from '../../components/home/PropertyCardHorizontal';
import { PropertyCardVertical } from '../../components/home/PropertyCardVertical';
import { STAY_CATALOG } from '../../constants/stayCatalog';
import { COLORS, SPACING, TYPOGRAPHY } from '../../constants/tokens';
import { MotionScreen } from '../../components/ui/MotionScreen';
import { MotionView } from '../../components/ui/MotionView';
import { apiEnabled } from '../../services/api';
import { demoCardData, liveCardData, type FavoriteAction, type PropertyCardData } from '../../components/home/PropertyCardData';
import { useCatalogMetadata, useGuestCatalog } from '../../components/search/useGuestCatalog';
import { useLiveState } from '../../state/LiveState';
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
  const { trip: { checkIn, checkOut, guests } } = useLiveState();
  const query = useMemo(() => ({ checkIn, checkOut, guests, typeId: selectedCategory === 'all' ? undefined : selectedCategory }),
    [checkIn, checkOut, guests, selectedCategory]);
  const catalog = useGuestCatalog(query);
  const metadata = useCatalogMetadata();
  const items = [{ id: 'all', name: 'All stays', iconName: 'Flame' },
    ...(metadata.data?.types ?? []).map((type) => ({ ...type, iconName: 'Building2' }))];
  const listings = catalog.catalog.map((stay) => ({
    card: liveCardData(stay), open: () => catalog.open(stay),
    favorite: { saved: catalog.favoriteIds.includes(stay.id), disabled: catalog.disableSave, onPress: () => void catalog.save(stay.id) },
  }));
  const loading = catalog.catalogLoading || !!catalog.catalogError;
  return <HomeContent selectedCategory={selectedCategory} selectCategory={setSelectedCategory} categories={items}
    horizontal={loading ? [] : listings.slice(0, 4)} vertical={loading ? [] : listings.slice(4)}
    seeAll={() => router.push({ pathname: '/search', params: { typeId: selectedCategory } } as never)}
    feedback={<>
      {metadata.error && <><LiveMessage text={metadata.error} /><Button title="Retry categories" onPress={metadata.retry} /></>}
      {catalog.catalogLoading ? <LiveMessage text="Loading stays…" loading /> : catalog.catalogError ?
        <><LiveMessage text={catalog.catalogError} /><Button title="Retry" onPress={() => void catalog.retry()} /></> :
        !listings.length ? <LiveMessage text="No stays in this category." /> : null}
      {!!catalog.actionError && <><LiveMessage text={catalog.actionError} /><Button title="Refresh saved stays" onPress={catalog.retryFavorites} /></>}
    </>}
    more={!loading && catalog.catalogHasMore && <Button title="Load more stays" loading={catalog.loadingMore} onPress={() => void catalog.loadMore()} />} />;
}

type HomeListing = { card: PropertyCardData; open: () => void; favorite?: FavoriteAction };
function HomeContent({ selectedCategory, selectCategory, categories, horizontal, vertical, seeAll, feedback, more, demo = false }: {
  selectedCategory: string; selectCategory: (id: string) => void; categories?: CategoryItem[];
  horizontal: HomeListing[]; vertical: HomeListing[]; seeAll: () => void;
  feedback?: React.ReactNode; more?: React.ReactNode; demo?: boolean;
}) {
  const router = useRouter();
  const [showNotifications, setShowNotifications] = useState(false);
  const openSearch = (entry: 'criteria' | 'destination' | 'filters') => {
    router.push({ pathname: '/search', params: { entry, origin: 'home', ...(demo ? {} : { typeId: selectedCategory }) } } as never);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <MotionScreen style={styles.container}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <MotionView delay={0} duration={700}><HomeHeader
            onSearchPress={() => openSearch('criteria')}
            onFilterPress={() => openSearch('filters')}
            locationName="Find your next escape"
            onLocationPress={() => openSearch('destination')}
            onNotificationPress={demo ? () => setShowNotifications((visible) => !visible) : undefined}
          /></MotionView>
          {showNotifications && <TouchableOpacity onPress={() => setShowNotifications(false)} accessibilityRole="button" accessibilityLabel="Dismiss notifications" style={{ padding: 16, marginHorizontal: 20, marginBottom: 16, backgroundColor: COLORS.bgSecondary, borderRadius: 16 }}><Text style={{ color: COLORS.textSecondary, fontFamily: TYPOGRAPHY.families.regular }}>You're all caught up. New trip updates will appear here.</Text></TouchableOpacity>}
          {/* Section 1: Promo Banner */}
          <MotionView delay={80} preset="scale" duration={780}><PromoBanner onPress={seeAll} /></MotionView>

          {/* Section 2: Category Chips (Hotels, Homestays, Villas, Resorts, Cabins) */}
          <MotionView delay={140}><CategoryScroll
            selectedCategory={selectedCategory}
            items={categories}
            onSelectCategory={selectCategory}
          /></MotionView>

          {feedback && <View style={styles.verticalListContainer}>{feedback}</View>}
          {horizontal.length > 0 && <View style={styles.sectionContainer}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle} accessibilityRole="header">{demo ? 'Worth the journey' : 'Explore stays'}</Text>
              <TouchableOpacity onPress={seeAll} accessibilityRole="button"><Text style={styles.seeAllText}>See all</Text></TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalScrollContent}>
              {horizontal.map(({ card, open, favorite }, index) => <MotionView key={card.id} delay={index * 70}>
                <PropertyCardHorizontal stay={card} onPress={open} favorite={favorite} />
              </MotionView>)}
            </ScrollView>
          </View>}
          {vertical.length > 0 && <View style={styles.sectionContainer}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle} accessibilityRole="header">{demo ? 'A stay for every story' : 'More places to stay'}</Text>
              <TouchableOpacity onPress={seeAll} accessibilityRole="button"><Text style={styles.seeAllText}>See all</Text></TouchableOpacity>
            </View>
            <View style={styles.verticalListContainer}>
              {vertical.map(({ card, open, favorite }, index) => <MotionView key={card.id} delay={Math.min(index, 3) * 70}>
                <PropertyCardVertical stay={card} onPress={open} favorite={favorite} />
              </MotionView>)}
            </View>
          </View>}
          {more && <View style={styles.verticalListContainer}>{more}</View>}
        </ScrollView>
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
    fontSize: 22,
    lineHeight: 30,
    letterSpacing: -0.7,
    color: COLORS.dark,
  },
  seeAllText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: 13,
    lineHeight: 24,
    color: COLORS.primary,
  },
  horizontalScrollContent: {
    paddingHorizontal: SPACING.xl,
    gap: SPACING.lg,
  },
  verticalListContainer: {
    paddingHorizontal: SPACING.xl,
  },
});
