import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseAndValidateBuddyAIJson,
  validateIntentToBuddyAction,
} from './intent-schema';

test('parseAndValidateBuddyAIJson parses clean JSON and markdown-wrapped JSON safely', () => {
  const clean = parseAndValidateBuddyAIJson(
    '{"intent":"OPEN_VIEW","parameters":{"view":"3d_lyrics"},"response":"Opening 3D lyrics."}'
  );
  assert.equal(clean?.intent, 'OPEN_VIEW');
  assert.equal(clean?.parameters.view, '3d_lyrics');

  const fenced = parseAndValidateBuddyAIJson(
    'Here is your command:\n```json\n{"intent":"play","parameters":{"song":"3D","artist":"Jungkook"},"response":"Playing 3D by Jungkook."}\n```'
  );
  assert.equal(fenced?.intent, 'PLAY');
  assert.equal(fenced?.parameters.song, '3D');
  assert.equal(fenced?.parameters.artist, 'Jungkook');
});

test('parseAndValidateBuddyAIJson rejects malformed JSON and downgrades unknown intents', () => {
  assert.equal(parseAndValidateBuddyAIJson('not json at all'), null);
  assert.equal(parseAndValidateBuddyAIJson('[1, 2, 3]'), null);

  const badIntent = parseAndValidateBuddyAIJson(
    '{"intent":"EXEC_ARBITRARY_JS","parameters":{"__proto__":{"polluted":true},"code":"alert(1)"},"response":"ok"}'
  );
  assert.equal(badIntent?.intent, 'UNKNOWN');
  assert.equal(Object.prototype.hasOwnProperty.call(badIntent?.parameters ?? {}, '__proto__'), false);
});

test('validateIntentToBuddyAction maps single, multi-song, full-site settings, sequence, and confirm intents safely', () => {
  const map = (json: string) => {
    const parsed = parseAndValidateBuddyAIJson(json);
    assert.ok(parsed);
    return validateIntentToBuddyAction(parsed, {
      currentTrack: { name: 'Blinding Lights', artist: 'The Weeknd' },
    }).action;
  };

  assert.deepEqual(
    map('{"intent":"OPEN_VIEW","parameters":{"view":"3d_lyrics"},"response":"Opening 3D lyrics."}'),
    { type: 'navigate', target: 'lyrics3d' }
  );
  assert.deepEqual(
    map('{"intent":"OPEN_VIEW","parameters":{"view":"settings_assistant"},"response":"Opening assistant settings."}'),
    { type: 'navigate', target: 'settings_assistant' }
  );
  assert.deepEqual(
    map('{"intent":"PLAY_MULTI","parameters":{"tracks":[{"song":"Dynamite","artist":"BTS"},{"song":"3D","artist":"Jungkook"}]},"response":"Playing mix."}'),
    {
      type: 'playMulti',
      mode: 'play',
      tracks: [
        { query: 'Dynamite BTS', label: 'Dynamite · BTS' },
        { query: '3D Jungkook', label: '3D · Jungkook' },
      ],
    }
  );
  assert.deepEqual(
    map('{"intent":"SET_SETTING","parameters":{"setting":"amoled","value":true},"response":"AMOLED on."}'),
    { type: 'amoled', value: true }
  );
  assert.deepEqual(
    map('{"intent":"SEQUENCE","parameters":{"steps":[{"intent":"PAUSE","parameters":{}},{"intent":"OPEN_VIEW","parameters":{"view":"home"}}]},"response":"Done."}'),
    {
      type: 'sequence',
      steps: [{ type: 'pause' }, { type: 'navigate', target: 'home' }],
    }
  );
  assert.deepEqual(
    map('{"intent":"OPEN_VIEW","parameters":{"view":"javascript:alert(1)"},"response":"Bad view."}'),
    { type: 'unknown', response: 'Which screen would you like to open?' }
  );
  assert.deepEqual(
    map('{"intent":"CHAT","parameters":{"message":"Hi! I am Valo."},"response":"Hi! I am Valo."}'),
    { type: 'chat', message: 'Hi! I am Valo.' }
  );
  assert.deepEqual(
    map('{"intent":"INSPECT","parameters":{"target":"playlists"},"response":"Checking playlists."}'),
    { type: 'inspectState', target: 'playlists' }
  );
  assert.deepEqual(
    map('{"intent":"BUILD_PLAYLIST","parameters":{"name":"Focus","query":"deep focus beats","count":99,"play":true},"response":"Building."}'),
    { type: 'playlistBuild', name: 'Focus', query: 'deep focus beats', count: 12, playAfter: true, openPlaylist: true }
  );
  assert.deepEqual(
    map('{"intent":"DISCOVER","parameters":{"query":"chill lofi","count":3,"mode":"queue","openDiscover":true},"response":"Finding."}'),
    { type: 'discoverPick', query: 'chill lofi', count: 3, mode: 'queue', openDiscover: true }
  );
  assert.deepEqual(
    map('{"intent":"REMOVE_FROM_QUEUE","parameters":{"index":2},"response":"Removing."}'),
    { type: 'removeQueueIndex', index: 2 }
  );
});

