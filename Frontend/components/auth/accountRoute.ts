import { validTravelDates } from '../../utils/frontendState.ts';

const uuid = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const reservationRoute = new RegExp(`^/booking/(checkout|confirmation)\\?bookingId=(${uuid})$`);

export function afterSignIn(returnTo: unknown, role: string): string {
  if (typeof returnTo === 'string') {
    if (returnTo === '/booking/guest-info' || returnTo === '/booking/checkout' || reservationRoute.test(returnTo)) return returnTo;
    if (returnTo === '/wishlist' || returnTo === '/(tabs)/wishlist') return '/(tabs)/wishlist';
    if (returnTo === '/bookings' || returnTo === '/(tabs)/bookings') return '/(tabs)/bookings';
  }
  if (role === 'ADMIN') return '/admin';
  if (role === 'PARTNER') return '/partner';
  return '/(tabs)/profile';
}

type Selection = { roomId: string; accommodationId: string; checkIn: string; checkOut: string; guests: number };
export function resumeInterruptedBooking(
  saved: { owner: string; path: string; trip: Selection; at: number } | null,
  user: { id: string; role: string },
  now = Date.now(),
) {
  if (!saved || user.id !== saved.owner || user.role !== 'CUSTOMER') return;
  if (now - saved.at >= 30 * 60 * 1000) return { path: '/(tabs)/bookings' };
  if (reservationRoute.test(saved.path)) return { path: saved.path };
  if (!['/booking/guest-info', '/booking/checkout'].includes(saved.path)) return;
  const { roomId, accommodationId, checkIn, checkOut, guests } = saved.trip;
  if (!roomId || !accommodationId || !Number.isInteger(guests) || guests < 1 ||
      !validTravelDates(checkIn, checkOut, new Date(now))) return { path: '/search' };
  return { path: saved.path, trip: { roomId, accommodationId, checkIn, checkOut, guests } };
}
