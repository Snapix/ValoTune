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

const BASE_HOME = [
  { title: 'Chill vibes', query: 'chill lofi songs' },
  { title: 'Bollywood favourites', query: 'popular Bollywood songs' },
  { title: 'Tamil hits', query: 'popular Tamil songs' },
  { title: 'Late night drive', query: 'late night drive songs' }
];

app.get('/api/home', async (req, res) => {
  try {
    const headerCity = decodeURIComponent(String(req.headers['x-vercel-ip-city'] || '')).replace(/[,+]/g, ' ').trim();
    const headerCountry = String(req.headers['x-vercel-ip-country'] || '').trim().toUpperCase();
    const regionParam = String(req.query.region || '').trim().slice(0, 60);
    const region = headerCity || (headerCountry ? new Intl.DisplayNames(['en'], { type: 'region' }).of(headerCountry) : '') || regionParam || 'Global';
    const seeds = String(req.query.seeds || '').split('|').map(s => s.trim().slice(0, 60)).filter(Boolean).slice(0, 3);
    const seedQuery = seeds.length ? 'songs similar to ' + seeds.join(' ') : '';
    const popularQuery = region === 'Global' ? 'popular songs worldwide 2026' : 'popular trending songs in ' + region + ' 2026';
    const homeKey = 'home-v3:' + region.toLowerCase() + ':' + seeds.join(',').toLowerCase();
    const sections = await cached(homeKey, 5 * 60_000, async () => {
      await ensureReady();
      const dynamic = [
        { title: 'Popular near you', query: popularQuery },
        ...(seedQuery ? [{ title: 'Picked from your listening', query: seedQuery }] : [{ title: 'Popular worldwide', query: 'most popular songs worldwide 2026' }])
      ];
      const all = [...dynamic, ...BASE_HOME];
      return Promise.all(all.map(async section => {
        const songs = await yt.searchSongs(section.query);
        return { title: section.title, songs: (Array.isArray(songs) ? songs : []).filter(s => s?.videoId).slice(0, 12).map(normalizeSong) };
      }));
    });
    res.set('Cache-Control', 'private, no-store, max-age=0');
    return res.json(sections);
  } catch (error) {
    console.error('Home collections failed:', error?.message || error);
    return res.status(502).json({ error: 'Music collections are temporarily unavailable.' });
  }
});


export default app;


// The stream resolver is kept separate from search metadata. Search results are
// not playable until a current provider URL has been resolved for the device.
let innerTubePromise;
async function getInnerTubeClient() {
  if (!innerTubePromise) {
    innerTubePromise = (async () => {
      const { Innertube, Platform, UniversalCache } = await import('youtubei.js');

      // YouTube.js requires a JS interpreter to decipher signed stream formats.
      // This is the interpreter hook documented by the YouTube.js project.
      Platform.shim.eval = async (script) => new Function(script.output)();

      const client = await Innertube.create({
        lang: 'en',
        location: 'IN',
        cache: new UniversalCache(false)
      });
      return client;
    })().catch((error) => {
      innerTubePromise = undefined;
      throw error;
    });
  }
  return innerTubePromise;
}

app.get('/api/stream', async (req, res) => {
  const videoId = String(req.query.videoId || '').trim();
  const quality = String(req.query.quality || 'best').toLowerCase();
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return res.status(400).json({ error: 'A valid YouTube video ID is required.' });
  }

  try {
    const result = await cached('stream:' + videoId + ':' + quality, 45_000, async () => {
      const youtube = await getInnerTubeClient();
      let info;
      let lastError;
      for (const client of ['YTMUSIC_ANDROID', 'WEB']) {
        try {
          info = await youtube.getBasicInfo(videoId, client);
          if (info) break;
        } catch (error) {
          lastError = error;
        }
      }
      if (!info) throw lastError || new Error('The provider returned no track information.');

      const format = info.chooseFormat({
        type: 'audio',
        quality: quality === 'data' ? 'worst' : 'best'
      });
      if (!format || typeof format.decipher !== 'function') {
        throw new Error('No supported audio-only format was returned for this track.');
      }

      const streamUrl = format.decipher(youtube.session.player);
      if (typeof streamUrl !== 'string' || !streamUrl.startsWith('https://')) {
        throw new Error('The provider did not return a valid audio stream URL.');
      }
      const parsedUrl = new URL(streamUrl);
      if (!parsedUrl.hostname.endsWith('googlevideo.com')) {
        throw new Error('The provider returned an unexpected stream host.');
      }

      return {
        videoId,
        url: streamUrl,
        mimeType: format.mime_type || format.mimeType || 'audio/mp4',
        bitrate: Number(format.bitrate || 0),
        expiresAt: Number(parsedUrl.searchParams.get('expire') || 0) * 1000 || null
      };
    });

    res.set('Cache-Control', 'private, no-store, max-age=0');
    return res.json(result);
  } catch (error) {
    console.error('Audio stream resolution failed:', videoId, error?.message || error);
    return res.status(502).json({
      error: 'This track could not be streamed right now. Try another result or play a local audio file.'
    });
  }
});
