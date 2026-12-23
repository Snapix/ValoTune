import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DISCOVER_GENRES,
  addRecentSearchTerm,
  partitionAllResults,
  pickTrendingFromHomePayload,
  removeRecentSearchTerm,
} from './discoverHelpers';
import type { Artist, Song } from '../types';

function makeSong(id: string): Song {
  return { videoId: id, name: `Song ${id}`, artist: `Artist ${id}`, thumb: `https://img/${id}.jpg`, duration: 195 };
}

test('DISCOVER_GENRES provides 12 genre tiles with non-empty queries and cycling tones', () => {
  assert.equal(DISCOVER_GENRES.length, 12);
  for (const g of DISCOVER_GENRES) {
    assert.ok(g.label.length > 0 && g.query.length > 0);
    assert.ok(g.toneIndex >= 0 && g.toneIndex <= 5);
  }
});

test('addRecentSearchTerm deduplicates case-insensitively and caps to 8 items', () => {
  let list: string[] = [];
  for (let i = 1; i <= 10; i++) list = addRecentSearchTerm(list, `Query ${i}`, 8);
  assert.equal(list.length, 8);
  assert.equal(list[0], 'Query 10');

  list = addRecentSearchTerm(list, 'query 8', 8);
  assert.equal(list.length, 8);
  assert.equal(list[0], 'query 8');
  assert.equal(list.filter(x => x.toLowerCase() === 'query 8').length, 1);
});

test('removeRecentSearchTerm removes matching item cleanly', () => {
  const next = removeRecentSearchTerm(['Daft Punk', 'Lofi Beats', 'AR Rahman'], 'lofi beats');
  assert.deepEqual(next, ['Daft Punk', 'AR Rahman']);
});

test('pickTrendingFromHomePayload interleaves tracks across sections and skips missing artwork', () => {
  const noThumb: Song = { videoId: 'x0', name: 'No Art', artist: 'X', thumb: '', duration: 120 };
  const payload = {
    sections: [
      { title: 'A', songs: [noThumb, makeSong('a1'), makeSong('a2'), makeSong('a3')] },
      { title: 'B', songs: [makeSong('b1'), makeSong('a1'), makeSong('b2')] },
    ],
  };
  const picks = pickTrendingFromHomePayload(payload, 4);
  assert.deepEqual(picks.map(s => s.videoId), ['a1', 'b1', 'a2', 'b2']);
});

test('partitionAllResults splits topMatch, 4 paired topSongs, remaining moreSongs, and up to 6 topArtists', () => {
  const songs = Array.from({ length: 12 }, (_, i) => makeSong(`s${i}`));
  const artists: Artist[] = Array.from({ length: 8 }, (_, i) => ({ name: `Artist ${i}`, thumb: '' }));

  const parted = partitionAllResults(songs, artists);
  assert.equal(parted.topMatch?.videoId, 's0');
  assert.equal(parted.topSongs.length, 4);
  assert.deepEqual(parted.topSongs.map(s => s.videoId), ['s1', 's2', 's3', 's4']);
  assert.equal(parted.moreSongs.length, 7);
  assert.equal(parted.topArtists.length, 6);
});
