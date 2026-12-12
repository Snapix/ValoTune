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
