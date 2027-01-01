import assert from 'node:assert/strict';
import test from 'node:test';
import { apiRequest } from '../services/api.ts';

function slowRequest(_url, { signal }) {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

test('a stalled GET reaches a retryable timeout error while a user cancellation stays a cancellation', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const read = apiRequest('/stays', {}, 'http://localhost', slowRequest);
  t.mock.timers.tick(20000);
  await assert.rejects(read, (error) => error.status === 0 && error.message.includes('thử lại'));

  const controller = new AbortController();
  const cancelled = apiRequest('/stays', { signal: controller.signal }, 'http://localhost', slowRequest);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
});

test('all HTTP write methods (POST, PUT, PATCH, DELETE) also enforce the 20s AbortController timeout without mutating caller signal', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const caller = new AbortController();
    const write = apiRequest('/bookings', { method, signal: caller.signal }, 'http://localhost', slowRequest);
    t.mock.timers.tick(20000);
    assert.equal(caller.signal.aborted, false, `${method} timeout must not mutate caller AbortController`);
    await assert.rejects(write, (error) => error.status === 0 && error.message.includes('quá lâu'));
  }
});
