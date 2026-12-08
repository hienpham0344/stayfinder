import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPriceComparisonRows } from './priceComparison.ts';
import { priceComparisonPath } from '../services/api.ts';

test('builds comparison rows in backend order and marks the best quote', () => {
  const rows = buildPriceComparisonRows({
    accommodationId: 'stay-1', roomId: 'room-1', accommodationName: 'Villa Azure',
    roomName: 'Deluxe Ocean View', checkIn: '2027-01-10', checkOut: '2027-01-13',
    rooms: 1, guests: 2, nights: 3,
    quotes: [
      { provider: 'AGODA', status: 'AVAILABLE', pricePerNight: 900000, taxesAndFees: 100000,
        totalPrice: 2800000, currency: 'VND', availableRooms: 3, refundable: false,
        bestValue: true, bookingUrl: null, message: 'Agoda mock' },
      { provider: 'STAYFINDER', status: 'AVAILABLE', pricePerNight: 1000000, taxesAndFees: 0,
        totalPrice: 3000000, currency: 'VND', availableRooms: 1, refundable: true,
        bestValue: false, bookingUrl: null, message: 'StayFinder' },
      { provider: 'BOOKING', status: 'UNAVAILABLE', pricePerNight: null, taxesAndFees: null,
        totalPrice: null, currency: 'VND', availableRooms: null, refundable: false,
        bestValue: false, bookingUrl: null, message: 'Nhà cung cấp không phản hồi' },
    ],
  });

  assert.equal(rows[0].provider, 'Agoda');
  assert.equal(rows[0].totalText, '2.800.000 ₫');
  assert.equal(rows[0].detailText, '900.000 ₫ / đêm · 3 đêm');
  assert.equal(rows[0].bestValue, true);
  assert.equal(rows[2].totalText, 'Không có báo giá');
});

test('encodes all room comparison query parameters', () => {
  const path = priceComparisonPath('stay/1', 'room 1', '2027-01-10', '2027-01-13', 2, 4);
  assert.equal(path, '/api/accommodations/stay%2F1/price-comparison?roomId=room+1&checkIn=2027-01-10&checkOut=2027-01-13&rooms=2&guests=4');
});
