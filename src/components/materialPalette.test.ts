import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DARK_PALETTES,
  DEFAULT_DARK_PALETTE,
  DEFAULT_LIGHT_PALETTE,
  LIGHT_PALETTES,
  contrastRatio,
  formatMaterialTime,
  paletteToCssVars,
  pickMaterialPalette,
} from './materialPalette';

test('pickMaterialPalette is deterministic and returns dark/light base & track palettes', () => {
  const first = pickMaterialPalette('dQw4w9WgXcQ', 'dark');
  const second = pickMaterialPalette('dQw4w9WgXcQ', 'dark');
  assert.deepEqual(first, second);
  assert.ok(first.id in DARK_PALETTES);
  assert.equal(pickMaterialPalette('', 'dark').id, DEFAULT_DARK_PALETTE.id);
  assert.equal(pickMaterialPalette('', 'light').id, DEFAULT_LIGHT_PALETTE.id);

  const lightMatch = pickMaterialPalette('dQw4w9WgXcQ', 'light');
  assert.equal(lightMatch.id, first.id);
  assert.ok(lightMatch.id in LIGHT_PALETTES);

  const ids = new Set(
    ['a1', 'b2', 'c3', 'd4', 'e5', 'f6', 'g7', 'h8', 'i9', 'j10', 'k11', 'l12'].map(
      (id) => pickMaterialPalette(id).id
    )
  );
  assert.ok(ids.size >= 4);
});

test('all dark and light M3 palettes pass WCAG AA contrast for primary & surface pairs', () => {
  const all = [
    DEFAULT_DARK_PALETTE,
    DEFAULT_LIGHT_PALETTE,
    ...Object.values(DARK_PALETTES),
    ...Object.values(LIGHT_PALETTES),
  ];
  for (const p of all) {
    assert.ok(contrastRatio(p.onPrimary, p.primary) >= 4.5, `${p.id} onPrimary/primary`);
    assert.ok(
      contrastRatio(p.onPrimaryContainer, p.primaryContainer) >= 4.5,
      `${p.id} onPrimaryContainer/primaryContainer`
    );
    assert.ok(contrastRatio(p.onSurface, p.bg) >= 4.5, `${p.id} onSurface/bg`);
    assert.ok(contrastRatio(p.onSurface, p.surfaceContainer) >= 4.5, `${p.id} onSurface/container`);
    assert.ok(
      contrastRatio(p.inverseOnSurface, p.inverseSurface) >= 4.5,
      `${p.id} inverse toast contrast`
    );
  }
});

test('paletteToCssVars applies AMOLED true-black surfaces without changing primary accent', () => {
  const vars = paletteToCssVars(DARK_PALETTES.cobalt, true);
  assert.equal(vars['--m3-surface-dim'], '#000000');
  assert.equal(vars['--m3-primary'], DARK_PALETTES.cobalt.primary);
});

test('formatMaterialTime formats valid and edge-case durations cleanly', () => {
  assert.equal(formatMaterialTime(0), '0:00');
  assert.equal(formatMaterialTime(9.8), '0:09');
  assert.equal(formatMaterialTime(65), '1:05');
  assert.equal(formatMaterialTime(214), '3:34');
  assert.equal(formatMaterialTime(-12), '0:00');
  assert.equal(formatMaterialTime(Number.NaN), '0:00');
});
