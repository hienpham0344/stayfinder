import assert from 'node:assert/strict';
import test from 'node:test';
import { apiErrorMessage } from './apiErrorMessage.ts';
import {
  isAvailableVoucher,
  reconcileSelectedVoucher,
  toggleVoucherSelection,
  visibleCheckoutVouchers,
} from './voucherSelection.ts';

const now = Date.parse('2027-01-01T10:00:00Z');
const future = '2027-01-02T10:00:00Z';
const past = '2027-01-01T09:59:59Z';

function makeVoucher(id, overrides = {}) {
  return {
    id,
    catalogId: `cat-${id}`,
    discountAmount: 100000,
    minSpend: 500000,
    status: 'AVAILABLE',
    expiresAt: future,
    ...overrides,
  };
}

test('isAvailableVoucher requires AVAILABLE status (or RESERVED with expired hold reservedUntil <= now) and a future expiry timestamp', () => {
  assert.equal(isAvailableVoucher(makeVoucher('v1'), now), true);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { expiresAt: '2027-01-01T10:00:00Z' }), now), false);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { expiresAt: past }), now), false);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { expiresAt: 'not-a-date' }), now), false);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { status: 'USED' }), now), false);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { status: 'EXPIRED' }), now), false);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { status: 'RESERVED', reservedUntil: null }), now), false);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { status: 'RESERVED', reservedUntil: '2027-01-01T10:05:00Z' }), now), false);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { status: 'RESERVED', reservedUntil: '2027-01-01T10:00:00Z' }), now), true);
  assert.equal(isAvailableVoucher(makeVoucher('v1', { status: 'RESERVED', reservedUntil: past }), now), true);
});

test('selected page-2 voucher stays visible and deselectable when refocus resets wallet to page 0', () => {
  const v1 = makeVoucher('v1', { discountAmount: 50000 });
  const v2 = makeVoucher('v2', { discountAmount: 80000 });
  const v3 = makeVoucher('v3', { discountAmount: 150000 });

  // Page 1 & 2 loaded; user selects v3.
  const fullWallet = { items: [v1, v2, v3], verified: true, more: false, error: '' };
  const selected = toggleVoucherSelection(null, v3, now);
  assert.equal(selected?.id, 'v3');
  assert.deepEqual(visibleCheckoutVouchers(selected, fullWallet, now).map((item) => item.id), ['v1', 'v2', 'v3']);

  // Refocus resets useCatalogPages back to page 0 with more=true (v3 not in page 0).
  const page0Wallet = { items: [v1, v2], verified: true, more: true, error: '' };
  const reconciled = reconcileSelectedVoucher(selected, page0Wallet, now);
  assert.equal(reconciled, selected);
  assert.deepEqual(
    visibleCheckoutVouchers(reconciled, page0Wallet, now).map((item) => item.id),
    ['v3', 'v1', 'v2'],
    'selected page-2 voucher remains rendered so checkout is never trapped',
  );

  // User can deselect the retained voucher directly.
  assert.equal(toggleVoucherSelection(reconciled, v3, now), null);

  // Even if page 0 contains only expired/used vouchers, the retained selection stays visible.
  const expiredPage0 = {
    items: [makeVoucher('old', { status: 'EXPIRED' })],
    verified: true,
    more: true,
    error: '',
  };
  assert.deepEqual(visibleCheckoutVouchers(selected, expiredPage0, now).map((item) => item.id), ['v3']);
});

test('reconcileSelectedVoucher clears selection when verified reload confirms voucher consumed, missing, or expired', () => {
  const v1 = makeVoucher('v1');
  const v3 = makeVoucher('v3');

  // Reloaded page returns v3 with USED status -> cleared immediately.
  const consumedWallet = {
    items: [v1, makeVoucher('v3', { status: 'USED' })],
    verified: true,
    more: true,
    error: '',
  };
  assert.equal(reconcileSelectedVoucher(v3, consumedWallet, now), null);
  assert.deepEqual(visibleCheckoutVouchers(v3, consumedWallet, now).map((item) => item.id), ['v1']);

  // Verified full reload (more=false, no error) omits v3 -> cleared immediately.
  const verifiedWithoutV3 = { items: [v1], verified: true, more: false, error: '' };
  assert.equal(reconcileSelectedVoucher(v3, verifiedWithoutV3, now), null);
  assert.deepEqual(visibleCheckoutVouchers(v3, verifiedWithoutV3, now).map((item) => item.id), ['v1']);

  // Clock passes v3.expiresAt -> cleared immediately even while more=true or unverified.
  const afterExpiry = Date.parse(future);
  assert.equal(reconcileSelectedVoucher(v3, { items: [v1], verified: true, more: true, error: '' }, afterExpiry), null);
  assert.equal(reconcileSelectedVoucher(v3, { items: [], verified: false, more: false, error: '' }, afterExpiry), null);

  // Unverified reload or error snapshot does not prematurely discard an unexpired selection.
  assert.equal(reconcileSelectedVoucher(v3, { items: [], verified: false, more: false, error: '' }, now), v3);
  assert.equal(reconcileSelectedVoucher(v3, { items: [v1], verified: true, more: false, error: 'offline' }, now), v3);

  // Reloading page 2 with an updated available v3 adopts the fresh server object without duplicating.
  const freshV3 = makeVoucher('v3', { minSpend: 750000 });
  const refreshedWallet = { items: [v1, freshV3], verified: true, more: false, error: '' };
  assert.equal(reconcileSelectedVoucher(v3, refreshedWallet, now), freshV3);
  assert.deepEqual(visibleCheckoutVouchers(v3, refreshedWallet, now), [v1, freshV3]);
});

test('toggleVoucherSelection rejects selecting expired or used vouchers but still allows deselecting them', () => {
  const expired = makeVoucher('v-exp', { expiresAt: past });
  const used = makeVoucher('v-used', { status: 'USED' });
  assert.equal(toggleVoucherSelection(null, expired, now), null);
  assert.equal(toggleVoucherSelection(null, used, now), null);
  assert.equal(toggleVoucherSelection(expired, expired, now), null);
});

test('apiErrorMessage covers METHOD_NOT_ALLOWED, UNSUPPORTED_MEDIA_TYPE, and all backend ErrorCode values', () => {
  const genericFallback = 'Chưa thể hoàn tất thao tác. Vui lòng thử lại.';
  const methodNotAllowed = apiErrorMessage(405, 'METHOD_NOT_ALLOWED');
  const unsupportedMediaType = apiErrorMessage(415, 'UNSUPPORTED_MEDIA_TYPE');

  assert.notEqual(methodNotAllowed, genericFallback);
  assert.notEqual(unsupportedMediaType, genericFallback);
  assert.equal(apiErrorMessage(405), methodNotAllowed);
  assert.equal(apiErrorMessage(415), unsupportedMediaType);
  assert.equal(apiErrorMessage(401, 'UNAUTHORIZED', '/api/auth/login'), 'Email hoặc mật khẩu không đúng.');

  const backendErrorCodes = [
    'VALIDATION_ERROR',
    'UNAUTHORIZED',
    'FORBIDDEN',
    'USER_NOT_FOUND',
    'ACCOMMODATION_NOT_FOUND',
    'ROOM_NOT_AVAILABLE',
    'PROMOTION_NOT_AVAILABLE',
    'DISCOUNT_EXCEEDS_TOTAL',
    'BOOKING_NOT_FOUND',
    'BOOKING_INVALID_STATE',
    'BOOKING_SNAPSHOT_REQUIRED',
    'PAYMENT_NOT_FOUND',
    'DUPLICATE_RESOURCE',
    'CONCURRENT_UPDATE',
    'TOO_MANY_REQUESTS',
    'RESOURCE_CONFLICT',
    'PAYMENT_INTAKE_UNAVAILABLE',
    'PAYMENT_CASE_INVALID_STATE',
    'PAYMENT_RECONCILIATION_DISABLED',
    'RESOURCE_NOT_FOUND',
    'METHOD_NOT_ALLOWED',
    'UNSUPPORTED_MEDIA_TYPE',
    'INTERNAL_SERVER_ERROR',
  ];
  for (const code of backendErrorCodes) {
    const message = apiErrorMessage(418, code);
    assert.ok(message && message !== genericFallback, `expected specific message for ${code}`);
  }
});
