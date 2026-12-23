import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUDDY_COMMAND_CATALOG,
  extractWakeCommand,
  isInstantCommand,
  parseBuddyCommand,
  parseConfirmationReply,
  parseFastBuddyCommand,
  parseMultiSongRequest,
} from './buddyCommands';

test('BUDDY_COMMAND_CATALOG exposes 50+ unique pre-made commands across categories', () => {
  assert.ok(BUDDY_COMMAND_CATALOG.length >= 50);
  const ids = new Set(BUDDY_COMMAND_CATALOG.map((item) => item.id));
  assert.equal(ids.size, BUDDY_COMMAND_CATALOG.length);
});

test('extractWakeCommand strictly wakes on "Hey Val" / "Hey Valo" (and phonetic variants), ignoring casual mentions', () => {
  assert.deepEqual(extractWakeCommand('Hey Val pause music'), {
    matched: true,
    command: 'pause music',
  });
  assert.deepEqual(extractWakeCommand('Hey Valo open 3D lyrics'), {
    matched: true,
    command: 'open 3D lyrics',
  });
  assert.deepEqual(extractWakeCommand('hey value volume fifty'), {
    matched: true,
    command: 'volume fifty',
  });
  assert.deepEqual(extractWakeCommand('Hey Val'), {
    matched: true,
    command: '',
  });
  assert.deepEqual(extractWakeCommand('Val pause'), {
    matched: false,
    command: '',
  });
  assert.deepEqual(extractWakeCommand('just talking about valo randomly'), {
    matched: false,
    command: '',
  });
});

test('parseBuddyCommand fixes ASR 3D lyrics transcripts ("open threed lyrics") without confusing with Play 3D', () => {
  assert.deepEqual(parseBuddyCommand('open threed lyrics'), { type: 'navigate', target: 'lyrics3d' });
  assert.deepEqual(parseBuddyCommand('open three d lyrics'), { type: 'navigate', target: 'lyrics3d' });
  assert.deepEqual(parseBuddyCommand('open thread lyrics'), { type: 'navigate', target: 'lyrics3d' });
  assert.deepEqual(parseBuddyCommand('Open 3D lyrics'), { type: 'navigate', target: 'lyrics3d' });
  assert.deepEqual(parseBuddyCommand('Make lyrics immersive'), { type: 'navigate', target: 'lyrics3d' });
  assert.deepEqual(parseBuddyCommand('Show lyrics'), { type: 'navigate', target: 'lyrics' });
  assert.deepEqual(parseBuddyCommand('Play 3D'), { type: 'searchPlay', query: '3D', mode: 'play' });
  assert.deepEqual(parseBuddyCommand('Play 3D by Jungkook'), {
    type: 'searchPlay',
    query: '3D Jungkook',
    mode: 'play',
  });
});

test('parseMultiSongRequest resolves comma/and lists with artist propagation and "that artist"', () => {
  const result = parseMultiSongRequest(
    'song1, song3 ,song 4 , song 6 and song 10 by artist 2 ,song 8 but that artist'
  );
  assert.deepEqual(result, [
    { query: 'song1 artist 2', label: 'song1 · artist 2' },
    { query: 'song3 artist 2', label: 'song3 · artist 2' },
    { query: 'song 4 artist 2', label: 'song 4 · artist 2' },
    { query: 'song 6 artist 2', label: 'song 6 · artist 2' },
    { query: 'song 10 artist 2', label: 'song 10 · artist 2' },
    { query: 'song 8 artist 2', label: 'song 8 · artist 2' },
  ]);

  const parsed = parseFastBuddyCommand('play Dynamite, Butter by BTS, 3D by Jungkook');
  assert.deepEqual(parsed, {
    type: 'playMulti',
    mode: 'play',
    tracks: [
      { query: 'Dynamite BTS', label: 'Dynamite · BTS' },
      { query: 'Butter BTS', label: 'Butter · BTS' },
      { query: '3D Jungkook', label: '3D · Jungkook' },
    ],
  });
});

test('parseFastBuddyCommand handles chained commands, full settings, and leaves conversational prompts for AI', () => {
  assert.deepEqual(parseFastBuddyCommand('play 3D by Jungkook then open 3D lyrics'), {
    type: 'sequence',
    steps: [
      { type: 'searchPlay', query: '3D Jungkook', mode: 'play' },
      { type: 'navigate', target: 'lyrics3d' },
    ],
  });
  assert.deepEqual(parseFastBuddyCommand('open assistant settings'), {
    type: 'navigate',
    target: 'settings_assistant',
  });
  assert.deepEqual(parseFastBuddyCommand('set accent color to cyan'), {
    type: 'accent',
    color: '#22d3ee',
  });
  assert.equal(parseFastBuddyCommand('could you put on something gentle for reading at night'), null);
});

test('ambiguous or unknown commands trigger confirmation prompts and yes/no parsing', () => {
  const unclear = parseBuddyCommand('blorgflorp test confirmation', { confirmUnclear: true });
  assert.equal(unclear.type, 'confirm');
  const bare3d = parseBuddyCommand('3D', { confirmUnclear: true });
  assert.equal(bare3d.type, 'confirm');
  assert.equal(parseConfirmationReply('yes'), 'yes');
  assert.equal(parseConfirmationReply('nope'), 'no');
});

test('isInstantCommand treats discrete controls as instant and multi/queries as buffered', () => {
  assert.equal(isInstantCommand(parseBuddyCommand('next')), true);
  assert.equal(isInstantCommand(parseBuddyCommand('volume 40%')), true);
  assert.equal(isInstantCommand(parseBuddyCommand('play midnight city')), false);
  assert.equal(isInstantCommand(parseBuddyCommand('play Dynamite, Butter by BTS')), false);
});

test('parseBuddyCommand answers greetings, model questions, and ValoTune questions without play confirmation', () => {
  const hi = parseBuddyCommand('hi valo');
  assert.equal(hi.type, 'chat');

  const bareHi = parseBuddyCommand('hi');
  assert.equal(bareHi.type, 'chat');

  const model = parseBuddyCommand('what model are u ?');
  assert.deepEqual(model, { type: 'inspectState', target: 'model' });

  const about = parseBuddyCommand('whats valotune?');
  assert.equal(about.type, 'chat');
});

test('parseFastBuddyCommand handles agent Discover pick, Playlist builder, Queue inspect/remove, and wake stripping', () => {
  assert.deepEqual(parseFastBuddyCommand('hi valo open assistant settings'), {
    type: 'navigate',
    target: 'settings_assistant',
  });
  assert.deepEqual(parseFastBuddyCommand('find 3 chill lofi songs on discover and queue them'), {
    type: 'discoverPick',
    query: 'chill lofi',
    count: 3,
    mode: 'queue',
    openDiscover: true,
  });
  assert.deepEqual(parseFastBuddyCommand('create a workout playlist with 5 songs'), {
    type: 'playlistBuild',
    name: 'workout',
    query: 'workout songs',
    count: 5,
    playAfter: false,
    openPlaylist: true,
  });
  assert.deepEqual(parseFastBuddyCommand("what's in my queue?"), {
    type: 'inspectState',
    target: 'queue',
  });
  assert.deepEqual(parseFastBuddyCommand('remove track 2 from queue'), {
    type: 'removeQueueIndex',
    index: 2,
  });
});

