import assert from 'node:assert/strict';
import test from 'node:test';
import { apiRequest } from '../services/api.ts';

function slowRead(_url, { signal }) {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

test('a stalled read reaches a retryable error while a user cancellation stays a cancellation', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const read = apiRequest('/stays', {}, 'http://localhost', slowRead);
  t.mock.timers.tick(20000);
  await assert.rejects(read, (error) => error.status === 0 && error.message.includes('thử lại'));

  const controller = new AbortController();
  const cancelled = apiRequest('/stays', { signal: controller.signal }, 'http://localhost', slowRead);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
});

test('a slow write keeps its caller signal and may still complete after the read deadline', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  let finish;
  const write = apiRequest('/bookings', { method: 'POST', signal: controller.signal }, 'http://localhost', (_, { signal }) => {
    assert.equal(signal, controller.signal);
    return new Promise((resolve) => { finish = resolve; });
  });
  t.mock.timers.tick(25000);
  assert.equal(controller.signal.aborted, false);
  finish(Response.json({ code: 'SUCCESS', result: 'created' }));
  assert.equal(await write, 'created');
});
