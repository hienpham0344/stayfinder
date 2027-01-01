import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bookingPath,
  holdCountdown,
  isSimulatorLoopbackOnNative,
  reservationStatus,
  resolveSepaySimulatorUrl,
  shouldShowSepaySandboxHelper,
  transferForBooking,
} from './liveCheckout.ts';

const now = Date.parse('2027-01-01T09:00:00Z');
const booking = { id: 'booking-a', status: 'PENDING', totalPrice: 900000, expiresAt: '2027-01-01T09:15:00Z', cancellationReason: null };
const payment = { bookingId: booking.id, status: 'PENDING', amount: 900000, receivingAccountNumber: 'test account', paymentCode: 'TEST-TXN' };

test('only a matching active payment supplies transfer instructions', () => {
  assert.equal(transferForBooking(booking, payment, now), true);
  for (const mismatch of [{ bookingId: 'other' }, { status: 'SUCCESS' }, { amount: 899999 }, { receivingAccountNumber: '' }, { paymentCode: ' ' }]) {
    assert.equal(transferForBooking(booking, { ...payment, ...mismatch }, now), false);
  }
  assert.equal(transferForBooking(booking, payment, Date.parse(booking.expiresAt)), false);
});

test('a hold deadline hides payment and the stored backend status determines confirmation', () => {
  assert.equal(reservationStatus(booking, now), 'PENDING');
  assert.equal(reservationStatus(booking, Date.parse(booking.expiresAt)), 'EXPIRED');
  assert.equal(reservationStatus({ ...booking, expiresAt: null }, now), 'PENDING');
  assert.equal(reservationStatus({ ...booking, expiresAt: 'invalid' }, now), 'EXPIRED');
  for (const status of ['CONFIRMED', 'COMPLETED', 'CANCELLED']) {
    assert.equal(reservationStatus({ ...booking, status }, Date.parse(booking.expiresAt)), status);
    assert.equal(transferForBooking({ ...booking, status }, payment, now), false);
  }
  assert.equal(reservationStatus({ ...booking, status: 'CANCELLED', cancellationReason: 'EXPIRED' }, now), 'EXPIRED');
});

test('checkout and confirmation preserve the persisted booking in the route', () => {
  assert.equal(bookingPath('checkout', booking.id), '/booking/checkout?bookingId=booking-a');
  assert.equal(bookingPath('confirmation', 'one&two'), '/booking/confirmation?bookingId=one%26two');
});

test('SePay simulator host is derived dynamically from API host or explicit override and blocks native loopback trap', () => {
  assert.equal(resolveSepaySimulatorUrl('http://127.0.0.1:49517', ''), 'http://127.0.0.1:49518');
  assert.equal(resolveSepaySimulatorUrl('http://localhost:8080', ''), 'http://localhost:49518');
  assert.equal(resolveSepaySimulatorUrl('http://192.168.1.42:8080', ''), 'http://192.168.1.42:49518');
  assert.equal(resolveSepaySimulatorUrl('http://10.0.2.2:8080', ''), 'http://10.0.2.2:49518');
  assert.equal(resolveSepaySimulatorUrl('https://api.stayfinder.vn', ''), null);
  assert.equal(resolveSepaySimulatorUrl('https://api.stayfinder.vn', 'http://192.168.1.42:49518/'), 'http://192.168.1.42:49518');

  assert.equal(isSimulatorLoopbackOnNative('http://127.0.0.1:49518', 'android'), true);
  assert.equal(isSimulatorLoopbackOnNative('http://localhost:49518', 'ios'), true);
  assert.equal(isSimulatorLoopbackOnNative('http://127.0.0.1:49518', 'web'), false);
  assert.equal(isSimulatorLoopbackOnNative('http://192.168.1.42:49518', 'android'), false);

  assert.equal(shouldShowSepaySandboxHelper('http://127.0.0.1:49517', false, ''), true);
  assert.equal(shouldShowSepaySandboxHelper('http://192.168.1.42:8080', false, ''), true);
  assert.equal(shouldShowSepaySandboxHelper('https://api.stayfinder.vn', true, ''), false);
  assert.equal(shouldShowSepaySandboxHelper('https://api.stayfinder.vn', false, ''), false);
  assert.equal(shouldShowSepaySandboxHelper('', false, ''), false);
  assert.equal(shouldShowSepaySandboxHelper('not-a-url', false, ''), false);
});

test('hold countdown rounds up and disappears at expiry', () => {
  assert.equal(holdCountdown(booking.expiresAt, now), '15:00');
  assert.equal(holdCountdown(booking.expiresAt, now + 899999), '00:01');
  assert.equal(holdCountdown(booking.expiresAt, now + 900000), null);
  assert.equal(holdCountdown('bad', now), null);
});
