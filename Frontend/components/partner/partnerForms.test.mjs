import assert from 'node:assert/strict';
import test from 'node:test';
import { propertyWrite, validIsoDate, vietnamDate, vietnamInstant } from './partnerForms.ts';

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
