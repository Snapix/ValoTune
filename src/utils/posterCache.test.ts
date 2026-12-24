import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hiRes, ytPosterFallback } from '../shared';
import {
  _resetPosterCacheForTests,
  albumPosterKey,
  artistPosterKey,
  buildPosterCandidates,
  getCachedPosterUrl,
  getPosterCacheStats,
  isPosterLoaded,
  markPosterFailed,
  markPosterLoaded,
  setCachedPosterUrl,
  songPosterKey,
} from './posterCache';

describe('posterCache & hiRes', () => {
  beforeEach(() => {
    _resetPosterCacheForTests();
  });

  it('upgrades googleusercontent, mzstatic, and http artwork URLs safely', () => {
    assert.equal(
      hiRes('http://lh3.googleusercontent.com/abc=w120-h120-l90-rj', 600),
      'https://lh3.googleusercontent.com/abc=w600-h600-l90-rj'
    );
    assert.equal(
      hiRes('https://lh3.googleusercontent.com/abc=s120-c-k-no?authuser=0', 480),
      'https://lh3.googleusercontent.com/abc=s480-l90-rj?authuser=0'
    );
    assert.equal(
      hiRes('https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg', 600),
      'https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg'
    );
    assert.equal(ytPosterFallback('dQw4w9WgXcQ', 'hqdefault'), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  });

  it('stores and retrieves cached poster URLs and evicts oldest past cap', () => {
    const k = songPosterKey('abc123');
    setCachedPosterUrl(k, 'https://lh3.googleusercontent.com/poster=w240-h240-l90-rj');
    assert.equal(getCachedPosterUrl(k), 'https://lh3.googleusercontent.com/poster=w240-h240-l90-rj');

    for (let i = 0; i < 190; i += 1) {
      setCachedPosterUrl(artistPosterKey(`Artist ${i}`), `https://cdn.example.com/${i}.jpg`);
    }
    const stats = getPosterCacheStats();
    assert.ok(stats.count <= stats.max);
    assert.equal(getCachedPosterUrl(artistPosterKey('Artist 0')), null);
    assert.ok(getCachedPosterUrl(artistPosterKey('Artist 189')));
  });

  it('builds deduplicated fallback chain preferring explicit src, isolating album vs artist cache, and skipping failed URLs', () => {
    const vid = 'vidXYZ123';
    setCachedPosterUrl(songPosterKey(vid), 'https://lh3.googleusercontent.com/cached=w120-h120-l90-rj');
    const firstPass = buildPosterCandidates({
      videoId: vid,
      src: 'https://lh3.googleusercontent.com/fresh=w60-h60-l90-rj',
      size: 400,
    });
    assert.equal(firstPass[0], 'https://lh3.googleusercontent.com/fresh=w400-h400-l90-rj');
    assert.ok(firstPass.includes('https://lh3.googleusercontent.com/cached=w400-h400-l90-rj'));
    assert.ok(firstPass.includes('https://i.ytimg.com/vi/vidXYZ123/sddefault.jpg'));
    assert.ok(firstPass.includes('https://i.ytimg.com/vi/vidXYZ123/hqdefault.jpg'));

    // Album posters must never pull cached artist portraits ahead of album artwork
    setCachedPosterUrl(artistPosterKey('Ed Sheeran'), 'https://lh3.googleusercontent.com/artist-portrait=w600-h600-l90-rj');
    setCachedPosterUrl(albumPosterKey('MPRE1', 'Play', 'Ed Sheeran'), 'https://lh3.googleusercontent.com/album-cached=w600-h600-l90-rj');
    const albumPass = buildPosterCandidates({
      albumId: 'MPRE1',
      posterKind: 'album',
      titleText: 'Play',
      artistName: 'Ed Sheeran',
      size: 400,
    });
    assert.equal(albumPass[0], 'https://lh3.googleusercontent.com/album-cached=w400-h400-l90-rj');
    assert.ok(!albumPass.some((u) => u.includes('artist-portrait')));

    markPosterFailed(firstPass[0]);
    const secondPass = buildPosterCandidates({ videoId: vid, src: 'https://lh3.googleusercontent.com/fresh=w60-h60-l90-rj', size: 400 });
    assert.ok(!secondPass.includes(firstPass[0]));

    markPosterLoaded('https://i.ytimg.com/vi/vidXYZ123/hqdefault.jpg');
    assert.equal(isPosterLoaded('https://i.ytimg.com/vi/vidXYZ123/hqdefault.jpg'), true);
  });
});
