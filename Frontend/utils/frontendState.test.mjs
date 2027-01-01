import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

assert.ok(existsSync(new URL('./frontendState.ts', import.meta.url)), 'shared booking model must exist');
const {
  createDraft,
  quoteBooking,
  toggleSaved,
  confirmBooking,
  cancelBooking,
  reviewBooking,
  validTravelDates,
  roomCanHost,
  formatDateRange,
  formatMoney,
  filterCatalog,
  canPayBooking,
  canCancelConfirmedBooking,
  todayInHoChiMinh,
  utf8ByteLength,
  validatePasswordBytes,
  capPaginationPages,
} = await import('./frontendState.ts');

const stay = {
  id: 'villa', title: 'Villa', type: 'Villas', pricePerNight: 1_000_000, cleaningFee: 150_000, serviceFee: 100_000,
  maxGuests: 4, rating: 4.9, location: { city: 'Đà Nẵng', province: 'Việt Nam' },
  amenities: [{ id: 'wifi', name: 'Wi-Fi' }],
  roomTiers: [
    { id: 'deluxe', pricePerNight: 1_000_000, maxGuests: 3, availableCount: 3 },
    { id: 'suite', pricePerNight: 1_800_000, maxGuests: 4, availableCount: 2 },
  ],
};
const draft = { ...createDraft(new Date('2026-11-05T05:00:00Z')), stayId: 'villa', tierId: 'suite', checkIn: '2026-11-12', checkOut: '2026-11-15' };
assert.equal(draft.checkIn, '2026-11-12');
assert.equal(createDraft(new Date('2026-12-31T05:00:00Z')).checkIn, '2027-01-01');
// Asia/Ho_Chi_Minh UTC+7 boundary: 2026-12-31T18:30:00Z is already 2027-01-01 01:30 ICT!
assert.equal(todayInHoChiMinh(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
assert.equal(quoteBooking(stay, draft, 24500).total, 5_650_000, 'Suite uses its own VND price + fees');
assert.equal(quoteBooking(stay, { ...draft, rewardApplied: true }, 24500).total, 5_400_000, '2500 points reduces total by 250,000 VND');
assert.equal(quoteBooking(stay, { ...draft, rooms: 2 }, 24500).roomTotal, 10_800_000, 'room count affects price');
assert.equal(quoteBooking(stay, { ...draft, rewardApplied: true }, 100).discount, 0, 'insufficient points cannot be spent');
assert.match(formatMoney(1_250_000), /1\.250\.000.*₫/);
assert.throws(() => quoteBooking(stay, { ...draft, tierId: 'missing' }, 24500), /Chọn phòng còn trống và đủ chỗ cho số khách/);
assert.throws(() => quoteBooking(stay, { ...draft, checkOut: draft.checkIn }, 24500), /Vui lòng chọn ngày lưu trú hợp lệ/);
assert.equal(validTravelDates('2026-11-04', '2026-11-07', new Date('2026-11-05T05:00:00Z')), false);
assert.equal(validTravelDates('2026-02-30', '2026-03-04', new Date('2026-01-01T05:00:00Z')), false);
assert.equal(validTravelDates('2026-11-12', '2026-11-15', new Date('2026-11-05T05:00:00Z')), true);
assert.equal(roomCanHost(stay.roomTiers[0], { ...draft, adults: 4, rooms: 1 }), false);
assert.equal(roomCanHost(stay.roomTiers[0], { ...draft, adults: 4, rooms: 2 }), true);
assert.equal(roomCanHost(stay.roomTiers[0], { ...draft, adults: 1.5 }), false, 'party counts must be integers');
assert.equal(roomCanHost(stay.roomTiers[0], { ...draft, children: -1 }), false);
assert.equal(roomCanHost(stay.roomTiers[0], { ...draft, rooms: 0 }), false);
assert.deepEqual(toggleSaved(['villa'], 'villa'), []);
assert.deepEqual(toggleSaved([], 'villa'), ['villa']);
const quote = quoteBooking(stay, draft, 24500);
const booking = { ...draft, id: 'SF-TEST', quote, status: 'upcoming', paymentMethod: 'CreditCard' };
assert.equal(confirmBooking([booking], booking).length, 1, 'confirmation is idempotent');
assert.equal(confirmBooking([], booking)[0].tierId, 'suite');
assert.equal(cancelBooking([booking], booking.id)[0].status, 'cancelled');
assert.equal(reviewBooking([booking], booking.id, 5, 'Great')[0].review, undefined, 'upcoming stay cannot be reviewed');
const reviewed = reviewBooking([{ ...booking, status: 'completed' }], booking.id, 4, ' Nice stay ');
assert.deepEqual(reviewed[0].review, { rating: 4, comment: 'Nice stay' });
assert.match(formatDateRange('2026-11-30', '2026-12-02'), /30.*11.*2.*12/);
assert.match(formatDateRange('2026-12-30', '2027-01-02'), /2026.*2027/);
const filters = { destination: 'Đà Nẵng', adults: 2, children: 0, rooms: 1, minPrice: 0, maxPrice: 5_000_000, rating: 0, types: [], amenities: [], sortBy: 'recommended' };
assert.equal(filterCatalog([stay], filters).length, 1);
assert.equal(filterCatalog([stay], { ...filters, types: ['Hotel'] }).length, 0);
assert.equal(filterCatalog([stay], { ...filters, rooms: 9 }).length, 0);
assert.equal(filterCatalog([stay], { ...filters, adults: 4, maxPrice: 1_500_000 }).length, 0, 'budget must cover a room that actually fits the party');
assert.equal(filterCatalog([stay], { ...filters, adults: 4 })[0].pricePerNight, 1_800_000, 'search displays the available suite rate');
assert.equal(filterCatalog([stay], { ...filters, minPrice: 1_500_000 })[0]?.pricePerNight, 1_800_000, 'a higher room tier can match the price range');
assert.equal(filterCatalog([stay], { ...filters, minPrice: 1_500_000 })[0]?.matchedTierId, 'suite', 'opening a filtered result must retain the room that matches its displayed price');
const poolStay = { ...stay, amenities: [{ id: 'pool', name: 'Hồ bơi vô cực' }] };
assert.equal(filterCatalog([poolStay], { ...filters, amenities: ['Pool'] }).length, 1, 'amenity filtering uses catalog IDs across languages');
const { availableRoom } = await import('./frontendState.ts');
assert.equal(availableRoom(stay, { ...draft, adults: 4 })?.id, 'suite', 'choose a room that fits instead of the first room');
assert.equal(availableRoom(stay, { ...draft, adults: 2 }, 'suite')?.id, 'suite', 'retain a valid explicit room selection');
assert.equal(availableRoom(stay, { ...draft, adults: 2 }, 'missing')?.id, 'deluxe', 'recover a stale tier selection');

const paymentDeadline = '2026-11-12T10:00:00Z';
const deadlineMs = Date.parse(paymentDeadline);
assert.equal(canPayBooking('PENDING', paymentDeadline, deadlineMs - 1), true);
assert.equal(canPayBooking('PENDING', paymentDeadline, deadlineMs), false, 'checkout closes at the deadline');
assert.equal(canPayBooking('CANCELLED', paymentDeadline, deadlineMs - 1), false);
assert.equal(canPayBooking('CONFIRMED', null, deadlineMs), false);
assert.equal(canPayBooking('PENDING', null, deadlineMs), true, 'legacy booking has no explicit deadline');

// Pre-check-in CONFIRMED cancellation in Asia/Ho_Chi_Minh timezone
assert.equal(canCancelConfirmedBooking('CONFIRMED', '2027-01-02', new Date('2027-01-01T16:59:59Z')), true); // 23:59:59 ICT Jan 1
assert.equal(canCancelConfirmedBooking('CONFIRMED', '2027-01-02', new Date('2027-01-01T17:00:00Z')), false); // 00:00:00 ICT Jan 2
assert.equal(canCancelConfirmedBooking('COMPLETED', '2027-01-10', new Date('2027-01-01T00:00:00Z')), false);

// UTF-8 72-byte BCrypt password validation
assert.equal(utf8ByteLength('a'.repeat(72)), 72);
assert.equal(validatePasswordBytes('a'.repeat(72)), '');
assert.ok(utf8ByteLength('ệ'.repeat(25)) > 72, '25 Vietnamese 3-byte chars exceed 72 UTF-8 bytes');
assert.match(validatePasswordBytes('ệ'.repeat(25)), /72 byte/);
assert.match(validatePasswordBytes('short'), /8 ký tự/);

// Pagination MAX_OFFSET = 10,000 cap
assert.equal(capPaginationPages(999, 20), 500);
assert.equal(capPaginationPages(12, 20), 12);
assert.equal(capPaginationPages(0, 20), 0);
