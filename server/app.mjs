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

function upgradeThumbUrl(url, size = 600) {
  const clean = String(url || '').trim().replace(/^http:\/\//i, 'https://');
  if (!clean) return '';
  if (!/(googleusercontent\.com|ggpht\.com)/i.test(clean)) return clean;
  return clean
    .replace(/=w\d+-h\d+[^/?#]*(?=$|[?#])/i, `=w${size}-h${size}-l90-rj`)
    .replace(/=s\d+[^/?#]*(?=$|[?#])/i, `=s${size}-l90-rj`);
}

function cleanArtistLabel(name) {
  return String(name || '').replace(/\s*-\s*Topic\s*$/i, '').trim();
}

function normalizeSong(song) {
  const rawThumb = song?.thumbnails?.at?.(-1)?.url || song?.thumbnails?.[0]?.url || '';
  const videoId = String(song?.videoId || '');
  const thumb = upgradeThumbUrl(rawThumb, 600) || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '');
  const artist = Array.isArray(song?.artists)
    ? song.artists.map(a => cleanArtistLabel(typeof a === 'string' ? a : a?.name)).filter(Boolean).join(', ')
    : cleanArtistLabel(song?.artist?.name || (typeof song?.artist === 'string' ? song.artist : ''));
  const artistId = String(
    song?.artist?.artistId ||
    (Array.isArray(song?.artists) ? song.artists.find(a => a?.artistId)?.artistId : '') ||
    ''
  );
  return {
    videoId,
    name: String(song?.name || song?.title || 'Untitled'),
    artist: artist || 'Unknown artist',
    ...(artistId ? { artistId } : {}),
    thumb: String(thumb),
    duration: Number(song?.duration) || 0
  };
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'valotune-api' }));


let appleTokenCache = { token: '', expiresAt: 0 };
async function getAppleMusicToken(parentSignal) {
  if (appleTokenCache.token && appleTokenCache.expiresAt > Date.now()) return appleTokenCache.token;
  const page = await fetch('https://beta.music.apple.com', { headers: { 'User-Agent': 'Mozilla/5.0 ValoTune/2.1.0' }, signal: withTimeout(parentSignal, 6_000) });
  if (!page.ok) throw new Error('Apple Music token page unavailable');
  const html = await page.text();
  const scriptPath = html.match(/\/assets\/index~[^"' <]+\.js/)?.[0];
  if (!scriptPath) throw new Error('Apple Music token script not found');
  const script = await fetch('https://beta.music.apple.com' + scriptPath, { headers: { 'User-Agent': 'Mozilla/5.0 ValoTune/2.1.0' }, signal: withTimeout(parentSignal, 6_000) });
  if (!script.ok) throw new Error('Apple Music token script unavailable');
  const javascript = await script.text();
  const token = javascript.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)?.[0];
  if (!token) throw new Error('Apple Music bearer token not found');
  appleTokenCache = { token, expiresAt: Date.now() + 45 * 60_000 };
  return token;
}
function withTimeout(parentSignal, ms) {
  const timeout = AbortSignal.timeout(ms);
  return parentSignal && typeof AbortSignal.any === 'function'
    ? AbortSignal.any([parentSignal, timeout])
    : timeout;
}
const normalizeLyricsMatch = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
async function fetchZarzLyrics(title, artist, duration, parentSignal) {
  const query = `${title} ${artist}`.trim();
  if (!query) return null;
  let token = await getAppleMusicToken(parentSignal);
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
      signal: withTimeout(parentSignal, 6_000)
    });
  };
  let search = await searchApple(token);
  if (search.status === 401) {
    appleTokenCache = { token: '', expiresAt: 0 };
    token = await getAppleMusicToken(parentSignal);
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
  const lyrics = await fetch('https://api.zarz.moe/apple-music/lyrics?' + params, { signal: withTimeout(parentSignal, 7_500) });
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

// ---------- Fast Multi-Provider Lyrics Engine (ArchiveTune + Free Public Sources) ----------
const VALOTUNE_UA = 'ValoTune/2.0.0 (+https://valotune.vercel.app)';
const ALLOWED_LYRICS_PROVIDERS = new Set([
  'auto', 'lrcmux', 'lrcred', 'binimum', 'betterlyrics', 'unison',
  'simpmusic', 'kugou', 'lyricsdb', 'zarz', 'liriqo', 'lrclib', 'ytmusic',
]);

const hasTtmlWords = xml => (String(xml || '').match(/<(?:tt:)?span\b[^>]*\bbegin\s*=/gi) || []).length >= 2;
const hasTtmlSynced = xml => /<(?:tt:)?p\b[^>]*\bbegin\s*=/i.test(String(xml || '')) || hasTtmlWords(xml);
const hasLrcWords = lrc => /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/.test(String(lrc || ''));
const hasLrcSynced = lrc => /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(String(lrc || ''));
const hasLyricsfileWords = yaml => typeof yaml === 'string' && yaml.includes('words:') && yaml.includes('start_ms:');
const cleanServerTitle = t =>
  String(t || '')
    .replace(/[([][^)\]]*(official|video|audio|lyric|remaster|visuali[sz]er|hd|4k|uhd|feat|ft\.?|prod\.?|from\s+"?|original\s+motion\s+picture)[^)\]]*[)\]]/gi, '')
    .replace(/\s+(?:-|\|)\s+(official|lyric|audio|video|remaster|music\s+video|visuali[sz]er).*$/i, '')
    .replace(/\s+-\s+(single|ep)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim() || String(t || '').trim();
const cleanServerArtist = a =>
  String(a || '')
    .replace(/\s*-\s*Topic\s*$/i, '')
    .split(/\s*(?:,|&|\/|•|;|\bx\b|\bfeat\.?\b|\bft\.?\b|\bwith\b)\s*/i)[0]
    .replace(/\s*-\s*Topic\s*$/i, '')
    .trim();

function wrapLyricsCandidate(format, source, data, opts = {}) {
  if (data == null) return null;
  if (typeof data === 'string' && !data.trim()) return null;
  let hasWords = Boolean(opts.hasWords);
  let synced = Boolean(opts.synced);
  if (format === 'ttml') {
    const xml = String(data);
    if (!/<(?:tt:)?p\b/i.test(xml)) return null;
    hasWords = hasTtmlWords(xml);
    synced = hasTtmlSynced(xml);
  } else if (format === 'lrc') {
    const lrc = String(data);
    hasWords = hasLrcWords(lrc);
    synced = hasLrcSynced(lrc);
  }
  const score = hasWords && synced ? 3 : synced ? 2 : 1;
  return {
    format,
    source,
    ...(opts.sourceUrl ? { sourceUrl: opts.sourceUrl } : {}),
    hasWords,
    synced,
    score,
    data,
  };
}

function classifyGenericLyricsJson(json, source, sourceUrl) {
  if (!json) return null;
  // LyricsDB word-tuple array: [[[voice, startMs, durationMs, "word "], ...], ...]
  if (Array.isArray(json) && json.length > 0 && Array.isArray(json[0]) && Array.isArray(json[0][0])) {
    return wrapLyricsCandidate('lyricsdb', source, json, { sourceUrl, hasWords: true, synced: true });
  }
  if (typeof json !== 'object') return null;

  // KPOE / LyricsPlus v2 format (LrcMux)
  if (Array.isArray(json.lyrics) && json.lyrics.length > 0 && typeof json.lyrics[0] === 'object') {
    const isPlain = String(json.type || '').toLowerCase() === 'plain';
    const hasWords = !isPlain && json.lyrics.some(l => Array.isArray(l?.syllabus) && l.syllabus.length > 0);
    const synced = !isPlain && (hasWords || json.lyrics.some(l => Number.isFinite(l?.time)));
    return wrapLyricsCandidate('kpoe', source, json, { sourceUrl, hasWords, synced });
  }
  if (typeof json.ttml === 'string' && /<(?:tt:)?p\b/i.test(json.ttml)) {
    return wrapLyricsCandidate('ttml', source, json.ttml, { sourceUrl });
  }
  if (typeof json.lyrics === 'string') {
    const text = json.lyrics.trim();
    if (!text) return null;
    if (text.includes('<tt') || (/<(?:tt:)?p\b/i.test(text) && text.includes('begin='))) {
      return wrapLyricsCandidate('ttml', source, text, { sourceUrl });
    }
    if (hasLrcSynced(text)) return wrapLyricsCandidate('lrc', source, text, { sourceUrl });
    return wrapLyricsCandidate('plain', source, text, { sourceUrl });
  }
  if (typeof json.lyricsfile === 'string' && hasLyricsfileWords(json.lyricsfile)) {
    return wrapLyricsCandidate('lrclib', source, json, { sourceUrl, hasWords: true, synced: true });
  }
  if (typeof json.syncedLyrics === 'string' && json.syncedLyrics.trim()) {
    return wrapLyricsCandidate('lrc', source, json.syncedLyrics, { sourceUrl });
  }
  if (Array.isArray(json.lines) && json.lines.length > 0) {
    const hasWords = json.lines.some(l => Array.isArray(l?.words) && l.words.length > 0);
    const synced = hasWords || json.lines.some(l => l?.startTime != null || l?.start != null || l?.time != null);
    return wrapLyricsCandidate('lrclib', source, json, { sourceUrl, hasWords, synced });
  }
  if (typeof json.plainLyrics === 'string' && json.plainLyrics.trim()) {
    return wrapLyricsCandidate('plain', source, json.plainLyrics, { sourceUrl });
  }
  if (Array.isArray(json.content) && json.content.length > 0) {
    const hasWords = json.content.some(l => Array.isArray(l?.text) && l.text.length > 0);
    return wrapLyricsCandidate('zarz', source, json, { sourceUrl, hasWords, synced: String(json.type || '').toLowerCase() !== 'unsynced' });
  }
  if (json.primary || Array.isArray(json.tracks)) {
    const track = json.primary || json.tracks?.[0];
    const timed = Array.isArray(track?.timed) ? track.timed : [];
    const hasWords = timed.some(l => Array.isArray(l?.words) && l.words.length > 0) || Boolean(track?.words && Object.keys(track.words).length);
    const synced = track?.syncLevel !== 'plain' && timed.some(l => Number.isFinite(l?.start));
    if (timed.length || track?.plain) return wrapLyricsCandidate('liriqo', source, json, { sourceUrl, hasWords, synced });
  }
  return null;
}

async function fetchLrcMux({ title, artist, duration }, signal) {
  const shortTitle = title.replace(/\s*[([].*?[)\]]\s*/g, ' ').trim();
  const titles = shortTitle && shortTitle !== title ? [title, shortTitle] : [title];
  for (const t of titles) {
    try {
      const kpoeParams = new URLSearchParams({ title: t, artist });
      if (duration > 0) kpoeParams.set('duration', String(Math.round(duration)));
      const res = await fetch(`https://api.lrcmux.dev/compat/kpoe/v2/lyrics/get?${kpoeParams}`, {
        headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
        signal: withTimeout(signal, 5_500),
      });
      if (res.ok) {
        const cand = classifyGenericLyricsJson(await res.json(), 'LrcMux');
        if (cand) return cand;
      }
    } catch { /* try next title variant */ }
  }
  const lrclibParams = new URLSearchParams({ track_name: title, artist_name: artist });
  if (duration > 0) lrclibParams.set('duration', String(Math.round(duration)));
  const fallback = await fetch(`https://api.lrcmux.dev/compat/lrclib/api/get?${lrclibParams}`, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
    signal: withTimeout(signal, 4_500),
  });
  if (!fallback.ok) return null;
  return classifyGenericLyricsJson(await fallback.json(), 'LrcMux');
}

async function fetchLrcRed({ title, artist, duration }, signal) {
  const queries = [`${title} ${artist}`.trim()];
  if (artist && title) queries.push(title);

  const targetTitle = normalizeLyricsMatch(title);
  const targetArtist = normalizeLyricsMatch(artist);
  let best = null, bestScore = -1;

  for (const qText of queries) {
    if (!qText) continue;
    const q = new URLSearchParams({ q: qText });
    const searchRes = await fetch(`https://lrc.red/search.json?${q}`, {
      headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
      signal: withTimeout(signal, 5_000),
    });
    if (!searchRes.ok) continue;
    const searchData = await searchRes.json();
    const list = Array.isArray(searchData?.hits)
      ? searchData.hits
      : Array.isArray(searchData) ? searchData : (Array.isArray(searchData?.results) ? searchData.results : []);
    if (!list.length) continue;

    for (const item of list) {
      const isrc = String(item?.isrc || item?.id || '').trim();
      if (!isrc || !/^[A-Za-z0-9_-]{6,32}$/.test(isrc)) continue;
      const t = normalizeLyricsMatch(item?.title || item?.trackName || item?.name || '');
      const a = normalizeLyricsMatch(item?.artist || item?.artistName || (Array.isArray(item?.artists) ? item.artists.join(' ') : ''));
      const rawDur = Number(item?.duration || item?.durationSec || (item?.durationMs ? item.durationMs / 1000 : 0));
      const itemDur = rawDur > 6000 ? rawDur / 1000 : rawDur;
      let score = 0;
      if (t === targetTitle) score += 6;
      else if (t && targetTitle && (t.includes(targetTitle) || targetTitle.includes(t))) score += 3;
      else continue;
      if (a && targetArtist && (a === targetArtist || a.includes(targetArtist) || targetArtist.includes(a))) score += 4;
      else if (targetArtist && a) continue;
      if (duration > 0 && itemDur > 0) {
        const diff = Math.abs(duration - itemDur);
        if (diff <= 3) score += 6;
        else if (diff <= 8) score += 2;
        else if (diff <= 12) score += 0;
        else continue;
      }
      if (score > bestScore) { bestScore = score; best = { isrc }; }
    }
    if (best) break;
  }
  if (!best) return null;

  const ttmlRes = await fetch(`https://lrc.red/s/${encodeURIComponent(best.isrc)}.ttml`, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/ttml+xml, application/xml, text/plain' },
    signal: withTimeout(signal, 5_000),
  });
  if (!ttmlRes.ok) return null;
  const xml = await ttmlRes.text();
  return wrapLyricsCandidate('ttml', 'lrc.red', xml, { sourceUrl: 'https://lrc.red' });
}

async function fetchBinimum({ title, artist, duration }, signal) {
  const qs = new URLSearchParams({ track: title, artist });
  if (duration > 0) qs.set('duration', String(Math.round(duration)));
  const res = await fetch(`https://lyrics-api.binimum.org/?${qs}`, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
    signal: withTimeout(signal, 5_500),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const list = Array.isArray(json?.results) ? json.results : [];
  if (!list.length) return classifyGenericLyricsJson(json, 'Binimum');

  const targetTitle = normalizeLyricsMatch(title);
  const targetArtist = normalizeLyricsMatch(artist);
  let best = null, bestScore = -1;
  for (const item of list) {
    const lyricsUrl = String(item?.lyricsUrl || '').trim();
    if (!lyricsUrl || !lyricsUrl.startsWith('https://')) continue;
    const t = normalizeLyricsMatch(item?.track_name || item?.title || '');
    const a = normalizeLyricsMatch(item?.artist_name || item?.artist || '');
    const itemDur = Number(item?.duration || 0);
    let score = 0;
    if (t === targetTitle) score += 5;
    else if (t && targetTitle && (t.includes(targetTitle) || targetTitle.includes(t))) score += 2;
    else continue;
    if (a && targetArtist && (a === targetArtist || a.includes(targetArtist) || targetArtist.includes(a))) score += 4;
    if (duration > 0 && itemDur > 0) {
      const diff = Math.abs(duration - itemDur);
      if (diff <= 3) score += 5;
      else if (diff <= 8) score += 2;
      else if (diff > 15) continue;
    }
    if (String(item?.timing_type || '').toLowerCase() === 'word') score += 6;
    if (score > bestScore) { bestScore = score; best = { lyricsUrl }; }
  }
  if (!best) return null;

  const ttmlRes = await fetch(best.lyricsUrl, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/ttml+xml, application/xml, text/plain' },
    signal: withTimeout(signal, 5_000),
  });
  if (!ttmlRes.ok) return null;
  const xml = await ttmlRes.text();
  const isLrcRed = /^https:\/\/lrc\.red\//i.test(best.lyricsUrl);
  return wrapLyricsCandidate('ttml', isLrcRed ? 'lrc.red' : 'Binimum', xml, isLrcRed ? { sourceUrl: 'https://lrc.red' } : {});
}

async function fetchBetterLyrics({ title, artist, duration }, signal) {
  const shortTitle = title.replace(/\s*[([].*?[)\]]\s*/g, ' ').trim();
  const titleVariants = shortTitle && shortTitle !== title ? [title, shortTitle] : [title];
  for (const t of titleVariants) {
    const qs = new URLSearchParams({ s: t, a: artist });
    if (duration > 0) qs.set('d', String(Math.round(duration)));
    const endpoints = [
      `https://api.betterlyrics.org/getLyrics?${qs}`,
      `https://lyrics-api.boidu.dev/getLyrics?${qs}`,
    ];
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json, application/xml, text/plain' },
          signal: withTimeout(signal, 5_500),
        });
        if (!res.ok) continue;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('json')) {
          const cand = classifyGenericLyricsJson(await res.json(), 'BetterLyrics');
          if (cand) return cand;
        } else {
          const text = await res.text();
          if (/<(?:tt:)?p\b/i.test(text)) {
            const cand = wrapLyricsCandidate('ttml', 'BetterLyrics', text);
            if (cand) return cand;
          }
        }
      } catch { /* fallback to next endpoint */ }
    }
  }
  return null;
}

async function fetchUnison({ videoId, title, artist, duration }, signal) {
  const urls = [];
  if (videoId) urls.push(`https://unison.betterlyrics.org/lyrics?v=${encodeURIComponent(videoId)}`);
  const meta = new URLSearchParams({ song: title, artist });
  if (duration > 0) meta.set('duration', String(Math.round(duration)));
  urls.push(`https://unison.betterlyrics.org/lyrics?${meta}`);
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json, application/xml, text/plain' },
        signal: withTimeout(signal, 5_000),
      });
      if (!res.ok) continue;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('json')) {
        const json = await res.json();
        const inner = json?.data || json;
        const cand = classifyGenericLyricsJson(inner, 'Unison');
        if (cand) return cand;
      } else {
        const text = await res.text();
        if (/<(?:tt:)?p\b/i.test(text)) return wrapLyricsCandidate('ttml', 'Unison', text);
        if (hasLrcSynced(text)) return wrapLyricsCandidate('lrc', 'Unison', text);
      }
    } catch { /* try metadata fallback */ }
  }
  return null;
}

async function fetchSimpMusic({ videoId }, signal) {
  if (!videoId) return null;
  const res = await fetch(`https://api-lyrics.simpmusic.org/v1/${encodeURIComponent(videoId)}`, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
    signal: withTimeout(signal, 4_000),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const payload = Array.isArray(json?.data) ? json.data[0] : (json?.data || json);
  if (!payload) return null;
  if (typeof payload.richSyncLyrics === 'string' && payload.richSyncLyrics.trim()) {
    return wrapLyricsCandidate('lrc', 'SimpMusic', payload.richSyncLyrics);
  }
  if (typeof payload.syncedLyrics === 'string' && payload.syncedLyrics.trim()) {
    return wrapLyricsCandidate('lrc', 'SimpMusic', payload.syncedLyrics);
  }
  if (typeof payload.plainLyrics === 'string' && payload.plainLyrics.trim()) {
    return wrapLyricsCandidate('plain', 'SimpMusic', payload.plainLyrics);
  }
  return classifyGenericLyricsJson(payload, 'SimpMusic');
}

async function fetchKuGou({ title, artist, duration }, signal) {
  const keyword = `${title} ${artist}`.trim();
  if (!keyword) return null;
  const searchParams = new URLSearchParams({ ver: '1', man: 'yes', client: 'mobi', keyword });
  if (duration > 0) searchParams.set('duration', String(Math.round(duration * 1000)));
  const searchRes = await fetch(`https://mobileservice.kugou.com/api/v3/search/song?${searchParams}`, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
    signal: withTimeout(signal, 5_000),
  });
  if (!searchRes.ok) return null;
  const searchJson = await searchRes.json();
  const info = Array.isArray(searchJson?.data?.info) ? searchJson.data.info : [];
  if (!info.length) return null;

  const targetTitle = normalizeLyricsMatch(title);
  const targetArtist = normalizeLyricsMatch(artist);
  let bestHash = '';
  let bestScore = -1;
  for (const item of info.slice(0, 8)) {
    const hash = String(item?.hash || '').trim();
    if (!hash) continue;
    const itemDur = Number(item?.duration || 0);
    const t = normalizeLyricsMatch(item?.songname || item?.filename || '');
    const a = normalizeLyricsMatch(item?.singername || item?.filename || '');
    let score = 0;
    if (t && targetTitle && (t === targetTitle || t.includes(targetTitle) || targetTitle.includes(t))) score += 4;
    else continue;
    if (a && targetArtist && (a.includes(targetArtist) || targetArtist.includes(a))) score += 3;
    if (duration > 0 && itemDur > 0) {
      const diff = Math.abs(duration - itemDur);
      if (diff <= 5) score += 4;
      else if (diff > 12) continue;
    }
    if (score > bestScore) { bestScore = score; bestHash = hash; }
  }
  if (!bestHash || bestScore < 4) return null;

  const lrcSearchParams = new URLSearchParams({ ver: '1', man: 'yes', client: 'pc', keyword, hash: bestHash });
  if (duration > 0) lrcSearchParams.set('duration', String(Math.round(duration * 1000)));
  const lrcSearchRes = await fetch(`https://krcs.kugou.com/search?${lrcSearchParams}`, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
    signal: withTimeout(signal, 4_500),
  });
  if (!lrcSearchRes.ok) return null;
  const lrcSearchJson = await lrcSearchRes.json();
  const cand = Array.isArray(lrcSearchJson?.candidates) ? lrcSearchJson.candidates[0] : null;
  if (!cand?.id || !cand?.accesskey) return null;

  const dlParams = new URLSearchParams({
    ver: '1', client: 'pc', id: String(cand.id), accesskey: String(cand.accesskey), fmt: 'lrc', charset: 'utf8',
  });
  const dlRes = await fetch(`https://krcs.kugou.com/download?${dlParams}`, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
    signal: withTimeout(signal, 4_500),
  });
  if (!dlRes.ok) return null;
  const dlJson = await dlRes.json();
  if (!dlJson?.content) return null;
  const decoded = Buffer.from(String(dlJson.content), 'base64').toString('utf8');
  return wrapLyricsCandidate(hasLrcSynced(decoded) ? 'lrc' : 'plain', 'KuGou', decoded);
}

async function fetchLyricsDb({ videoId }, signal) {
  if (!videoId) return null;
  const urlParam = `https://music.youtube.com/watch?v=${videoId}`;
  const res = await fetch(`https://lyricsdb.kollod.dev/api/lyrics?url=${encodeURIComponent(urlParam)}`, {
    headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json, text/plain' },
    signal: withTimeout(signal, 5_500),
  });
  if (!res.ok) return null;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('json')) {
    return classifyGenericLyricsJson(await res.json(), 'LyricsDB');
  }
  const text = await res.text();
  if (/<(?:tt:)?p\b/i.test(text)) return wrapLyricsCandidate('ttml', 'LyricsDB', text);
  return wrapLyricsCandidate(hasLrcSynced(text) ? 'lrc' : 'plain', 'LyricsDB', text);
}

async function fetchLrclibServer({ title, artist, duration }, signal) {
  const targetTitle = normalizeLyricsMatch(title);
  const targetArtist = normalizeLyricsMatch(artist);

  if (title && artist) {
    try {
      const getQs = new URLSearchParams({ track_name: title, artist_name: artist });
      if (duration > 0) getQs.set('duration', String(Math.round(duration)));
      const getRes = await fetch(`https://lrclib.net/api/get?${getQs}`, {
        headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
        signal: withTimeout(signal, 4_500),
      });
      if (getRes.ok) {
        const exact = await getRes.json();
        const hasWords =
          hasLyricsfileWords(exact?.lyricsfile)
          || hasLrcWords(exact?.syncedLyrics || '')
          || (Array.isArray(exact?.lines) && exact.lines.some(l => Array.isArray(l?.words) && l.words.length));
        if (hasWords) {
          return wrapLyricsCandidate('lrclib', 'LRCLIB', exact, { hasWords: true, synced: true });
        }
      }
    } catch { /* continue to search */ }
  }

  const queries = [
    new URLSearchParams({ track_name: title, artist_name: artist }),
    new URLSearchParams({ q: `${title} ${artist}`.trim() }),
  ];
  for (const q of queries) {
    try {
      const res = await fetch(`https://lrclib.net/api/search?${q}`, {
        headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
        signal: withTimeout(signal, 5_000),
      });
      if (!res.ok) continue;
      const list = await res.json();
      if (!Array.isArray(list) || !list.length) continue;
      let best = null, top = 1;
      for (const item of list) {
        const t = normalizeLyricsMatch(item?.trackName || item?.name || '');
        const a = normalizeLyricsMatch(item?.artistName || '');
        let score = 0;
        if (t === targetTitle) score += 4;
        else if (t && targetTitle && (t.includes(targetTitle) || targetTitle.includes(t))) score += 2;
        if (a && targetArtist && (a.includes(targetArtist) || targetArtist.includes(a))) score += 3;
        if (duration > 0 && item?.duration) {
          const d = Math.abs(item.duration - duration);
          score += d <= 2 ? 4 : d <= 6 ? 2 : d > 15 ? -4 : 0;
        }
        const itemHasRealWords =
          hasLyricsfileWords(item?.lyricsfile)
          || hasLrcWords(item?.syncedLyrics || '')
          || (Array.isArray(item?.lines) && item.lines.some(l => Array.isArray(l?.words) && l.words.length));
        if (itemHasRealWords) score += 6;
        if (item?.syncedLyrics) score += 2;
        if (score > top) { top = score; best = item; }
      }
      if (best) {
        const hasWords =
          hasLyricsfileWords(best.lyricsfile)
          || hasLrcWords(best.syncedLyrics || '')
          || (Array.isArray(best.lines) && best.lines.some(l => Array.isArray(l?.words) && l.words.length));
        const synced = hasWords || Boolean(best.syncedLyrics?.trim());
        return wrapLyricsCandidate('lrclib', 'LRCLIB', best, { hasWords, synced });
      }
    } catch { /* try next query */ }
  }
  return null;
}

async function fetchLiriQoServer({ videoId, title, artist, duration, clientId }, signal) {
  if (!videoId) return null;
  const params = new URLSearchParams({ v: videoId });
  if (title) params.set('title', title);
  if (artist) params.set('artist', artist);
  if (duration > 0) params.set('duration', String(Math.round(duration)));
  const upstream = await fetch('https://api.liriqo-alfarrizi.my.id/v1/lyrics?' + params, {
    headers: {
      'User-Agent': VALOTUNE_UA,
      'X-Client-ID': clientId || 'valotune-server-fast-lyrics',
    },
    signal: withTimeout(signal, 6_000),
  });
  if (!upstream.ok) return null;
  const data = await upstream.json();
  return classifyGenericLyricsJson(data, 'LiriQo');
}

async function fetchYtmServer({ videoId }) {
  if (!videoId) return null;
  await ensureReady();
  if (typeof yt.getLyrics !== 'function') return null;
  const result = await yt.getLyrics(videoId);
  const lyrics = Array.isArray(result) ? result.join('\n') : typeof result === 'string' ? result : (result?.lyrics ?? '');
  return wrapLyricsCandidate('plain', 'YouTube Music', String(lyrics || '').trim());
}

const FAST_PROVIDER_MAP = {
  lrcmux: fetchLrcMux,
  lrcred: fetchLrcRed,
  binimum: fetchBinimum,
  betterlyrics: fetchBetterLyrics,
  unison: fetchUnison,
  simpmusic: fetchSimpMusic,
  kugou: fetchKuGou,
  lyricsdb: fetchLyricsDb,
  zarz: async ({ title, artist, duration }, signal) => {
    const data = await fetchZarzLyrics(title, artist, duration, signal);
    return data ? classifyGenericLyricsJson(data, 'Zarz-LRC') : null;
  },
  liriqo: fetchLiriQoServer,
  lrclib: fetchLrclibServer,
  ytmusic: fetchYtmServer,
};

async function raceLyricsProviders(meta, preferred = 'auto') {
  const controller = new AbortController();
  const entries = Object.entries(FAST_PROVIDER_MAP);

  if (preferred && preferred !== 'auto' && FAST_PROVIDER_MAP[preferred]) {
    const preferredPromise = FAST_PROVIDER_MAP[preferred](meta, controller.signal).catch(() => null);
    const others = entries.filter(([name]) => name !== preferred);
    const fallbackPromise = raceEntries(others, meta, controller.signal);
    const direct = await preferredPromise;
    if (direct) {
      controller.abort();
      return direct;
    }
    const fallback = await fallbackPromise;
    controller.abort();
    return fallback;
  }

  const best = await raceEntries(entries, meta, controller.signal);
  controller.abort();
  return best;
}

function raceEntries(entries, meta, signal) {
  return new Promise(resolve => {
    let remaining = entries.length;
    if (!remaining) { resolve(null); return; }
    let settled = false;
    let best = null;
    let graceTimer = null;

    const finish = result => {
      if (settled) return;
      settled = true;
      if (graceTimer) clearTimeout(graceTimer);
      resolve(result);
    };

    for (const [, fn] of entries) {
      Promise.resolve()
        .then(() => fn(meta, signal))
        .then(candidate => {
          if (settled) return;
          if (candidate && (!best || candidate.score > best.score)) {
            best = candidate;
            // Word-synced result wins immediately!
            if (candidate.score >= 3) {
              finish(candidate);
              return;
            }
            // Wait up to 2.9s so slower word-by-word providers beat fast line/plain results.
            if (!graceTimer) {
              graceTimer = setTimeout(() => finish(best), 2_900);
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          remaining -= 1;
          if (remaining === 0) finish(best);
        });
    }
  });
}

app.get('/api/lyrics-fast', async (req, res) => {
  const rawVideoId = String(req.query.videoId || '').trim();
  const videoId = /^[A-Za-z0-9_-]{6,32}$/.test(rawVideoId) ? rawVideoId : '';
  const title = cleanServerTitle(String(req.query.title || '').trim().slice(0, 160));
  const artist = cleanServerArtist(String(req.query.artist || '').trim().slice(0, 160));
  const duration = Math.max(0, Math.min(3600, Number(req.query.duration) || 0));
  const rawProvider = String(req.query.provider || 'auto').trim().toLowerCase();
  const provider = ALLOWED_LYRICS_PROVIDERS.has(rawProvider) ? rawProvider : 'auto';
  const rawClientId = String(req.get('X-Client-ID') || '').trim();
  const clientId = /^[A-Za-z0-9._:-]{8,128}$/.test(rawClientId) ? rawClientId : '';

  if (!videoId && (!title || !artist)) {
    return res.status(400).json({ error: 'A videoId or track title and artist are required.' });
  }

  const cacheKey = `fast:${provider}:${videoId || normalizeLyricsMatch(title) + ':' + normalizeLyricsMatch(artist)}:${Math.round(duration)}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.time < (hit.value ? 30 * 60_000 : 2 * 60_000)) {
    if (!hit.value) return res.status(404).json({ error: 'No lyrics found for this track.' });
    res.set('Cache-Control', 'public, max-age=600');
    return res.json(hit.value);
  }

  try {
    const result = await raceLyricsProviders({ videoId, title, artist, duration, clientId }, provider);
    const payload = result
      ? {
          format: result.format,
          source: result.source,
          ...(result.sourceUrl ? { sourceUrl: result.sourceUrl } : {}),
          hasWords: result.hasWords,
          data: result.data,
        }
      : null;
    cache.set(cacheKey, { time: Date.now(), value: payload });
    if (cache.size > 150) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].time - b[1].time).slice(0, 40);
      oldest.forEach(([oldKey]) => cache.delete(oldKey));
    }
    if (!payload) return res.status(404).json({ error: 'No lyrics found for this track.' });
    res.set('Cache-Control', 'public, max-age=600');
    return res.json(payload);
  } catch (error) {
    console.error('Fast lyrics race failed:', error?.message || error);
    return res.status(502).json({ error: 'Lyrics providers are temporarily unavailable.' });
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
          artistId: String(a?.artistId || a?.browseId || ''),
          name: cleanArtistLabel(a?.name || 'Unknown artist') || 'Unknown artist',
          thumb: upgradeThumbUrl(a?.thumbnails?.at?.(-1)?.url || a?.thumbnails?.[0]?.url || '', 600)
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

async function fetchItunesArtwork(term, kind = 'song') {
  if (!term) return '';
  try {
    const entity = kind === 'artist' ? 'musicTrack' : 'song';
    const params = new URLSearchParams({ term, entity, media: 'music', limit: '3' });
    const res = await fetch(`https://itunes.apple.com/search?${params}`, {
      headers: { 'User-Agent': VALOTUNE_UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return '';
    const json = await res.json();
    const item = Array.isArray(json?.results) ? json.results.find(r => r?.artworkUrl100) : null;
    if (!item?.artworkUrl100) return '';
    return String(item.artworkUrl100).replace(/\/\d+x\d+bb\.(jpg|png|webp)(\?.*)?$/i, '/600x600bb.$1$2');
  } catch {
    return '';
  }
}

app.get('/api/poster', async (req, res) => {
  const rawVideoId = String(req.query.videoId || '').trim();
  const videoId = /^[A-Za-z0-9_-]{6,32}$/.test(rawVideoId) ? rawVideoId : '';
  const title = cleanServerTitle(String(req.query.title || '').trim().slice(0, 140));
  const artist = cleanServerArtist(String(req.query.artist || '').trim().slice(0, 140));
  const kind = req.query.kind === 'artist' ? 'artist' : 'song';

  if (!videoId && !title && !artist) {
    return res.status(400).json({ error: 'Provide videoId, title, or artist.' });
  }

  const cacheKey = `poster:${kind}:${videoId || normalizeLyricsMatch(title) + ':' + normalizeLyricsMatch(artist)}`;
  try {
    const thumb = await cached(cacheKey, 24 * 60 * 60_000, async () => {
      await ensureReady().catch(() => null);
      if (kind === 'artist' && artist) {
        const foundArtists = await yt.searchArtists(artist).catch(() => []);
        const rawArtistThumb = foundArtists?.[0]?.thumbnails?.at?.(-1)?.url || foundArtists?.[0]?.thumbnails?.[0]?.url || '';
        const upgraded = upgradeThumbUrl(rawArtistThumb, 600);
        if (upgraded) return upgraded;
      }
      if (videoId && typeof yt.getSong === 'function') {
        const songInfo = await yt.getSong(videoId).catch(() => null);
        const rawSongThumb = songInfo?.thumbnails?.at?.(-1)?.url || songInfo?.thumbnails?.[0]?.url || '';
        const upgraded = upgradeThumbUrl(rawSongThumb, 600);
        if (upgraded) return upgraded;
      }
      const query = `${title} ${artist}`.trim();
      if (query) {
        const songs = await yt.searchSongs(query).catch(() => []);
        const matched = (Array.isArray(songs) ? songs : []).find(s => (videoId ? s?.videoId === videoId : true) && s?.thumbnails?.length) || songs?.[0];
        const rawSearchThumb = matched?.thumbnails?.at?.(-1)?.url || matched?.thumbnails?.[0]?.url || '';
        const upgraded = upgradeThumbUrl(rawSearchThumb, 600);
        if (upgraded) return upgraded;
        const itunes = await fetchItunesArtwork(query, kind);
        if (itunes) return itunes;
      }
      return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
    });
    if (!thumb) return res.status(404).json({ error: 'Poster artwork not found.' });
    res.set('Cache-Control', 'public, max-age=86400');
    return res.json({ thumb });
  } catch {
    const fallback = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
    if (fallback) return res.json({ thumb: fallback });
    return res.status(404).json({ error: 'Poster artwork not found.' });
  }
});

function normalizeAlbumSummary(album, fallbackArtist = '', fallbackArtistId = '') {
  const rawThumb = album?.thumbnails?.at?.(-1)?.url || album?.thumbnails?.[0]?.url || '';
  return {
    albumId: String(album?.albumId || ''),
    playlistId: album?.playlistId ? String(album.playlistId) : undefined,
    name: String(album?.name || 'Untitled release'),
    artist: cleanArtistLabel(album?.artist?.name || fallbackArtist) || fallbackArtist || 'Unknown artist',
    artistId: String(album?.artist?.artistId || fallbackArtistId || '') || undefined,
    year: typeof album?.year === 'number' ? album.year : null,
    thumb: upgradeThumbUrl(rawThumb, 600),
  };
}

app.get('/api/artist', async (req, res) => {
  const rawId = String(req.query.id || '').trim().slice(0, 64);
  const rawName = cleanArtistLabel(String(req.query.name || '').trim().slice(0, 140));
  const cleanName = cleanServerArtist(rawName) || rawName;
  if (!rawId && !cleanName) {
    return res.status(400).json({ error: 'An artist id or name is required.' });
  }

  const cacheKey = `artist:${rawId || normalizeLyricsMatch(cleanName)}`;
  try {
    const profile = await cached(cacheKey, 15 * 60_000, async () => {
      await ensureReady();
      let artistId = rawId;
      let matchedArtist = null;

      if (!artistId && cleanName) {
        const candidates = await yt.searchArtists(cleanName).catch(() => []);
        const target = normalizeLyricsMatch(cleanName);
        matchedArtist =
          (Array.isArray(candidates) ? candidates : []).find(a => normalizeLyricsMatch(a?.name) === target) ||
          candidates?.[0] ||
          null;
        artistId = String(matchedArtist?.artistId || '');
      }

      let full = null;
      if (artistId && typeof yt.getArtist === 'function') {
        full = await yt.getArtist(artistId).catch(() => null);
      }

      const resolvedName = cleanArtistLabel(full?.name || matchedArtist?.name || cleanName || 'Artist');
      let rawTopSongs = Array.isArray(full?.topSongs) ? full.topSongs : [];
      if (artistId && rawTopSongs.length < 6 && typeof yt.getArtistSongs === 'function') {
        const extraSongs = await yt.getArtistSongs(artistId).catch(() => []);
        if (Array.isArray(extraSongs) && extraSongs.length) {
          rawTopSongs = [...rawTopSongs, ...extraSongs];
        }
      }

      let rawAlbums = Array.isArray(full?.topAlbums) ? full.topAlbums : [];
      const rawSingles = Array.isArray(full?.topSingles) ? full.topSingles : [];
      if (artistId && !rawAlbums.length && !rawSingles.length && typeof yt.getArtistAlbums === 'function') {
        const extraAlbums = await yt.getArtistAlbums(artistId).catch(() => []);
        if (Array.isArray(extraAlbums)) rawAlbums = extraAlbums;
      }

      const seenVideoIds = new Set();
      const topSongs = [];
      for (const s of rawTopSongs) {
        if (!s?.videoId || seenVideoIds.has(s.videoId)) continue;
        seenVideoIds.add(s.videoId);
        topSongs.push(normalizeSong(s));
      }

      if (topSongs.length < 6 && resolvedName) {
        const searched = await yt.searchSongs(resolvedName).catch(() => []);
        for (const s of (Array.isArray(searched) ? searched : [])) {
          if (!s?.videoId || seenVideoIds.has(s.videoId)) continue;
          seenVideoIds.add(s.videoId);
          topSongs.push(normalizeSong(s));
          if (topSongs.length >= 20) break;
        }
      }

      const resolvedId = String(full?.artistId || artistId || '');
      const rawThumb =
        full?.thumbnails?.at?.(-1)?.url ||
        matchedArtist?.thumbnails?.at?.(-1)?.url ||
        topSongs[0]?.thumb ||
        '';
      const thumb = upgradeThumbUrl(rawThumb, 800) || (await fetchItunesArtwork(resolvedName, 'artist'));

      const albums = rawAlbums.filter(a => a?.albumId).slice(0, 12).map(a => normalizeAlbumSummary(a, resolvedName, resolvedId));
      const singles = rawSingles.filter(a => a?.albumId).slice(0, 12).map(a => normalizeAlbumSummary(a, resolvedName, resolvedId));
      const similarArtists = (Array.isArray(full?.similarArtists) ? full.similarArtists : [])
        .slice(0, 12)
        .map(a => ({
          artistId: String(a?.artistId || ''),
          name: cleanArtistLabel(a?.name || 'Artist'),
          thumb: upgradeThumbUrl(a?.thumbnails?.at?.(-1)?.url || a?.thumbnails?.[0]?.url || '', 600),
        }))
        .filter(a => a.name);

      return {
        artistId: resolvedId,
        name: resolvedName,
        thumb,
        topSongs: topSongs.slice(0, 25),
        albums,
        singles,
        similarArtists,
      };
    });

    if (!profile || (!profile.topSongs.length && !profile.albums.length && !profile.singles.length)) {
      return res.status(404).json({ error: 'Artist profile not found.' });
    }
    res.set('Cache-Control', 'public, max-age=300');
    return res.json(profile);
  } catch (error) {
    console.error('Artist lookup failed:', error?.message || error);
    return res.status(502).json({ error: 'Artist page is temporarily unavailable.' });
  }
});

app.get('/api/album', async (req, res) => {
  const albumId = String(req.query.id || '').trim().slice(0, 64);
  if (!albumId) return res.status(400).json({ error: 'An album id is required.' });
  try {
    const data = await cached('album:' + albumId, 15 * 60_000, async () => {
      await ensureReady();
      if (typeof yt.getAlbum !== 'function') return null;
      const album = await yt.getAlbum(albumId);
      if (!album) return null;
      const albumThumb = upgradeThumbUrl(album?.thumbnails?.at?.(-1)?.url || album?.thumbnails?.[0]?.url || '', 600);
      const albumArtist = cleanArtistLabel(album?.artist?.name || '');
      const songs = (Array.isArray(album?.songs) ? album.songs : [])
        .filter(s => s?.videoId)
        .map(s => {
          const normalized = normalizeSong(s);
          return {
            ...normalized,
            thumb: normalized.thumb || albumThumb,
            artist: normalized.artist === 'Unknown artist' && albumArtist ? albumArtist : normalized.artist,
          };
        });
      return {
        ...normalizeAlbumSummary(album, albumArtist),
        songs,
      };
    });
    if (!data || !data.songs.length) return res.status(404).json({ error: 'Album tracks not found.' });
    res.set('Cache-Control', 'public, max-age=300');
    return res.json(data);
  } catch (error) {
    console.error('Album lookup failed:', error?.message || error);
    return res.status(502).json({ error: 'Album could not be loaded.' });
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
