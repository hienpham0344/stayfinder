import assert from 'node:assert/strict';
import test from 'node:test';
import { pageQuery } from '../services/api.ts';
import { demoManagementApi } from '../services/demoManagementApi.ts';
import {
  ADMIN_BOOKING_STATUS_FILTERS,
  ADMIN_PAYMENT_STATUS_FILTERS,
  LIVE_SEARCH_SORT_OPTIONS,
  adminBookingStatusBadge,
  adminPaymentStatusBadge,
  buildRecommendationsQuery,
  resolveLiveSearchSort,
} from './frontendFlows.ts';

test('live search sort presets only emit verified Backend sort and direction parameters', () => {
  const allowedFields = new Set(['createdAt', 'basePrice', 'name']);
  const allowedDirections = new Set(['asc', 'desc']);
  for (const option of LIVE_SEARCH_SORT_OPTIONS) {
    assert.ok(allowedFields.has(option.sort), `unexpected sort field: ${option.sort}`);
    assert.ok(allowedDirections.has(option.direction), `unexpected direction: ${option.direction}`);
  }
  assert.deepEqual(resolveLiveSearchSort('newest'), { sort: 'createdAt', direction: 'desc' });
  assert.deepEqual(resolveLiveSearchSort('price_asc'), { sort: 'basePrice', direction: 'asc' });
  assert.deepEqual(resolveLiveSearchSort('price_desc'), { sort: 'basePrice', direction: 'desc' });
  assert.deepEqual(resolveLiveSearchSort('name_asc'), { sort: 'name', direction: 'asc' });

  const params = new URLSearchParams(pageQuery(0, { q: 'Đà Nẵng', ...resolveLiveSearchSort('price_asc') }));
  assert.equal(params.get('sort'), 'basePrice');
  assert.equal(params.get('direction'), 'asc');
  assert.equal(params.get('q'), 'Đà Nẵng');
});

test('recommendations query clamps limits and only forwards valid future travel date ranges', () => {
  const futureCheckIn = '2029-05-10';
  const futureCheckOut = '2029-05-12';
  const withDates = new URLSearchParams(buildRecommendationsQuery({
    limit: 6,
    checkIn: futureCheckIn,
    checkOut: futureCheckOut,
    guests: 3,
  }));
  assert.deepEqual(Object.fromEntries(withDates), {
    limit: '6',
    guests: '3',
    checkIn: futureCheckIn,
    checkOut: futureCheckOut,
  });

  const invalidDates = new URLSearchParams(buildRecommendationsQuery({
    limit: 50,
    checkIn: '2020-01-10',
    checkOut: '2020-01-08',
    guests: 0,
  }));
  assert.deepEqual(Object.fromEntries(invalidDates), {
    limit: '20',
    guests: '1',
  });
});

test('admin bookings and payments filters and badges align with Backend enum statuses', async () => {
  assert.deepEqual(
    ADMIN_BOOKING_STATUS_FILTERS.map((item) => item.value),
    ['ALL', 'PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'],
  );
  assert.deepEqual(
    ADMIN_PAYMENT_STATUS_FILTERS.map((item) => item.value),
    ['ALL', 'PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'],
  );
  assert.equal(adminBookingStatusBadge('CONFIRMED').label, 'Đã xác nhận');
  assert.equal(adminBookingStatusBadge('CANCELLED').label, 'Đã hủy');
  assert.equal(adminPaymentStatusBadge('SUCCESS').label, 'Thành công');
  assert.equal(adminPaymentStatusBadge('REFUNDED').label, 'Đã hoàn tiền');

  const allBookings = await demoManagementApi.adminBookings(0);
  assert.ok(allBookings.content.length > 0);
  const pendingBookings = await demoManagementApi.adminBookings(0, 'PENDING');
  assert.ok(pendingBookings.content.every((item) => item.status === 'PENDING'));

  const allPayments = await demoManagementApi.adminPayments(0);
  assert.ok(allPayments.content.length > 0);
  const targetBookingId = allPayments.content[0].bookingId;
  const byBooking = await demoManagementApi.adminPayments(0, undefined, targetBookingId);
  assert.ok(byBooking.content.every((item) => item.bookingId === targetBookingId));
});
