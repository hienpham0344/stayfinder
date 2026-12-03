const uuid = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const reservationRoute = new RegExp(`^/booking/(checkout|confirmation)\\?bookingId=(${uuid})$`);

export function afterSignIn(returnTo: unknown, role: string): string {
  if (typeof returnTo === 'string') {
    if (returnTo === '/booking/checkout' || reservationRoute.test(returnTo)) return returnTo;
    if (returnTo === '/wishlist' || returnTo === '/(tabs)/wishlist') return '/(tabs)/wishlist';
    if (returnTo === '/bookings' || returnTo === '/(tabs)/bookings') return '/(tabs)/bookings';
  }
  if (role === 'ADMIN') return '/admin';
  if (role === 'PARTNER') return '/partner';
  return '/(tabs)/profile';
}
