import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { createNoticeStore } from '../components/ui/noticeStore.ts';

function loadNoticeScope() {
  const filename = fileURLToPath(new URL('../components/ui/AppNotice.tsx', import.meta.url));
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText;
  const module = { exports: {} };
  const noop = () => null;
  const localRequire = (id) => {
    if (id === 'react') return { createContext: () => ({ Provider: noop }), useContext: noop, useEffect: noop, useMemo: (fn) => fn(), useSyncExternalStore: noop };
    if (id === 'react-native') return { Platform: { select: (v) => v.default }, Pressable: noop, StyleSheet: { create: (s) => s }, View: noop };
    if (id.endsWith('/tokens')) return { COLORS: {}, RADII: {}, SPACING: {}, TYPOGRAPHY: { families: {} } };
    if (id === './noticeStore') return { createNoticeStore };
    return new Proxy({}, { get: () => noop });
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports.noticeScope;
}

test('dismissal affects only the current toast and preserves recent notifications', () => {
  const store = createNoticeStore();
  const changes = [];
  const unsubscribe = store.subscribe(() => changes.push(store.getSnapshot()));
  store.notify('Saved');
  const first = store.getSnapshot().toast.id;
  store.notify('Booked');
  store.dismiss(first);
  assert.equal(store.getSnapshot().toast.message, 'Booked');
  store.notify('Removed', { toast: false });
  store.dismiss(store.getSnapshot().toast.id);
  assert.deepEqual(store.getSnapshot().recent.map((notice) => notice.message), ['Removed', 'Booked', 'Saved']);
  assert.equal(store.getSnapshot().toast, null);
  unsubscribe();
  store.notify('Another update');
  assert.equal(changes.length, 4);
});

test('notification kinds default to success, survive history, and preserve active toast kind', () => {
  const store = createNoticeStore();
  store.notify('Đã lưu');
  store.notify('Cần kiểm tra', { kind: 'info', toast: false });
  store.notify('Không thể lưu', { kind: 'error' });
  assert.deepEqual(store.getSnapshot().recent.map((entry) => entry.kind), ['error', 'info', 'success']);
  assert.equal(store.getSnapshot().toast.kind, 'error');
});

test('AppNoticeProvider scopes separate accounts and workspaces while bounding history to 12 items', () => {
  const noticeScope = loadNoticeScope();
  assert.equal(noticeScope(true, 'user-a', 'admin'), 'user-a');
  assert.equal(noticeScope(true, 'user-b', 'admin'), 'user-b');
  assert.equal(noticeScope(true, undefined, 'admin'), 'guest');
  assert.equal(noticeScope(false, undefined, 'admin'), 'admin');
  assert.equal(noticeScope(false, undefined, 'partner'), 'partner');
  assert.equal(noticeScope(false, undefined, '(tabs)'), 'customer');
  assert.equal(noticeScope(false, undefined, undefined), 'customer');

  const storesByScope = new Map();
  const storeFor = (scope) => {
    if (!storesByScope.has(scope)) storesByScope.set(scope, createNoticeStore());
    return storesByScope.get(scope);
  };
  const oldAccount = storeFor(noticeScope(true, 'user-a', undefined));
  const newAccount = storeFor(noticeScope(true, 'user-b', undefined));
  for (let i = 0; i < 20; i++) oldAccount.notify(String(i));
  assert.equal(oldAccount.getSnapshot().recent.length, 12);
  assert.deepEqual(newAccount.getSnapshot(), { recent: [], toast: null });
});
