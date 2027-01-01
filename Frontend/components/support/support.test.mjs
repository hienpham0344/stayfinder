import test from 'node:test';
import assert from 'node:assert/strict';

process.env.EXPO_PUBLIC_API_BASE_URL = 'https://stay.example.test';
const { supportApi, initialKind } = await import('../../services/support.ts');
const guest = supportApi('guest', false);
const result = { ticket: { id: 'a/b' }, messages: [] };

test('history and deep links unwrap results and encode identifiers', async t => {
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.headers.Authorization, 'Bearer guest');
    paths.push(url.replace(process.env.EXPO_PUBLIC_API_BASE_URL, ''));
    return Response.json({ code: 'SUCCESS', result: paths.length === 1 ? [result.ticket] : result });
  });
  assert.deepEqual(await guest.list(2), [result.ticket]);
  assert.deepEqual(await guest.detail('a/b'), result);
  assert.deepEqual(paths, ['/api/support/cases?page=2', '/api/support/cases/a%2Fb']);
});

test('creation keeps context, replies omit status unless admin explicitly decides', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push([new URL(url).pathname, opts.method, JSON.parse(opts.body)]);
    return Response.json({ code: 'SUCCESS', result });
  });
  const input = { kind: 'DISPUTE', subject: 'Stay', bookingId: 'b', targetId: 't', body: 'Issue', evidenceUrl: 'https://example.org/file' };
  assert.deepEqual(await guest.create({ ...input, subject: ' Stay ' }), result);
  await guest.reply('a/b', { body: ' ok ', status: 'RESOLVED' }, 'REJECTED');
  const admin = supportApi('admin', true);
  await admin.reply('a/b', { body: 'Checking' });
  assert.deepEqual(await admin.reply('a/b', { body: 'Done' }, 'RESOLVED'), result);
  const path = '/api/support/cases/a%2Fb/messages';
  assert.deepEqual(calls, [
    ['/api/support/cases', 'POST', input],
    [path, 'POST', { body: 'ok' }],
    [path, 'POST', { body: 'Checking' }],
    [path, 'POST', { body: 'Done', status: 'RESOLVED' }],
  ]);
});

test('invalid drafts stay local and offline errors propagate', async t => {
  assert.equal(initialKind('PROPERTY'), 'PROPERTY');
  assert.equal(initialKind('constructor'), 'HELP');
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  await assert.rejects(guest.create({ kind: 'HELP', subject: ' ', body: 'Hi' }));
  await assert.rejects(guest.reply('1', { body: ' ' }));
  await assert.rejects(guest.reply('1', { body: 'Hi', evidenceUrl: 'javascript:alert(1)' }));
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(guest.list(0));
  assert.equal(fetch.mock.callCount(), 1);
});
