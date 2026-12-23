import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DISCOVERY_SEED_POOL,
  MAX_SEEN_IDS,
  appendSeenIds,
  assembleFreshHomeFeed,
  dropOldestHalf,
  getTimeBucket,
  pickDiscoverySeeds,
  pickPersonalizationSeeds,
} from './homeFeed';
import type { Song } from '../types';

function makeSong(id: string, artist = 'Artist'): Song {
  return { videoId: id, name: `Track ${id}`, artist, thumb: `https://img/${id}.jpg`, duration: 180 };
}

function makeRng(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('DISCOVERY_SEED_POOL has 25+ unique queries covering time-of-day, genres, and languages', () => {
  assert.ok(DISCOVERY_SEED_POOL.length >= 25, `Expected >=25 seeds, got ${DISCOVERY_SEED_POOL.length}`);
  const uniqueQueries = new Set(DISCOVERY_SEED_POOL.map(s => s.query.toLowerCase()));
  assert.equal(uniqueQueries.size, DISCOVERY_SEED_POOL.length);
  const groups = new Set(DISCOVERY_SEED_POOL.map(s => s.group));
  assert.ok(groups.has('time'));
  assert.ok(groups.has('genre'));
  assert.ok(groups.has('language'));
  assert.equal(getTimeBucket(8), 'morning');
  assert.equal(getTimeBucket(14), 'afternoon');
  assert.equal(getTimeBucket(19), 'evening');
  assert.equal(getTimeBucket(1), 'lateNight');
});

test('pickDiscoverySeeds picks 4 fresh seeds not in lastSeeds', () => {
  const first = pickDiscoverySeeds([], { count: 4, hour: 9, rng: makeRng(1) });
  assert.equal(first.length, 4);
  assert.ok(first.some(s => s.group === 'time' && s.timeBucket === 'morning'));

  const lastQueries = first.map(s => s.query);
  const second = pickDiscoverySeeds(lastQueries, { count: 4, hour: 9, rng: makeRng(2) });
  assert.equal(second.length, 4);
  for (const seed of second) {
    assert.ok(!lastQueries.includes(seed.query), `Seed repeated from lastSeeds: ${seed.query}`);
  }
});

test('appendSeenIds caps rolling list at MAX_SEEN_IDS (100) and moves duplicates to tail', () => {
  const initial = Array.from({ length: 95 }, (_, i) => `t${i}`);
  const updated = appendSeenIds(initial, ['t0', 'new1', 'new2', 'new3', 'new4', 'new5', 'new6'], MAX_SEEN_IDS);
  assert.equal(updated.length, MAX_SEEN_IDS);
  assert.equal(updated[updated.length - 1], 'new6');
  assert.equal(updated.includes('t0'), true);
  assert.equal(updated.includes('t1'), false);
});

test('dropOldestHalf removes oldest 50% of seen IDs', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.deepEqual(dropOldestHalf(ids), ['d', 'e', 'f']);
  assert.deepEqual(dropOldestHalf(['only']), []);
});

test('assembleFreshHomeFeed filters seenIds and drops oldest 50% to backfill when short', () => {
  const shelfSongs = Array.from({ length: 12 }, (_, i) => makeSong(`s${i}`));
  const seenIds = shelfSongs.slice(0, 10).map(s => s.videoId);

  const result = assembleFreshHomeFeed({
    discoverySections: [{ title: 'Fresh mix', songs: shelfSongs }],
    personalizedPool: [],
    seenIds,
    displayCount: 12,
    isReturningUser: false,
    rng: makeRng(7),
  });

  assert.equal(result.didTrimSeen, true);
  assert.ok(result.sections[0].songs.length >= 6);
  // The two unseen songs must definitely be included.
  const outIds = new Set(result.sections[0].songs.map(s => s.videoId));
  assert.ok(outIds.has('s10'));
  assert.ok(outIds.has('s11'));
  // Rolling seen list must remain bounded and include displayed IDs.
  assert.ok(result.nextSeenIds.length <= MAX_SEEN_IDS);
});

test('assembleFreshHomeFeed mixes ~70% personalized and ~30% fresh discovery for returning users', () => {
  const personal = Array.from({ length: 40 }, (_, i) => makeSong(`p${i}`, 'Fav Artist'));
  const discA = Array.from({ length: 20 }, (_, i) => makeSong(`da${i}`, 'New A'));
  const discB = Array.from({ length: 20 }, (_, i) => makeSong(`db${i}`, 'New B'));

  const result = assembleFreshHomeFeed({
    discoverySections: [
      { title: 'Shelf A', songs: discA },
      { title: 'Shelf B', songs: discB },
    ],
    personalizedPool: personal,
    seenIds: [],
    displayCount: 10,
    isReturningUser: true,
    rng: makeRng(11),
  });

  assert.equal(result.sections[0].songs.length, 10);
  assert.equal(result.sections[1].songs.length, 10);
  const shelfAPersonal = result.sections[0].songs.filter(s => s.videoId.startsWith('p')).length;
  const shelfBPersonal = result.sections[1].songs.filter(s => s.videoId.startsWith('p')).length;
  assert.equal(shelfAPersonal, 7);
  assert.equal(shelfBPersonal, 7);
  // Zero cross-shelf duplicates.
  const allIds = result.sections.flatMap(sec => sec.songs.map(s => s.videoId));
  assert.equal(new Set(allIds).size, allIds.length);
});

test('pickPersonalizationSeeds prioritizes liked and recent artists and avoids lastSeeds', () => {
  const liked = [makeSong('1', 'AR Rahman'), makeSong('2', 'AR Rahman'), makeSong('3', 'Daft Punk')];
  const recent = [makeSong('4', 'Tame Impala'), makeSong('5', 'Fred again..')];
  const first = pickPersonalizationSeeds(liked, recent, [], { maxSeeds: 2, rng: makeRng(3) });
  assert.equal(first.length, 2);
  const second = pickPersonalizationSeeds(liked, recent, first.map(s => `songs similar to ${s}`), { maxSeeds: 2, rng: makeRng(4) });
  assert.equal(second.length, 2);
  for (const seed of second) {
    assert.ok(!first.includes(seed) || first.length + second.length > 4);
  }
});
