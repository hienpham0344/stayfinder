import assert from 'node:assert/strict';
import test from 'node:test';
import { afterSignIn } from '../components/auth/accountRoute.ts';

const id = '217a012a-b584-433b-b8a2-a676f4882d25';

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
