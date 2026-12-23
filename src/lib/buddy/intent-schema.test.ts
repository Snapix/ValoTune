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

test('validateIntentToBuddyAction maps Step 5 AI outputs strictly to allowlisted ValoTune actions', () => {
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
    map('{"intent":"OPEN_VIEW","parameters":{"view":"lyrics"},"response":"Showing lyrics."}'),
    { type: 'navigate', target: 'lyrics' }
  );
  assert.deepEqual(
    map('{"intent":"PLAY","parameters":{"query":"3D"},"response":"Playing 3D."}'),
    { type: 'searchPlay', query: '3D', mode: 'play' }
  );
  assert.deepEqual(
    map('{"intent":"PLAY","parameters":{"song":"3D","artist":"Jungkook"},"response":"Playing 3D by Jungkook."}'),
    { type: 'searchPlay', query: '3D Jungkook', mode: 'play' }
  );
  assert.deepEqual(map('{"intent":"PAUSE","parameters":{},"response":"Paused."}'), { type: 'pause' });
  assert.deepEqual(map('{"intent":"RESTART","parameters":{},"response":"Restarting."}'), { type: 'restart' });
  assert.deepEqual(map('{"intent":"SIMILAR","parameters":{},"response":"Finding similar songs."}'), {
    type: 'similarMusic',
  });
  assert.deepEqual(map('{"intent":"WHATS_NEXT","parameters":{},"response":"Checking queue."}'), {
    type: 'whatsNext',
  });
  assert.deepEqual(
    map('{"intent":"VOLUME","parameters":{"direction":"down","delta":-10},"response":"Turning down."}'),
    { type: 'volumeDelta', delta: -10 }
  );
  assert.deepEqual(
    map('{"intent":"VOLUME","parameters":{"level":500},"response":"Setting max."}'),
    { type: 'volumeSet', value: 100 }
  );
  assert.deepEqual(
    map('{"intent":"DISCOVER","parameters":{"query":"peaceful relaxing music","mode":"play"},"response":"Playing peaceful music."}'),
    { type: 'searchPlay', query: 'peaceful relaxing music', mode: 'play' }
  );
  assert.deepEqual(
    map('{"intent":"OPEN_VIEW","parameters":{"view":"javascript:alert(1)"},"response":"Bad view."}'),
    { type: 'unknown', response: 'Which screen would you like to open?' }
  );
});
