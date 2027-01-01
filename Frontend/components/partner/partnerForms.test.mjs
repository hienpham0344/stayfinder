import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isValidPropertyImageUrl,
  parseOptionalCoordinate,
  propertyWrite,
  roomStatusDisplay,
  validIsoDate,
  vietnamDate,
  vietnamInstant,
} from './partnerForms.ts';

test('image URL validator allows https and loopback http://localhost or http://127.0.0.1 dev assets while rejecting arbitrary http', () => {
  assert.equal(isValidPropertyImageUrl(''), true);
  assert.equal(isValidPropertyImageUrl('https://images.unsplash.com/photo.jpg'), true);
  assert.equal(isValidPropertyImageUrl('http://127.0.0.1:49518/assets/room.jpg'), true);
  assert.equal(isValidPropertyImageUrl('http://localhost:8080/static/cover.png'), true);
  assert.equal(isValidPropertyImageUrl('http://evil.example.com/room.jpg'), false);
  assert.equal(isValidPropertyImageUrl('ftp://127.0.0.1/room.jpg'), false);
});

test('coordinates and pending property room badge reflect moderation state accurately', () => {
  assert.deepEqual(parseOptionalCoordinate('16.0544', -90, 90), { valid: true, value: 16.0544 });
  assert.deepEqual(parseOptionalCoordinate('95', -90, 90), { valid: false, value: null });
  assert.deepEqual(roomStatusDisplay('AVAILABLE', 'PENDING'), { label: 'Chờ duyệt lại', tone: 'warning' });
  assert.deepEqual(roomStatusDisplay('AVAILABLE', 'ACTIVE'), { label: 'Đang mở bán', tone: 'success' });
  assert.deepEqual(roomStatusDisplay('MAINTENANCE', 'PENDING'), { label: 'Bảo trì', tone: 'warning' });
});

test('editing cover and text preserves gallery, features, coordinates and loaded version', () => {
  const detail = { accommodation: { version: 9, latitude: 10.4, longitude: 106.8 }, imageUrls: ['old-cover', 'gallery-1', 'gallery-2'], featureIds: ['pool', 'wifi'] };
  const form = { name: ' Hotel ', address: ' Hue ', description: ' ', price: '500000', typeId: 'hotel', image: ' new-cover ' };
  const payload = propertyWrite(form, detail);
  assert.deepEqual(payload.imageUrls, ['new-cover', 'gallery-1', 'gallery-2']);
  assert.deepEqual(payload.featureIds, ['pool', 'wifi']);
  assert.equal(payload.latitude, 10.4); assert.equal(payload.longitude, 106.8); assert.equal(payload.version, 9);
  assert.equal(payload.name, 'Hotel'); assert.equal(payload.description, null);
  assert.deepEqual(propertyWrite({ ...form, image: '' }, detail).imageUrls, ['gallery-1', 'gallery-2']);
  assert.deepEqual(detail.imageUrls, ['old-cover', 'gallery-1', 'gallery-2']);
});

test('new property payload has no optimistic version or inherited resources', () => {
  const payload = propertyWrite({ name: 'Hotel', address: 'Hue', description: '', price: '100', typeId: 'hotel', image: '' }, null);
  assert.equal('version' in payload, false);
  assert.deepEqual(payload.imageUrls, []); assert.deepEqual(payload.featureIds, []);
});

test('promotion dates reject normalized impossible dates and accept leap dates', () => {
  for (const value of ['2027-02-29', '2028-02-30', '2027-13-01', '2027-00-01', '31/12/2027', '2027-1-01', '']) assert.equal(validIsoDate(value), false, value);
  assert.equal(validIsoDate('2028-02-29'), true);
  assert.equal(vietnamDate(new Date('2027-01-01T17:00:00Z')), '2027-01-02');
});

test('deferral interprets wall time in Vietnam, independent of client timezone', () => {
  assert.equal(vietnamInstant('2027-01-02 01:30'), '2027-01-01T18:30:00.000Z');
  for (const value of ['2027-02-29 10:00', '2027-01-01 24:00', '2027-01-01 10:60', '2027-01-01', 'bad']) assert.equal(vietnamInstant(value), null);
});
