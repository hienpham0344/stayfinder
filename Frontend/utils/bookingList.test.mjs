import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bookingTab,
  bookingStatusText,
  canCancelLiveBooking,
  isExpiredPendingHold,
  snapshotTitle,
  reviewProperties,
} from '../components/bookings/bookingList.ts';

test('tabs group active holds & confirmed under upcoming, while expired PENDING holds move out of upcoming', () => {
  assert.deepEqual(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'].map((s) => bookingTab(s)), ['upcoming', 'upcoming', 'completed', 'cancelled']);
  const hold = { status: 'PENDING', expiresAt: '2027-03-08T10:00:00Z', details: [{ checkInDate: '2027-03-12' }] };
  const expiry = Date.parse(hold.expiresAt);
  assert.equal(isExpiredPendingHold(hold, expiry - 1), false);
  assert.equal(isExpiredPendingHold(hold, expiry), true);
  assert.equal(bookingTab(hold, expiry - 1), 'upcoming');
  assert.equal(bookingTab(hold, expiry), 'cancelled');
  assert.equal(canCancelLiveBooking(hold, expiry - 1), true);
  assert.equal(canCancelLiveBooking(hold, expiry), false, 'expired PENDING hold must not expose active Cancel button');
});

test('expired holds display Hết hạn giữ chỗ and CONFIRMED bookings can be cancelled before checkIn in Asia/Ho_Chi_Minh', () => {
  const hold = { status: 'PENDING', expiresAt: '2027-03-08T10:00:00Z', cancellationReason: null };
  const expiry = Date.parse(hold.expiresAt);
  assert.equal(bookingStatusText(hold, expiry - 1), 'Chờ thanh toán');
  assert.equal(bookingStatusText(hold, expiry), 'Hết hạn giữ chỗ');
  assert.equal(bookingStatusText({ ...hold, status: 'CANCELLED', cancellationReason: 'EXPIRED' }, expiry), 'Hết hạn giữ chỗ');

  const confirmed = {
    status: 'CONFIRMED',
    expiresAt: null,
    details: [{ checkInDate: '2027-05-10' }],
  };
  assert.equal(canCancelLiveBooking(confirmed, Date.parse('2027-05-09T16:59:59Z')), true); // May 9 23:59 ICT
  assert.equal(canCancelLiveBooking(confirmed, Date.parse('2027-05-09T17:00:00Z')), false); // May 10 00:00 ICT
});

test('old snapshots remain readable and only actual accommodation IDs can receive a review', () => {
  const details = [{ accommodationId: null, accommodationName: 'Old hotel' }, { accommodationId: 'stay-2', accommodationName: 'Second hotel' }, { accommodationId: 'stay-2', accommodationName: 'Second hotel' }];
  assert.equal(snapshotTitle({ details }), 'Old hotel · Second hotel');
  assert.deepEqual([...reviewProperties(details)], [['stay-2', 'Second hotel']]);
  assert.equal(snapshotTitle({ details: [] }), 'Đơn đặt phòng');
});
