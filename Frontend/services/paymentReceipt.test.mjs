import assert from 'node:assert/strict';
import test from 'node:test';

process.env.EXPO_PUBLIC_API_BASE_URL = 'https://example.test';
const { fetchReceipt, saveReceipt } = await import('./paymentReceipt.ts');

test('downloads the authenticated receipt verbatim without credentials in the URL or filename', async (t) => {
  const content = 'Biên lai · Đỗ An\nĐã hoàn: 10.000 VND';
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'SUCCESS', result: content }));
  const receipt = await fetchReceipt('booking-1', 'private-token');
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, 'https://example.test/api/bookings/booking-1/receipt');
  assert.equal(options.headers.Authorization, 'Bearer private-token');
  assert.deepEqual(receipt, { filename: 'StayFinder-booking-1.txt', content });
  const controller = new AbortController();
  controller.abort();
  assert.equal(await saveReceipt(receipt, controller.signal), undefined);
});

test('rejects missing payment and empty responses before saving', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'PAYMENT_NOT_FOUND' }, { status: 404 }));
  await assert.rejects(fetchReceipt('booking-1', 'token'), { code: 'PAYMENT_NOT_FOUND' });
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'SUCCESS', result: '' }));
  await assert.rejects(fetchReceipt('booking-1', 'token'), /Empty receipt/);
});

test('web download uses a UTF-8 text blob and releases its temporary URL', async (t) => {
  let clicked = false, removed = false, blob;
  const link = { click() { clicked = true; }, remove() { removed = true; } };
  globalThis.document = { createElement: () => link, body: { appendChild() {} } };
  t.after(() => { delete globalThis.document; });
  t.mock.method(URL, 'createObjectURL', (value) => { blob = value; return 'blob:receipt'; });
  const revoke = t.mock.method(URL, 'revokeObjectURL', () => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const content = 'Biên lai · Đỗ An';
  await saveReceipt({ filename: 'StayFinder-1.txt', content }, new AbortController().signal);
  assert.ok(clicked && removed);
  assert.equal(link.download, 'StayFinder-1.txt');
  assert.equal(link.href, 'blob:receipt');
  assert.equal(blob.type, 'text/plain;charset=utf-8');
  assert.equal(await blob.text(), content);
  t.mock.timers.tick(30000);
  assert.equal(revoke.mock.calls[0].arguments[0], 'blob:receipt');
});
