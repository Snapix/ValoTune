import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectHardwareGlassTier,
  resolveGlassTier,
  useWebGLChrome,
  useWebGLDock,
  useWebGLHero,
} from './glassPerf';

test('selects lite tier for low-core, low-memory, reduced-motion, or save-data devices', () => {
  assert.equal(detectHardwareGlassTier({ hardwareConcurrency: 2, deviceMemory: 8 }), 'lite');
  assert.equal(detectHardwareGlassTier({ hardwareConcurrency: 8, deviceMemory: 4 }), 'lite');
  assert.equal(detectHardwareGlassTier({ prefersReducedMotion: true, hardwareConcurrency: 12 }), 'lite');
  assert.equal(detectHardwareGlassTier({ saveData: true, hardwareConcurrency: 12 }), 'lite');
});

test('selects balanced tier by default for mobile and capable desktops to preserve 60fps', () => {
  assert.equal(detectHardwareGlassTier({ hardwareConcurrency: 8, deviceMemory: 8, userAgent: 'Mozilla/5.0 (Linux; Android 14)' }), 'balanced');
  assert.equal(detectHardwareGlassTier({ hardwareConcurrency: 12, deviceMemory: 16, userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 'balanced');
});

test('honors explicit user overrides in resolveGlassTier', () => {
  assert.equal(resolveGlassTier('full', { hardwareConcurrency: 2 }), 'full');
  assert.equal(resolveGlassTier('balanced', { hardwareConcurrency: 2 }), 'balanced');
  assert.equal(resolveGlassTier('lite', { hardwareConcurrency: 16 }), 'lite');
  assert.equal(resolveGlassTier('auto', { hardwareConcurrency: 2 }), 'lite');
});

test('gates WebGL glass features cleanly per tier', () => {
  assert.equal(useWebGLChrome('full'), true);
  assert.equal(useWebGLChrome('balanced'), false);
  assert.equal(useWebGLChrome('lite'), false);

  assert.equal(useWebGLDock('full'), true);
  assert.equal(useWebGLDock('balanced'), true);
  assert.equal(useWebGLDock('lite'), false);

  assert.equal(useWebGLHero('full'), true);
  assert.equal(useWebGLHero('balanced'), true);
  assert.equal(useWebGLHero('lite'), false);
});
