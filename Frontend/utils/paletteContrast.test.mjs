import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { COLORS } from '../constants/tokens.ts';

const luminance = (rgb) => rgb.map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const rgb = value => value.slice(1).match(/../g).map(hex => Number.parseInt(hex, 16));
const contrast = (foreground, background) => {
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

function loadPartnerTheme() {
  const filename = fileURLToPath(new URL('../components/dashboard/PartnerWorkspace.tsx', import.meta.url));
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText;
  const module = { exports: {} };
  const stub = new Proxy({}, { get: (_, prop) => (prop === 'create' ? (styles) => styles : () => null) });
  const localRequire = (id) => {
    if (id === 'react') return { default: { createElement: () => null } };
    if (id === 'react-native') return { Pressable: stub, ScrollView: stub, StyleSheet: stub, View: stub };
    if (id.endsWith('/tokens')) return { TYPOGRAPHY: { families: { regular: 'r', medium: 'm', semibold: 's', bold: 'b' } } };
    return stub;
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports.PARTNER_THEME;
}

test('customer text, muted accent, error toast, and control borders remain readable on shared dark surfaces', () => {
  for (const background of [COLORS.bgMain, COLORS.bgSurface, COLORS.bgSecondary]) {
    for (const foreground of [COLORS.textPrimary, COLORS.textSecondary, COLORS.textMuted, COLORS.textPlaceholder, COLORS.validation, COLORS.primaryMuted]) {
      assert(contrast(rgb(foreground), rgb(background)) >= 4.5, `${foreground} on ${background} must retain normal text contrast`);
    }
    assert(contrast(rgb(COLORS.borderControl), rgb(background)) >= 3, `${COLORS.borderControl} border on ${background} must meet 3:1 UI contrast`);
  }
  assert(contrast(rgb(COLORS.onPrimary), rgb(COLORS.primary)) >= 4.5);
  assert(contrast(rgb(COLORS.validation), rgb(COLORS.errorBg)) >= 4.5, 'error toast text must stay readable on errorBg');
});

test('light-theme admin and partner tokens and toast borders remain readable on light surfaces', () => {
  const partnerTheme = loadPartnerTheme();
  const lightSurfaces = [partnerTheme.surface, partnerTheme.canvas, partnerTheme.surfaceMuted];
  for (const background of lightSurfaces) {
    for (const foreground of [partnerTheme.ink, partnerTheme.subtle, partnerTheme.muted, partnerTheme.primary, partnerTheme.primaryHover]) {
      assert(contrast(rgb(foreground), rgb(background)) >= 4.5, `${foreground} on ${background} must meet 4.5:1 light-dashboard text contrast`);
    }
    assert(contrast(rgb(COLORS.borderDark), rgb(background)) >= 3, `AppNotice border ${COLORS.borderDark} on ${background} must meet 3:1 contrast`);
  }
});

test('global.css defines visible :focus-visible outline colors for both dark and light themes', () => {
  const css = readFileSync(new URL('../global.css', import.meta.url), 'utf8');
  const darkFocus = css.match(/(?:^|\n):where\([^)]+\):focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+(#[0-9A-Fa-f]{6})/i)?.[1];
  const lightFocus = css.match(/\[data-theme="light"\][^{]*:focus-visible\s*\{[^}]*outline(?:-color)?:\s*(?:2px\s+solid\s+)?(#[0-9A-Fa-f]{6})/i)?.[1];
  assert.ok(darkFocus, 'global.css must define a hex :focus-visible outline color for dark surfaces');
  assert.ok(lightFocus, 'global.css must define a light-theme :focus-visible outline color override');
  for (const background of [COLORS.bgMain, COLORS.bgSurface, COLORS.bgSecondary]) {
    assert(contrast(rgb(darkFocus), rgb(background)) >= 3, `dark focus ring ${darkFocus} on ${background} must meet 3:1`);
  }
  for (const background of ['#FFFFFF', '#F9FAFB', '#F8FAFC']) {
    assert(contrast(rgb(lightFocus), rgb(background)) >= 3, `light focus ring ${lightFocus} on ${background} must meet 3:1`);
  }
});

test('photo text stays readable over a worst-case white photo through the shared scrim', () => {
  const [r, g, b, alpha] = COLORS.photoScrim.match(/[\d.]+/g).map(Number);
  const composite = [r, g, b].map(value => value * alpha + 255 * (1 - alpha));
  assert(contrast(rgb(COLORS.photoText), composite) >= 4.5);
});
