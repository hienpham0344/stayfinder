import { Tabs } from 'expo-router';
import { UserBottomNavigation } from '../../components/ui/UserBottomNavigation';

const items = [
  { name: 'index', active: 'Home', title: 'Trang chủ' },
  { name: 'search', active: 'Search', title: 'Tìm kiếm' },
  { name: 'bookings', active: 'Bookings', title: 'Đơn đặt phòng' },
  { name: 'wishlist', active: 'Wishlist', title: 'Đã lưu' },
  { name: 'profile', active: 'Profile', title: 'Cá nhân' },
] as const;

export default function TabsLayout() {
  return <Tabs screenOptions={{ headerShown: false }} tabBar={({ state, emitter, navigateToTab }) =>
    <UserBottomNavigation active={items.find((item) => item.name === state.routes[state.index]?.name)?.active ?? 'Home'}
      onSelect={(index) => {
        const route = state.routes.find((route) => route.name === items[index].name);
        if (!route) return;
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (!event.defaultPrevented) navigateToTab(route.key);
      }} />}>
    {items.map((item) => <Tabs.Screen key={item.name} name={item.name} options={{ title: item.title }} />)}
  </Tabs>;
}
