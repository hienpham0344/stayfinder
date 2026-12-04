import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { TYPOGRAPHY } from '../constants/tokens.ts';
import { screenLayout } from './screenLayout.ts';
import { apiErrorMessage } from './apiErrorMessage.ts';

function loadAppText(os) {
  const filename = fileURLToPath(new URL('../components/ui/AppText.tsx', import.meta.url));
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText;
  const module = { exports: {} };
  const noop = () => null;
  const localRequire = (id) => {
    if (id === 'react') return { default: { createElement: noop }, createContext: () => ({ Provider: noop }), forwardRef: (fn) => fn, useContext: noop };
    if (id === 'react-native') return { Platform: { OS: os }, StyleSheet: { flatten: (s) => s }, Text: noop };
    if (id.endsWith('/tokens')) return { TYPOGRAPHY };
    throw new Error(`Unexpected import: ${id}`);
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports;
}

const clear = { top: 0, bottom: 0, left: 0, right: 0 };
test('safe insets and system text size decide form layout without device-name assumptions', () => {
  const small = screenLayout(393, 873, 1, { ...clear, left: 20, right: 20 });
  assert.equal(small.availableWidth, 353);
  assert.equal(small.gutter, 16);
  assert.equal(small.compact, true);
  assert.equal(screenLayout(1024, 768, 1, clear).wide, true);
  assert.equal(screenLayout(1024, 768, 1.6, clear).wide, false);
  assert.equal(screenLayout(412, 320, 1, clear).compact, true);
});
test('Vietnamese errors preserve actionable distinctions without exposing server text', () => {
  assert.equal(apiErrorMessage(401, 'UNAUTHORIZED', '/api/auth/login'), 'Email hoặc mật khẩu không đúng.');
  assert.match(apiErrorMessage(401, 'UNAUTHORIZED', '/api/bookings'), /đăng nhập lại/);
  assert.match(apiErrorMessage(409, 'ROOM_NOT_AVAILABLE'), /Phòng không còn trống/);
  assert.match(apiErrorMessage(409, 'CONCURRENT_UPDATE'), /tải lại/);
  assert.match(apiErrorMessage(0), /kết nối/);
  assert.match(apiErrorMessage(500, 'UNRECOGNIZED'), /Máy chủ/);
});
test('AppText resolveTextStyle enforces 1.5x lineHeight, font-weight mapping, fallback, and Android padding', () => {
  const { resolveTextStyle: resolveIos } = loadAppText('ios');
  const { resolveTextStyle: resolveAndroid } = loadAppText('android');

  assert.equal(resolveIos({ fontSize: 16 }, true).lineHeight, 24);
  assert.equal(resolveIos({ fontSize: 16, lineHeight: 18 }, true).lineHeight, 24);
  assert.equal(resolveIos({ fontSize: 16, lineHeight: 30 }, true).lineHeight, 30);
  assert.equal(resolveIos({ fontSize: 13 }, true).lineHeight, 20);

  assert.deepEqual(resolveIos({ fontWeight: '700' }, true), { fontFamily: TYPOGRAPHY.families.bold, fontWeight: undefined });
  assert.deepEqual(resolveIos({ fontWeight: 'bold' }, true), { fontFamily: TYPOGRAPHY.families.bold, fontWeight: undefined });
  assert.deepEqual(resolveIos({ fontWeight: '600' }, true), { fontFamily: TYPOGRAPHY.families.semibold, fontWeight: undefined });
  assert.deepEqual(resolveIos({ fontWeight: '500' }, true), { fontFamily: TYPOGRAPHY.families.medium, fontWeight: undefined });
  assert.deepEqual(resolveIos({ fontWeight: '400' }, true), { fontFamily: TYPOGRAPHY.families.regular, fontWeight: undefined });
  assert.deepEqual(resolveIos({ fontFamily: TYPOGRAPHY.monoFamily, fontWeight: '700' }, true), { fontFamily: TYPOGRAPHY.monoFamily, fontWeight: '700' });

  assert.deepEqual(resolveIos({ fontFamily: TYPOGRAPHY.families.bold }, false), { fontFamily: undefined, fontWeight: '700' });
  assert.deepEqual(resolveIos({ fontFamily: TYPOGRAPHY.families.semibold }, false), { fontFamily: undefined, fontWeight: '600' });
  assert.deepEqual(resolveIos({ fontFamily: TYPOGRAPHY.families.medium }, false), { fontFamily: undefined, fontWeight: '500' });
  assert.deepEqual(resolveIos({ fontFamily: TYPOGRAPHY.families.regular }, false), { fontFamily: undefined, fontWeight: '400' });
  assert.deepEqual(resolveIos({ fontFamily: TYPOGRAPHY.families.regular, fontWeight: '600' }, false), { fontFamily: undefined, fontWeight: '600' });

  assert.equal(resolveAndroid({ fontSize: 16 }, true).includeFontPadding, true);
  assert.equal(resolveIos({ fontSize: 16 }, true).includeFontPadding, undefined);
});
