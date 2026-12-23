import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAutoDpi } from './autoDpi';

test('computeAutoDpi handles 4K fullscreen PC, standard desktop, high-DPI laptop, and compact mobile', () => {
  const fourK = computeAutoDpi(2560, 1440, 1);
  assert.equal(fourK.density, 'spacious');
  assert.ok(fourK.scale > 1 && fourK.scale <= 1.16);
  assert.equal(fourK.isNarrow, false);
  assert.equal(fourK.touchMinPx, 40);

  const laptopHiDpi = computeAutoDpi(1280, 720, 1.5);
  assert.equal(laptopHiDpi.density, 'compact');
  assert.equal(laptopHiDpi.isCompactHeight, true);
  assert.ok(laptopHiDpi.scale >= 0.92 && laptopHiDpi.scale <= 0.94);

  const phone = computeAutoDpi(390, 844, 3);
  assert.equal(phone.isNarrow, true);
  assert.equal(phone.density, 'comfortable');
  assert.equal(phone.touchMinPx, 44);

  const compactPhone = computeAutoDpi(360, 640, 2);
  assert.equal(compactPhone.isNarrow, true);
  assert.equal(compactPhone.density, 'compact');
  assert.equal(compactPhone.touchMinPx, 44);
  assert.ok(compactPhone.fontSizePx >= 12.5);
});
