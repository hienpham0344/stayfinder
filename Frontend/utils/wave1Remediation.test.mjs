import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSepayQrPayload,
  computeFormatBits,
  crc16CcittFalse,
  encodeQrMatrix,
  qrMatrixToSvgPath,
  resolveNapasBin,
} from './qrCode.ts';
import {
  AUTH_SESSION_STORAGE_KEY,
  createWebLocalStorageDriver,
  parseStoredSession,
  performSafeLogout,
  readPersistedSession,
  writePersistedSession,
} from './sessionStorage.ts';
import {
  isNumericalBestValue,
  resolveComparisonDataMode,
} from '../services/roomPriceComparison.ts';
import {
  clearReasonById,
  computeAdminPagination,
  updateReasonsById,
} from './adminModerationState.ts';
import { deriveDemoConfirmationState } from './confirmationState.ts';
import { apiRequest, ApiError } from '../services/api.ts';
import { demoManagementApi } from '../services/demoManagementApi.ts';
import { adminOpsApi } from '../services/adminOpsApi.ts';

test('ISO QR encoder produces valid Finder/Timing/DarkModule geometry, BCH format bits, and SVG path for VietQR & SePay payloads', () => {
  // Known ISO/IEC 18004 Annex C format info vector: Level L (01), Mask 0 (000) -> 0x77c4
  assert.equal(computeFormatBits(0b01, 0), 0x77c4);
  // Standard CCITT-FALSE check vector "123456789" -> "29B1"
  assert.equal(crc16CcittFalse('123456789'), '29B1');
  assert.equal(resolveNapasBin('MB'), '970422');
  assert.equal(resolveNapasBin('Vietcombank'), '970436');

  const vietQr = buildSepayQrPayload({
    accountNumber: '0123456789',
    amount: 2_000_000,
    paymentCode: 'SF99887766',
    bankCode: 'MB',
  });
  assert.ok(vietQr.startsWith('00020101021238'), 'EMVCo dynamic QR header');
  assert.ok(vietQr.includes('A000000727'), 'NAPAS AID');
  assert.ok(vietQr.includes('970422'), 'MB Bank BIN');
  assert.ok(vietQr.includes('54072000000'), 'Exact integer VND amount tag 54');
  assert.ok(vietQr.includes('SF99887766'), 'SePay payment code memo');
  assert.equal(vietQr.slice(-4), crc16CcittFalse(vietQr.slice(0, -4)), 'Valid EMVCo CRC-16 checksum');

  const matrix = encodeQrMatrix(vietQr);
  assert.equal(matrix.size, matrix.version * 4 + 17);
  // Top-left 7x7 finder outer corners & center must be dark
  assert.equal(matrix.modules[0][0], true);
  assert.equal(matrix.modules[0][6], true);
  assert.equal(matrix.modules[6][0], true);
  assert.equal(matrix.modules[3][3], true);
  assert.equal(matrix.modules[1][1], false);
  // Dark module at (4*V + 9, 8) = (size - 8, 8)
  assert.equal(matrix.modules[matrix.size - 8][8], true);

  const svg = qrMatrixToSvgPath(matrix, 4);
  assert.equal(svg.viewBoxSize, matrix.size + 8);
  assert.ok(svg.path.startsWith('M') && svg.path.endsWith('Z'));
});

test('persistent auth sessionStorage hydrates valid sessions, purges corrupted JSON, and always clears local state on offline logout', async () => {
  const backing = new Map();
  const driver = createWebLocalStorageDriver({
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => { backing.set(k, v); },
    removeItem: (k) => { backing.delete(k); },
  });

  const session = {
    token: 'jwt-token-123',
    user: { id: 'u1', fullName: 'Nguyễn Văn A', email: 'a@stayfinder.vn', phone: '0901234567', role: 'CUSTOMER', avatarUrl: null, loyaltyPoints: 2000, loyaltyTier: 1 },
  };
  await writePersistedSession(driver, session);
  const loaded = await readPersistedSession(driver);
  assert.deepEqual(loaded, session);

  backing.set(AUTH_SESSION_STORAGE_KEY, '{corrupted');
  assert.equal(await readPersistedSession(driver), null);
  assert.equal(backing.has(AUTH_SESSION_STORAGE_KEY), false, 'corrupted session payload is purged');
  assert.equal(parseStoredSession(JSON.stringify({ token: '', user: session.user })), null);

  await writePersistedSession(driver, session);
  let cleared = false;
  await performSafeLogout(
    session.token,
    async () => { throw new Error('Network unreachable / offline'); },
    async () => {
      cleared = true;
      await writePersistedSession(driver, null);
    },
  );
  assert.equal(cleared, true);
  assert.equal(await readPersistedSession(driver), null, 'offline logout still wipes stored session');
});

test('numerical bestValue never badges a pricier offer and dataMode defaults to SANDBOX on loopback URLs', () => {
  assert.equal(isNumericalBestValue(1_000_000, 800_000), false, '1M StayFinder must NOT be bestValue when OTA is 800k');
  assert.equal(isNumericalBestValue(800_000, 800_000), true);
  assert.equal(isNumericalBestValue(800_000, null), false);

  assert.equal(resolveComparisonDataMode('SANDBOX', 'https://api.stayfinder.vn'), 'SANDBOX');
  assert.equal(resolveComparisonDataMode('LIVE', 'http://127.0.0.1:8080'), 'LIVE');
  assert.equal(resolveComparisonDataMode(undefined, 'http://127.0.0.1:8080'), 'SANDBOX');
  assert.equal(resolveComparisonDataMode(undefined, 'http://localhost:49517'), 'SANDBOX');
  assert.equal(resolveComparisonDataMode(undefined, 'https://api.stayfinder.vn'), 'LIVE');
});

test('Demo statistics match 1x actual rows (no 3x multiplier), per-row moderation reasons never leak, and Admin Ops demo endpoints work', async () => {
  const adminStats = await demoManagementApi.adminStatistics();
  const partnerStats = await demoManagementApi.partnerStatistics();
  const allDemoBookings = await demoManagementApi.adminBookings(0);
  assert.equal(adminStats.totalBookings, allDemoBookings.totalElements, 'adminStatistics must equal 1x actual booking count');
  assert.equal(adminStats.totalBookings, partnerStats.totalBookings);

  // Per-row moderation reasonsById isolation
  let reasons = {};
  reasons = updateReasonsById(reasons, 'row-a', 'Thiếu ảnh giấy phép');
  reasons = updateReasonsById(reasons, 'row-b', 'Đủ điều kiện duyệt');
  assert.equal(reasons['row-a'], 'Thiếu ảnh giấy phép');
  assert.equal(reasons['row-b'], 'Đủ điều kiện duyệt');
  reasons = clearReasonById(reasons, 'row-a');
  assert.equal(reasons['row-a'], undefined);
  assert.equal(reasons['row-b'], 'Đủ điều kiện duyệt');

  // Pagination cap at MAX_OFFSET = 10,000
  const paged = computeAdminPagination(499, 800, 20);
  assert.equal(paged.cappedTotal, 500);
  assert.equal(paged.isCapped, true);
  assert.equal(paged.canNext, false);

  // Admin Ops offline demo roundtrip aligned with Backend enum constants
  const anomalies = await adminOpsApi.paymentAnomalies('demo-admin-token', 0);
  assert.ok(anomalies.content.length >= 2);
  assert.ok(anomalies.content.some((item) => item.caseReason === 'UNMATCHED'));
  const unmatchedId = anomalies.content.find((item) => item.caseReason === 'UNMATCHED').id;
  await assert.rejects(
    adminOpsApi.paymentAnomalyAction(unmatchedId, {
      requestId: '00000000-0000-4000-8000-000000000099',
      expectedVersion: 1,
      action: 'RESOLVE_MANUAL',
      note: 'Đối chiếu sổ phụ',
      evidenceReference: '',
    }, 'demo-admin-token'),
    /chứng từ/,
  );
  const resolvedCase = await adminOpsApi.paymentAnomalyAction(unmatchedId, {
    requestId: '00000000-0000-4000-8000-000000000100',
    expectedVersion: 1,
    action: 'RESOLVE_MANUAL',
    note: 'Đối chiếu sổ phụ',
    evidenceReference: 'BANK-STMT-9901',
  }, 'demo-admin-token');
  assert.equal(resolvedCase.caseStatus, 'RESOLVED_MANUAL');

  const exceptionTransfers = await adminOpsApi.paymentTransfers('demo-admin-token', 0, { disposition: 'EXCEPTION' });
  assert.equal(exceptionTransfers.content.length, 1);

  const token = 'demo-admin-token';
  const cancellation = anomalies.content.find((item) => item.caseReason === 'BOOKING_CANCELLED_REFUND');
  const command = (n, expectedVersion) => ({
    requestId: `00000000-0000-4000-8000-00000000010${n}`, expectedVersion, note: 'Đối chiếu hoàn tiền',
  });
  const requested = await adminOpsApi.createRefund(cancellation.id, command(1, cancellation.version), token);
  assert.equal(requested.status, 'REQUESTED');
  const refundReference = 'REF-BANK-1001';
  await assert.rejects(adminOpsApi.completeRefund(requested.id, { ...command(2, requested.version), refundReference }, token));
  const approved = await adminOpsApi.approveRefund(requested.id, command(3, requested.version), token);
  assert.equal(approved.status, 'APPROVED');
  const record = { ...command(4, approved.version), refundReference };
  const recorded = await adminOpsApi.recordRefundTransfer(requested.id, record, token);
  assert.equal(recorded.status, 'TRANSFER_RECORDED');
  assert.equal(recorded.settledAt, null);
  assert.deepEqual(await adminOpsApi.recordRefundTransfer(requested.id, record, token), recorded);
  await assert.rejects(adminOpsApi.recordRefundTransfer(requested.id, { ...record, refundReference: 'other' }, token));
  assert.equal((await adminOpsApi.paymentRefunds(token, 0, 'TRANSFER_RECORDED')).content[0].id, requested.id);
  const complete = { ...command(5, recorded.version), refundReference };
  const settledRefund = await adminOpsApi.completeRefund(requested.id, complete, token);
  assert.equal(settledRefund.status, 'SUCCEEDED');
  assert.deepEqual(await adminOpsApi.completeRefund(requested.id, complete, token), settledRefund);
  const detail = await adminOpsApi.paymentAnomalyDetail(cancellation.id, token);
  assert.equal(detail.caseView.caseStatus, 'REFUNDED');
  assert.deepEqual(detail.events.map((event) => event.action), [
    'REFUND_COMPLETED', 'REFUND_TRANSFER_RECORDED', 'REFUND_APPROVED', 'REFUND_REQUESTED', 'CASE_OPENED',
  ]);
});

test('BookingConfirmationExperience status derivation rejects missing or cancelled bookings and expectedTotalPrice 409 conflicts surface cleanly', async () => {
  assert.equal(deriveDemoConfirmationState(null).variant, 'missing');
  assert.equal(deriveDemoConfirmationState(undefined).variant, 'missing');
  assert.equal(deriveDemoConfirmationState({ status: 'cancelled' }).variant, 'cancelled');
  assert.equal(deriveDemoConfirmationState({ status: 'CANCELLED' }).title, 'Đặt phòng đã bị hủy');
  assert.equal(deriveDemoConfirmationState({ status: 'pending' }).variant, 'pending');
  assert.equal(deriveDemoConfirmationState({ status: 'upcoming' }).variant, 'confirmed');

  let postedBody = null;
  await assert.rejects(
    apiRequest(
      '/api/bookings',
      {
        method: 'POST',
        token: 'jwt-1',
        body: { accommodationId: 'acc-1', roomId: 'rm-1', checkIn: '2027-06-01', checkOut: '2027-06-03', quantity: 1, guests: 2, expectedTotalPrice: 2_000_000 },
      },
      'http://localhost:8080',
      async (_url, init) => {
        postedBody = JSON.parse(init.body);
        return Response.json({ code: 'CONFLICT', message: 'Room price changed' }, { status: 409 });
      },
    ),
    (err) => err instanceof ApiError && err.status === 409,
  );
  assert.equal(postedBody.expectedTotalPrice, 2_000_000);
});
