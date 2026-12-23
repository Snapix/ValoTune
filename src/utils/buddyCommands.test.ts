import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUDDY_COMMAND_CATALOG,
  extractWakeCommand,
  isInstantCommand,
  parseBuddyCommand,
  parseFastBuddyCommand,
} from './buddyCommands';

test('BUDDY_COMMAND_CATALOG exposes 50+ unique pre-made commands across categories', () => {
  assert.ok(BUDDY_COMMAND_CATALOG.length >= 50);
  const ids = new Set(BUDDY_COMMAND_CATALOG.map((item) => item.id));
  assert.equal(ids.size, BUDDY_COMMAND_CATALOG.length);
});

test('extractWakeCommand strictly wakes on "Hey Buddy" (and phonetic Hey Buddy variants), ignoring casual "buddy"', () => {
  assert.deepEqual(extractWakeCommand('Hey Buddy pause music'), {
    matched: true,
    command: 'pause music',
  });
  assert.deepEqual(extractWakeCommand('hey body volume fifty'), {
    matched: true,
    command: 'volume fifty',
  });
  assert.deepEqual(extractWakeCommand('Hey Buddy'), {
    matched: true,
    command: '',
  });
  assert.deepEqual(extractWakeCommand('Buddy pause'), {
    matched: false,
    command: '',
  });
  assert.deepEqual(extractWakeCommand('just talking with my buddy randomly'), {
    matched: false,
    command: '',
  });
});

test('parseBuddyCommand parses Step 5 commands accurately without confusing 3D lyrics vs 3D song', () => {
  assert.deepEqual(parseBuddyCommand('Open 3D lyrics'), { type: 'navigate', target: 'lyrics3d' });
  assert.deepEqual(parseBuddyCommand('Make lyrics immersive'), { type: 'navigate', target: 'lyrics3d' });
  assert.deepEqual(parseBuddyCommand('Show lyrics'), { type: 'navigate', target: 'lyrics' });
  assert.deepEqual(parseBuddyCommand('Play 3D'), { type: 'searchPlay', query: '3D', mode: 'play' });
  assert.deepEqual(parseBuddyCommand('Play 3D by Jungkook'), {
    type: 'searchPlay',
    query: '3D Jungkook',
    mode: 'play',
  });
  assert.deepEqual(parseBuddyCommand('Pause the music'), { type: 'pause' });
  assert.deepEqual(parseBuddyCommand('Play that again'), { type: 'restart' });
  assert.deepEqual(parseBuddyCommand('Find songs like this'), { type: 'similarMusic' });
  assert.deepEqual(parseBuddyCommand("What's next?"), { type: 'whatsNext' });
  assert.deepEqual(parseBuddyCommand('Turn it down a little'), { type: 'volumeDelta', delta: -10 });
  assert.deepEqual(parseBuddyCommand('Play something peaceful'), {
    type: 'searchPlay',
    query: 'peaceful relaxing ambient music',
    mode: 'play',
  });
});

test('parseFastBuddyCommand leaves open-ended conversational utterances for Local Qwen AI', () => {
  assert.equal(parseFastBuddyCommand('could you put on something gentle for reading at night'), null);
  assert.equal(parseFastBuddyCommand('i feel like upbeat electronic beats right now'), null);
  assert.deepEqual(parseFastBuddyCommand('shuffle on'), { type: 'shuffle', value: true });
  assert.deepEqual(parseFastBuddyCommand('repeat song'), { type: 'repeat', value: true });
  assert.deepEqual(parseFastBuddyCommand('forward 15 seconds'), { type: 'seekBy', seconds: 15 });
  assert.deepEqual(parseFastBuddyCommand('jump to 1:30'), { type: 'seekTo', seconds: 90 });
  assert.deepEqual(parseFastBuddyCommand('set volume to fifty'), { type: 'volumeSet', value: 50 });
});

test('isInstantCommand treats discrete controls as instant and queries/similar as buffered', () => {
  assert.equal(isInstantCommand(parseBuddyCommand('next')), true);
  assert.equal(isInstantCommand(parseBuddyCommand('volume 40%')), true);
  assert.equal(isInstantCommand(parseBuddyCommand('play midnight city')), false);
  assert.equal(isInstantCommand(parseBuddyCommand('find songs like this')), false);
});
