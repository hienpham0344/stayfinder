import assert from 'node:assert/strict';
import test from 'node:test';
import { tripQuery } from '../components/search/catalogSelection.ts';
import { roomForTrip, selectedRooms } from '../components/room/liveRoomChoice.ts';

const room = { id: 'first', accommodationId: 'stay', status: 'AVAILABLE', price: 500000, capacity: 2 };
test('a requested physical room never falls back to a different price or property', () => {
  const second = { ...room, id: 'other', price: 750000 };
  assert.equal(roomForTrip([room, second], 'stay', 2, 'other'), second);
  assert.equal(roomForTrip([room], 'stay', 2, 'gone'), undefined);
  assert.equal(roomForTrip([room], 'another-stay', 2), undefined);
  for (const change of [{ capacity: 1 }, { price: null }, { price: 0 }, { status: 'MAINTENANCE' }]) {
    assert.equal(roomForTrip([{ ...room, ...change }], 'stay', 2), undefined);
  }
});

test('the selected physical room and dates survive a direct selection URL', () => {
  const party = { checkIn: '2027-05-02', checkOut: '2027-05-04', guests: 3 };
  assert.deepEqual(Object.fromEntries(new URLSearchParams(tripQuery('property', party, 'physical-room'))),
    { id: 'property', checkIn: '2027-05-02', checkOut: '2027-05-04', guests: '3', roomId: 'physical-room' });
});

test('split parties require distinct available rooms in one property with enough combined capacity', () => {
  const rows = [room, { ...room, id: 'other', capacity: 1, price: 320000 }];
  const ids = ['other', 'first'];
  const choice = selectedRooms(rows, 'stay', ids, 3);
  assert.equal(choice.ready, true);
  assert.equal(choice.capacity, 3);
  assert.equal(choice.nightly, 820000);
  assert.equal(selectedRooms(rows, 'stay', ids, 4).ready, false);
  assert.equal(selectedRooms(rows, 'stay', ids, 1).ready, false);
  assert.equal(selectedRooms(rows, 'stay', ['first', 'first'], 2).ready, false);
  assert.equal(selectedRooms(rows.slice(1), 'stay', ids, 3).ready, false);
  for (const change of [{ accommodationId: 'elsewhere' }, { status: 'MAINTENANCE' }]) {
    assert.equal(selectedRooms([{ ...room, ...change }, rows[1]], 'stay', ids, 2).ready, false);
  }
});
