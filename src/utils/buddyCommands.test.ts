import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUDDY_COMMAND_CATALOG,
  extractWakeCommand,
  isInstantCommand,
  parseBuddyCommand,
} from './buddyCommands';

test('BUDDY_COMMAND_CATALOG exposes 50+ unique pre-made commands across categories', () => {
  assert.ok(BUDDY_COMMAND_CATALOG.length >= 50);
  const ids = new Set(BUDDY_COMMAND_CATALOG.map((item) => item.id));
  assert.equal(ids.size, BUDDY_COMMAND_CATALOG.length);
});

test('extractWakeCommand detects standard wake phrases and phonetic SpeechRecognition variants', () => {
  assert.deepEqual(extractWakeCommand('Hey Buddy pause music'), {
    matched: true,
    command: 'pause music',
  });
  assert.deepEqual(extractWakeCommand('hey body volume fifty'), {
    matched: true,
    command: 'volume fifty',
  });
  assert.deepEqual(extractWakeCommand('Buddy'), {
    matched: true,
    command: '',
  });
  assert.deepEqual(extractWakeCommand('just talking randomly'), {
    matched: false,
    command: '',
  });
});

test('parseBuddyCommand parses transport, seek, timestamp, volume, and like controls', () => {
  assert.deepEqual(parseBuddyCommand('pause music'), { type: 'pause' });
  assert.deepEqual(parseBuddyCommand('shuffle on'), { type: 'shuffle', value: true });
  assert.deepEqual(parseBuddyCommand('forward 15 seconds'), { type: 'seekBy', seconds: 15 });
  assert.deepEqual(parseBuddyCommand('rewind twenty seconds'), { type: 'seekBy', seconds: -20 });
  assert.deepEqual(parseBuddyCommand('jump to 1:30'), { type: 'seekTo', seconds: 90 });
  assert.deepEqual(parseBuddyCommand('jump to halfway'), { type: 'seekTo', seconds: 'halfway' });
  assert.deepEqual(parseBuddyCommand('set volume to fifty'), { type: 'volumeSet', value: 50 });
  assert.deepEqual(parseBuddyCommand('like this song'), { type: 'like', value: true });
  assert.deepEqual(parseBuddyCommand('restart song'), { type: 'restart' });
});

test('parseBuddyCommand parses navigation, theme, sleep timer, moods, and search/queue commands', () => {
  assert.deepEqual(parseBuddyCommand('open 3D lyrics'), { type: 'navigate', target: 'lyrics3d' });
  assert.deepEqual(parseBuddyCommand('open liked songs'), { type: 'navigate', target: 'liked' });
  assert.deepEqual(parseBuddyCommand('light mode'), { type: 'theme', value: 'light' });
  assert.deepEqual(parseBuddyCommand('AMOLED on'), { type: 'amoled', value: true });
  assert.deepEqual(parseBuddyCommand('sleep timer 30 minutes'), { type: 'sleepTimer', value: '30' });
  assert.deepEqual(parseBuddyCommand('play chill lofi'), {
    type: 'searchPlay',
    query: 'chill lofi beats',
    mode: 'play',
  });
  assert.deepEqual(parseBuddyCommand('queue Save Your Tears'), {
    type: 'searchPlay',
    query: 'Save Your Tears',
    mode: 'queue',
  });
  assert.deepEqual(parseBuddyCommand('search for A.R. Rahman'), {
    type: 'discoverSearch',
    query: 'A R Rahman',
  });
});

test('isInstantCommand treats discrete controls as instant and queries as buffered', () => {
  assert.equal(isInstantCommand(parseBuddyCommand('next')), true);
  assert.equal(isInstantCommand(parseBuddyCommand('volume 40%')), true);
  assert.equal(isInstantCommand(parseBuddyCommand('play midnight city')), false);
});
