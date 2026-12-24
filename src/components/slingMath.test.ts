import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRubberPull, resolveThrowDirection, stepSlingVolume } from './slingMath';

test('resolveThrowDirection maps pull opposite to launch direction', () => {
  // Pull right (+x) -> throws left (Previous track)
  assert.equal(resolveThrowDirection(1, 0), 'left');
  // Pull left (-x) -> throws right (Next track)
  assert.equal(resolveThrowDirection(-1, 0), 'right');
  // Pull down (+y) -> throws up (Volume +20%)
  assert.equal(resolveThrowDirection(0, 1), 'up');
  // Pull up (-y) -> throws down (Volume -20%)
  assert.equal(resolveThrowDirection(0, -1), 'down');
});

test('resolveThrowDirection handles zero pull and diagonal ties', () => {
  assert.equal(resolveThrowDirection(0, 0), 'none');
  assert.equal(resolveThrowDirection(0.002, -0.002), 'none');
  // Dominant horizontal pull
  assert.equal(resolveThrowDirection(0.85, 0.3), 'left');
  assert.equal(resolveThrowDirection(-0.85, -0.3), 'right');
  // Dominant vertical pull
  assert.equal(resolveThrowDirection(0.25, 0.9), 'up');
  assert.equal(resolveThrowDirection(-0.25, -0.9), 'down');
  // Exact 45deg tie favors horizontal
  assert.equal(resolveThrowDirection(1, 1), 'left');
  assert.equal(resolveThrowDirection(-1, -1), 'right');
});

test('applyRubberPull limits pull distance smoothly below maxPull', () => {
  const small = applyRubberPull(20, 0, 120, 'any');
  assert.ok(small.dist > 0 && small.dist < 22);
  assert.equal(small.ux, 1);
  assert.equal(small.uy, 0);

  const huge = applyRubberPull(0, 9999, 120, 'any');
  assert.ok(huge.dist <= 120 && huge.dist > 118);
  assert.equal(huge.ux, 0);
  assert.equal(huge.uy, 1);

  const horiz = applyRubberPull(40, 40, 120, 'horizontal');
  assert.ok(Math.abs(horiz.dy) < Math.abs(horiz.dx));
});

test('stepSlingVolume adjusts by 20% and clamps within 0..100', () => {
  assert.equal(stepSlingVolume(60, 'up'), 80);
  assert.equal(stepSlingVolume(90, 'up'), 100);
  assert.equal(stepSlingVolume(100, 'up'), 100);
  assert.equal(stepSlingVolume(60, 'down'), 40);
  assert.equal(stepSlingVolume(10, 'down'), 0);
  assert.equal(stepSlingVolume(0, 'down'), 0);
});
