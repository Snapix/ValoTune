import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_IMMERSIVE_LYRICS,
  EFFECT_PACK_MAP,
  IMMERSIVE_PRESETS,
  computeCameraOffsetZ,
  detectActivePresetId,
  evaluateEasing,
  normalizeImmersiveConfig,
} from './immersiveLyricsConfig';

test('normalizeImmersiveConfig clamps out-of-range values and falls back on bad enums', () => {
  const result = normalizeImmersiveConfig({
    zoom: 999,
    perspective: 100,
    depthSpacing: 5000,
    spread: -20,
    tilt: 400,
    depthBlur: 50,
    depthOpacity: 99,
    easing: 'invalid' as 'cubic',
    effectPack: 'bogus' as 'all',
    colorMode: 'nope' as 'dynamic',
    bgStyle: 'weird' as 'studio',
  });
  assert.equal(result.zoom, 160);
  assert.equal(result.perspective, 420);
  assert.equal(result.depthSpacing, 1800);
  assert.equal(result.spread, 50);
  assert.equal(result.tilt, 180);
  assert.equal(result.depthBlur, 10);
  assert.equal(result.depthOpacity, 75);
  assert.equal(result.easing, 'cubic');
  assert.equal(result.effectPack, 'all');
  assert.equal(result.colorMode, 'dynamic');
  assert.equal(result.bgStyle, 'studio');
});

test('computeCameraOffsetZ keeps default 290px and moves closer at higher zoom', () => {
  assert.equal(computeCameraOffsetZ(100), 290);
  assert.ok(computeCameraOffsetZ(150) < 290);
  assert.ok(computeCameraOffsetZ(70) > 290);
});

test('evaluateEasing honors endpoints and stays monotonic across all modes', () => {
  for (const mode of ['cubic', 'expo', 'smooth'] as const) {
    assert.equal(evaluateEasing(0, mode), 0);
    assert.equal(evaluateEasing(1, mode), 1);
    assert.ok(evaluateEasing(0.25, mode) < evaluateEasing(0.75, mode));
  }
});

test('detectActivePresetId matches defaults and custom presets accurately', () => {
  assert.equal(detectActivePresetId(DEFAULT_IMMERSIVE_LYRICS), 'balanced');
  const cinema = normalizeImmersiveConfig(IMMERSIVE_PRESETS.find(p => p.id === 'cinema')!.config);
  assert.equal(detectActivePresetId(cinema), 'cinema');
  assert.equal(detectActivePresetId({ ...DEFAULT_IMMERSIVE_LYRICS, zoom: 117 }), null);
});

test('every effect pack contains at least 3 valid active effects from all', () => {
  const allSet = new Set(EFFECT_PACK_MAP.all);
  assert.ok(EFFECT_PACK_MAP.all.length >= 25);
  for (const fx of ['gradient-flow', 'gradient-conic', 'text-pressure', 'fuzzy-glitch', 'neon-tube', 'liquid-chrome', 'prism-shift', 'vapor-trail', 'pulse-beat', 'hologram-scan', 'split-shadow']) {
    assert.ok(allSet.has(fx), `missing effect ${fx}`);
  }
  assert.equal(normalizeImmersiveConfig({ effectPack: 'expressive' }).effectPack, 'expressive');
  for (const [pack, list] of Object.entries(EFFECT_PACK_MAP)) {
    assert.ok(list.length >= 3, `${pack} too small`);
    for (const fx of list) {
      assert.ok(allSet.has(fx), `${pack} has unknown effect ${fx}`);
    }
  }
});
