import assert from 'node:assert/strict';
import test from 'node:test';
import { afterSignIn, resumeInterruptedBooking } from '../components/auth/accountRoute.ts';

const id = '217a012a-b584-433b-b8a2-a676f4882d25';

test('expired checkout restores only the same customer and safe selection, never the quote', () => {
  const at = new Date(2027, 0, 1, 12).getTime();
  const user = { id, role: 'CUSTOMER' };
  const trip = { accommodationId: 'hotel', roomId: 'room', guests: 2, checkIn: '2027-01-03', checkOut: '2027-01-05' };
  const saved = { at, owner: id, path: '/booking/checkout', trip: { ...trip, quote: 50000, password: 'not-restored' } };
  for (const path of ['/booking/checkout', '/booking/guest-info']) {
    assert.deepEqual(resumeInterruptedBooking({ ...saved, path }, user, at), { path, trip });
  }
  assert.equal(resumeInterruptedBooking(saved, { ...user, id: 'other' }, at), undefined);
  assert.equal(resumeInterruptedBooking(saved, { ...user, role: 'PARTNER' }, at), undefined);
  assert.deepEqual(resumeInterruptedBooking(saved, user, at + 1800000), { path: '/(tabs)/bookings' });
  assert.deepEqual(resumeInterruptedBooking({ ...saved, trip: { ...trip, checkIn: '2026-12-31' } }, user, at), { path: '/search' });
  for (const path of ['/booking/confirmation?bookingId=' + id, '/booking/checkout?bookingId=' + id]) {
    assert.deepEqual(resumeInterruptedBooking({ ...saved, path }, user, at), { path });
  }
});

test('sign-in returns to a guest flow or the same reservation after authentication', () => {
  for (const tab of ['bookings', 'wishlist']) {
    assert.equal(afterSignIn('/' + tab, 'CUSTOMER'), '/(tabs)/' + tab);
    assert.equal(afterSignIn('/(tabs)/' + tab, 'CUSTOMER'), '/(tabs)/' + tab);
  }
  assert.equal(afterSignIn('/booking/checkout', 'CUSTOMER'), '/booking/checkout');
  for (const screen of ['checkout', 'confirmation']) {
    const destination = `/booking/${screen}?bookingId=${id}`;
    assert.equal(afterSignIn(destination, 'CUSTOMER'), destination);
  }
});

test('the role response chooses the default workspace', () => {
  assert.equal(afterSignIn(undefined, 'CUSTOMER'), '/(tabs)/profile');
  assert.equal(afterSignIn(undefined, 'PARTNER'), '/partner');
  assert.equal(afterSignIn(undefined, 'ADMIN'), '/admin');
});

test('unknown paths and unrecognized reservation parameters use the authenticated default', () => {
  for (const destination of [
    'https://example.test', '//other.example', '/admin', '/partner', '/booking/confirmation', '/booking/checkout?bookingId=wrong',
    `/booking/confirmation?bookingId=${id}&extra=1`, ['/wishlist'], '/wishlist?url=elsewhere',
  ]) assert.equal(afterSignIn(destination, 'CUSTOMER'), '/(tabs)/profile');
});
