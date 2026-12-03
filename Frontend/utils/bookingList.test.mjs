import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingTab, bookingStatusText, snapshotTitle, reviewProperties } from '../components/bookings/bookingList.ts';

test('tabs group pending and confirmed separately from completed and cancelled', () => {
  assert.deepEqual(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'].map(bookingTab), ['upcoming', 'upcoming', 'completed', 'cancelled']);
});

test('an expired hold retains the API status until cancellation is recorded', () => {
  const hold = { status: 'PENDING', expiresAt: '2027-03-08T10:00:00Z' };
  const expiry = Date.parse(hold.expiresAt);
  assert.equal(bookingStatusText(hold, expiry - 1), 'Chờ thanh toán');
  assert.equal(bookingStatusText(hold, expiry), 'Hết hạn thanh toán');
  assert.equal(bookingStatusText({ ...hold, status: 'CANCELLED', cancellationReason: 'EXPIRED' }, expiry), 'Đã hủy do hết hạn');
});

test('old snapshots remain readable and only actual accommodation IDs can receive a review', () => {
  const details = [{ accommodationId: null, accommodationName: 'Old hotel' }, { accommodationId: 'stay-2', accommodationName: 'Second hotel' }, { accommodationId: 'stay-2', accommodationName: 'Second hotel' }];
  assert.equal(snapshotTitle({ details }), 'Old hotel · Second hotel');
  assert.deepEqual([...reviewProperties(details)], [['stay-2', 'Second hotel']]);
  assert.equal(snapshotTitle({ details: [] }), 'Đơn đặt phòng');
});
