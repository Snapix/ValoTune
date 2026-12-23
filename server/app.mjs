import express from 'express';
import cors from 'cors';
import YTMusic from 'ytmusic-api';

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: true }));
app.use(express.json({ limit: '32kb' }));

const yt = new YTMusic();
let initPromise;
const ensureReady = () => {
  if (!initPromise) {
    initPromise = yt.initialize().catch(error => {
      initPromise = undefined;
      throw error;
    });
  }
  return initPromise;
};

const cache = new Map();
async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < ttl) return hit.value;
  const value = await fn();
  cache.set(key, { time: Date.now(), value });
  if (cache.size > 150) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].time - b[1].time).slice(0, 40);
    oldest.forEach(([oldKey]) => cache.delete(oldKey));
  }
  return value;
}

function normalizeSong(song) {
  const thumb = song?.thumbnails?.at?.(-1)?.url || song?.thumbnails?.[0]?.url || '';
  const artist = Array.isArray(song?.artists)
    ? song.artists.map(a => typeof a === 'string' ? a : a?.name).filter(Boolean).join(', ')
    : song?.artist?.name || (typeof song?.artist === 'string' ? song.artist : '');
  return {
    videoId: String(song?.videoId || ''),
    name: String(song?.name || song?.title || 'Untitled'),
    artist: artist || 'Unknown artist',
    thumb: String(thumb),
    duration: Number(song?.duration) || 0
  };
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'valotune-api' }));


let appleTokenCache = { token: '', expiresAt: 0 };
async function getAppleMusicToken() {
  if (appleTokenCache.token && appleTokenCache.expiresAt > Date.now()) return appleTokenCache.token;
  const page = await fetch('https://beta.music.apple.com', { headers: { 'User-Agent': 'Mozilla/5.0 ValoTune/2.1.0' }, signal: AbortSignal.timeout(15_000) });
  if (!page.ok) throw new Error('Apple Music token page unavailable');
  const html = await page.text();
  const scriptPath = html.match(/\/assets\/index~[^"' <]+\.js/)?.[0];
  if (!scriptPath) throw new Error('Apple Music token script not found');
  const script = await fetch('https://beta.music.apple.com' + scriptPath, { headers: { 'User-Agent': 'Mozilla/5.0 ValoTune/2.1.0' }, signal: AbortSignal.timeout(15_000) });
  if (!script.ok) throw new Error('Apple Music token script unavailable');
  const javascript = await script.text();
  const token = javascript.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)?.[0];
  if (!token) throw new Error('Apple Music bearer token not found');
  appleTokenCache = { token, expiresAt: Date.now() + 45 * 60_000 };
  return token;
}
const normalizeLyricsMatch = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
async function fetchZarzLyrics(title, artist, duration) {
  const query = `${title} ${artist}`.trim();
  if (!query) return null;
  let token = await getAppleMusicToken();
  const searchApple = async bearer => {
    const params = new URLSearchParams({ term: query, types: 'songs', limit: '25', l: 'en-US', platform: 'web' });
    return fetch('https://amp-api.music.apple.com/v1/catalog/us/search?' + params, {
      headers: {
        Authorization: 'Bearer ' + bearer,
        Origin: 'https://music.apple.com',
        Referer: 'https://music.apple.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:95.0) Gecko/20100101 Firefox/95.0',
        Accept: 'application/json',
        'Accept-Language': 'en-US,en;q=0.5',
        'x-apple-renewal': 'true'
      },
      signal: AbortSignal.timeout(20_000)
    });
  };
  let search = await searchApple(token);
  if (search.status === 401) {
    appleTokenCache = { token: '', expiresAt: 0 };
    token = await getAppleMusicToken();
    search = await searchApple(token);
  }
  if (!search.ok) throw new Error('Apple Music catalogue lookup failed: ' + search.status);
  const data = await search.json();
  const songs = Array.isArray(data?.results?.songs?.data) ? data.results.songs.data : [];
  const targetTitle = normalizeLyricsMatch(title), targetArtist = normalizeLyricsMatch(artist);
  let best = null, bestScore = -1;
  for (const item of songs) {
    const attr = item?.attributes || {};
    const foundTitle = normalizeLyricsMatch(attr.name);
    const foundArtist = normalizeLyricsMatch(attr.artistName);
    const foundDuration = Number(attr.durationInMillis || 0) / 1000;
    let score = 0;
    if (foundTitle === targetTitle) score += 5;
    else if (foundTitle && (foundTitle.includes(targetTitle) || targetTitle.includes(foundTitle))) score += 2;
    if (foundArtist === targetArtist) score += 4;
    else if (foundArtist && (foundArtist.includes(targetArtist) || targetArtist.includes(foundArtist))) score += 2;
    if (duration > 0 && foundDuration > 0) {
      const delta = Math.abs(duration - foundDuration);
      score += delta <= 2 ? 5 : delta <= 6 ? 2 : delta > 15 ? -5 : 0;
    }
    if (score > bestScore) { bestScore = score; best = item; }
  }
  if (!best?.id || bestScore < 5) return null;
  const params = new URLSearchParams({ id: String(best.id), v: '1' });
  const lyrics = await fetch('https://api.zarz.moe/apple-music/lyrics?' + params, { signal: AbortSignal.timeout(65_000) });
  if (lyrics.status === 404) return null;
  if (!lyrics.ok) throw new Error('Zarz-LRC returned HTTP ' + lyrics.status);
  return await lyrics.json();
}

app.get('/api/zarz-lyrics', async (req, res) => {
  const title = String(req.query.title || '').trim().slice(0, 160);
  const artist = String(req.query.artist || '').trim().slice(0, 160);
  const duration = Math.max(0, Math.min(3600, Number(req.query.duration) || 0));
  if (!title || !artist) return res.status(400).json({ error: 'A track title and artist are required.' });
  try {
    const key = 'zarz:' + normalizeLyricsMatch(title) + ':' + normalizeLyricsMatch(artist) + ':' + Math.round(duration);
    const data = await cached(key, 30 * 60_000, () => fetchZarzLyrics(title, artist, duration));
    if (!data) return res.status(404).json({ error: 'Zarz-LRC has no lyrics for this track.' });
    res.set('Cache-Control', 'public, max-age=600');
    return res.json(data);
  } catch (error) {
    console.error('Zarz-LRC lookup failed:', error?.message || error);
    return res.status(502).json({ error: 'Zarz-LRC is temporarily unavailable.' });
  }
});

app.get('/api/lyrics', async (req, res) => {
  const videoId = String(req.query.videoId || '').trim().slice(0, 32);
  if (!videoId) return res.status(400).json({ error: 'A YouTube video ID is required.' });
  try {
    const result = await cached('lyrics:' + videoId, 30 * 60_000, async () => {
      await ensureReady();
      if (typeof yt.getLyrics !== 'function') throw new Error('Lyrics are not supported by the installed YouTube Music client.');
      return await yt.getLyrics(videoId);
    });
    if (!result) return res.status(404).json({ error: 'No lyrics found for this track.' });
    const lyrics = Array.isArray(result) ? result.join('\n') : typeof result === 'string' ? result : (result?.lyrics ?? '');
    if (!String(lyrics).trim()) return res.status(404).json({ error: 'No lyrics found for this track.' });
    res.set('Cache-Control', 'public, max-age=600');
    return res.json({ lyrics, source: 'ytmusic' });
  } catch (error) {
    console.error('Lyrics lookup failed:', error?.message || error);
    return res.status(502).json({ error: 'YouTube Music lyrics are temporarily unavailable.' });
  }
});

app.get('/api/liriqo-lyrics', async (req, res) => {
  const videoId = String(req.query.videoId || '').trim().slice(0, 32);
  const clientId = String(req.get('X-Client-ID') || '').trim().slice(0, 128);
  if (!videoId) return res.status(400).json({ error: 'A YouTube video ID is required.' });
  if (!clientId || !/^[A-Za-z0-9._:-]{8,128}$/.test(clientId)) {
    return res.status(400).json({ error: 'A valid stable X-Client-ID is required.' });
  }
  const params = new URLSearchParams({ v: videoId });
  const title = String(req.query.title || '').trim().slice(0, 160);
  const artist = String(req.query.artist || '').trim().slice(0, 160);
  const duration = Number(req.query.duration);
  if (title) params.set('title', title);
  if (artist) params.set('artist', artist);
  if (Number.isFinite(duration) && duration > 0) params.set('duration', String(Math.round(duration)));
  try {
    const data = await cached('liriqo:' + videoId, 30 * 60_000, async () => {
      const upstream = await fetch('https://api.liriqo-alfarrizi.my.id/v1/lyrics?' + params, {
        headers: {
          'User-Agent': 'ValoTune/2.1.0 (LiriQo lyrics integration)',
          'X-Client-ID': clientId
        },
        signal: AbortSignal.timeout(25_000)
      });
      if (upstream.status === 404) return null;
      if (!upstream.ok) throw new Error('LiriQo returned HTTP ' + upstream.status);
      return await upstream.json();
    });
    if (!data) return res.status(404).json({ error: 'LiriQo has no lyrics for this track.' });
    res.set('Cache-Control', 'public, max-age=600');
    return res.json(data);
  } catch (error) {
    console.error('LiriQo lyrics lookup failed:', error?.message || error);
    return res.status(502).json({ error: 'LiriQo is temporarily unavailable.' });
  }
});

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 160);
  if (!q) return res.status(400).json({ error: 'Enter a song, artist, or mood to search.' });
  try {
    const data = await cached('search:' + q.toLowerCase(), 5 * 60_000, async () => {
      await ensureReady();
      const [songs, artists] = await Promise.all([
        yt.searchSongs(q),
        yt.searchArtists(q).catch(() => [])
      ]);
      return {
        songs: (Array.isArray(songs) ? songs : []).filter(s => s?.videoId).slice(0, 30).map(normalizeSong),
        artists: (Array.isArray(artists) ? artists : []).slice(0, 8).map(a => ({
          name: String(a?.name || 'Unknown artist'),
          thumb: String(a?.thumbnails?.at?.(-1)?.url || a?.thumbnails?.[0]?.url || '')
        }))
      };
    });
    res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    return res.json(data);
  } catch (error) {
    console.error('Search failed:', error?.message || error);
    return res.status(502).json({ error: 'Music search is temporarily unavailable. Please try again.' });
  }
});

app.get('/api/suggest', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (!q) return res.json([]);
  try {
    await ensureReady();
    const suggestions = await yt.getSearchSuggestions(q);
    return res.json(Array.isArray(suggestions) ? suggestions.slice(0, 8) : []);
  } catch {
    return res.json([]);
  }
});

const FALLBACK_HOME_POOL = [
  { title: 'Morning boost', query: 'upbeat morning acoustic indie songs' },
  { title: 'Coffee & calm', query: 'soft morning coffee jazz indie songs' },
  { title: 'Afternoon flow', query: 'chill instrumental focus beats study music' },
  { title: 'Daylight grooves', query: 'feel good pop funk grooves playlist' },
  { title: 'Golden hour', query: 'sunset chill indie dream pop songs' },
  { title: 'Evening R&B', query: 'smooth modern rnb soul evening tracks' },
  { title: 'Late night drive', query: 'late night drive synthwave chill songs' },
  { title: 'Midnight lofi', query: 'midnight lofi chillhop ambient beats' },
  { title: 'Indie discoveries', query: 'best new indie pop alternative songs' },
  { title: 'Hip hop pulse', query: 'trending hip hop rap tracks 2025 2026' },
  { title: 'Alt rock energy', query: 'modern alternative indie rock anthems' },
  { title: 'Electronic waves', query: 'melodic house electronic chill dance songs' },
  { title: 'Modern jazz', query: 'smooth modern jazz neo soul instrumentals' },
  { title: 'Stripped acoustic', query: 'acoustic singer songwriter ballad gems' },
  { title: 'Retro synth', query: 'retrowave synthpop 80s inspired modern songs' },
  { title: 'Afrobeats heat', query: 'popular afrobeats amapiano hits' },
  { title: 'Velvet soul', query: 'warm neo soul contemporary rnb hits' },
  { title: 'Neo classical', query: 'modern piano cinematic neoclassical music' },
  { title: 'Liquid rhythms', query: 'liquid drum and bass chill electronic' },
  { title: 'Funk & disco', query: 'nu disco modern funk groove songs' },
  { title: 'Bollywood fresh', query: 'latest hit Bollywood Hindi songs' },
  { title: 'Tamil hits', query: 'trending Tamil melody vibe songs' },
  { title: 'K-pop spotlight', query: 'popular K-pop new releases hits' },
  { title: 'Latin rhythm', query: 'trending Latin pop reggaeton songs' },
  { title: 'City pop & J-pop', query: 'japanese city pop chill jpop hits' },
  { title: 'Punjabi beats', query: 'popular Punjabi chill upbeat songs' },
  { title: 'High energy', query: 'high energy workout gym motivation songs' },
  { title: 'Rainy day', query: 'cozy rainy day mellow indie songs' }
];

function shuffleList(items) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function fetchCandidates(query, limit = 30) {
  const songs = await yt.searchSongs(query);
  return (Array.isArray(songs) ? songs : [])
    .filter(s => s?.videoId)
    .slice(0, limit)
    .map(normalizeSong);
}

app.get('/api/home', async (req, res) => {
  try {
    await ensureReady();
    const discoveryQueries = String(req.query.discovery || '')
      .split('|')
      .map(s => s.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 4);
    const discoveryTitles = String(req.query.discoveryTitles || '')
      .split('|')
      .map(s => s.trim().slice(0, 48));

    const seeds = String(req.query.seeds || '')
      .split('|')
      .map(s => s.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 3);

    const discoveryPlan = discoveryQueries.length
      ? discoveryQueries.map((query, idx) => ({
          title: discoveryTitles[idx] || query,
          query
        }))
      : shuffleList(FALLBACK_HOME_POOL).slice(0, 4);

    // Fetch 25-30 fresh candidates per discovery shelf AND for each personalized seed (no feed cache).
    const [discoverySections, seedBatches] = await Promise.all([
      Promise.all(
        discoveryPlan.map(async item => ({
          title: item.title,
          songs: await fetchCandidates(item.query, 30)
        }))
      ),
      seeds.length
        ? Promise.all(
            seeds.map(seed =>
              fetchCandidates('songs similar to ' + seed, 30).catch(() => [])
            )
          )
        : Promise.resolve([])
    ]);

    const seenPersonal = new Set();
    const personalizedPool = [];
    for (const batch of seedBatches) {
      for (const song of batch) {
        if (!song?.videoId || seenPersonal.has(song.videoId)) continue;
        seenPersonal.add(song.videoId);
        personalizedPool.push(song);
      }
    }

    res.set('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0');
    res.set('Pragma', 'no-cache');

    if (req.query.format === 'pool') {
      return res.json({ sections: discoverySections, personalizedPool });
    }
    return res.json(discoverySections);
  } catch (error) {
    console.error('Home collections failed:', error?.message || error);
    return res.status(502).json({ error: 'Music collections are temporarily unavailable.' });
  }
});


export default app;
