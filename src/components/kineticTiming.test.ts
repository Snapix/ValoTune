import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeJumpDurationSec,
  easeOutCubic,
  easeOutExpo,
  findWordIndexAtMs,
  parseLrcTimestamp,
} from './kineticTiming';

test('parseLrcTimestamp handles MM:SS, HH:MM:SS, centiseconds, and seconds', () => {
  assert.equal(parseLrcTimestamp('01:23.450'), 83450);
  assert.equal(parseLrcTimestamp('01:23.45'), 83450);
  assert.equal(parseLrcTimestamp('01:23.4'), 83400);
  assert.equal(parseLrcTimestamp('00:02:05.125'), 125125);
  assert.equal(parseLrcTimestamp('1:00:00.000'), 3600000);
  assert.equal(parseLrcTimestamp('12.345s'), 12345);
  assert.equal(parseLrcTimestamp(''), 0);
});

test('easeOutCubic gives a visible smooth deceleration while easeOutExpo stays clamped', () => {
  assert.equal(easeOutCubic(-0.2), 0);
  assert.equal(easeOutCubic(0), 0);
  assert.ok(easeOutCubic(0.5) > 0.85 && easeOutCubic(0.5) < 0.9);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(1.5), 1);
  assert.ok(easeOutExpo(0.5) > easeOutCubic(0.5));
});

test('findWordIndexAtMs locates words accurately across rapid gaps and seeks', () => {
  const words = [
    { timeMs: 1000 },
    { timeMs: 1090 },
    { timeMs: 1180 },
    { timeMs: 1500 },
    { timeMs: 2400 },
    { timeMs: null },
  ];
  assert.equal(findWordIndexAtMs(words, 0), 0);
  assert.equal(findWordIndexAtMs(words, 999), 0);
  assert.equal(findWordIndexAtMs(words, 1000), 0);
  assert.equal(findWordIndexAtMs(words, 1090), 1);
  assert.equal(findWordIndexAtMs(words, 1179), 1);
  assert.equal(findWordIndexAtMs(words, 1180), 2);
  assert.equal(findWordIndexAtMs(words, 1505), 3);
  assert.equal(findWordIndexAtMs(words, 9999), 4);
});

test('computeJumpDurationSec keeps high-BPM crisp yet visible and clamps smoothly', () => {
  assert.equal(computeJumpDurationSec(120, true, false), 0.16);
  assert.ok(computeJumpDurationSec(250, true, false) >= 0.16 && computeJumpDurationSec(250, true, false) <= 0.18);
  assert.ok(computeJumpDurationSec(450, true, false) >= 0.29 && computeJumpDurationSec(450, true, false) <= 0.32);
  assert.equal(computeJumpDurationSec(1200, true, false), 0.42);
  assert.equal(computeJumpDurationSec(500, true, true), 0.28);
  assert.equal(computeJumpDurationSec(100, false, false), 0.26);
});
