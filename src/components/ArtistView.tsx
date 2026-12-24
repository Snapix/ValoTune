import { useCallback, useEffect, useRef, useState } from 'react';
import LikeButton from './LikeButton';
import Magnet from './Magnet';
import PosterImage from './PosterImage';
import ArtworkLoader from './ArtworkLoader';
import { PlayIcon, PauseIcon } from './PlayerIcons';
import { api, hiRes, type ViewProps } from '../shared';
import { setCachedPosterUrl, artistPosterKey } from '../utils/posterCache';
import { fmt, type AlbumSummary, type Artist, type ArtistProfile, type Song } from '../types';

export interface ArtistSelection {
  name: string;
  artistId?: string;
  thumb?: string;
}

type ArtistViewProps = ViewProps & {
  artist: ArtistSelection;
  onBack: () => void;
  onOpenArtist: (artist: ArtistSelection) => void;
  notify: (message: string) => void;
};

const artistClientCache = new Map<string, ArtistProfile>();

export default function ArtistView({
  artist,
  play,
  toggle,
  liked,
  toggleLike,
  currentId,
  playing,
  onBack,
  onOpenArtist,
  notify,
}: ArtistViewProps) {
  const cacheKey = `${artist.artistId || ''}:${artist.name.toLowerCase().trim()}`;
  const [profile, setProfile] = useState<ArtistProfile | null>(() => artistClientCache.get(cacheKey) || null);
  const [loading, setLoading] = useState(!artistClientCache.has(cacheKey));
  const [error, setError] = useState('');
  const [loadingAlbumId, setLoadingAlbumId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadArtist = useCallback(
    (force = false) => {
      abortRef.current?.abort();
      if (!force && artistClientCache.has(cacheKey)) {
        setProfile(artistClientCache.get(cacheKey)!);
        setLoading(false);
        setError('');
        return;
      }

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError('');

      const params = new URLSearchParams();
      if (artist.artistId) params.set('id', artist.artistId);
      if (artist.name) params.set('name', artist.name);

      api<ArtistProfile>(`/api/artist?${params}`, { signal: ctrl.signal })
        .then((data) => {
          if (ctrl.signal.aborted) return;
          artistClientCache.set(cacheKey, data);
          if (data.artistId) {
            artistClientCache.set(`${data.artistId}:${data.name.toLowerCase().trim()}`, data);
          }
          if (data.thumb) {
            setCachedPosterUrl(artistPosterKey(data.name), data.thumb);
          }
          setProfile(data);
          setLoading(false);
        })
        .catch((err) => {
          if (ctrl.signal.aborted || err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load artist right now.');
          setLoading(false);
        });
    },
    [artist.artistId, artist.name, cacheKey]
  );

  useEffect(() => {
    loadArtist(false);
    return () => abortRef.current?.abort();
  }, [loadArtist]);

  const playOrToggle = (song: Song, queue: Song[]) => {
    if (currentId === song.videoId) toggle();
    else play(song, queue);
  };

  const playAll = (shuffled = false) => {
    const songs = profile?.topSongs || [];
    if (!songs.length) return;
    if (!shuffled) {
      play(songs[0], songs);
      return;
    }
    const copy = [...songs];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    play(copy[0], copy);
  };

  const playAlbum = async (album: AlbumSummary) => {
    if (!album.albumId || loadingAlbumId) return;
    setLoadingAlbumId(album.albumId);
    try {
      const data = await api<{ songs: Song[] }>(`/api/album?id=${encodeURIComponent(album.albumId)}`);
      if (data?.songs?.length) {
        play(data.songs[0], data.songs);
        notify(`Playing “${album.name}”.`);
        return;
      }
      notify(`No tracks available for “${album.name}”.`);
    } catch {
      notify(`Couldn’t load tracks for “${album.name}”.`);
    } finally {
      setLoadingAlbumId(null);
    }
  };

  const displayName = profile?.name || artist.name;
  const displayThumb = profile?.thumb || artist.thumb || '';
  const topSongs = profile?.topSongs || [];
  const releases = [...(profile?.albums || []), ...(profile?.singles || [])];
  const similarArtists = profile?.similarArtists || [];

  return (
    <section className="artist-page" aria-label={`Artist: ${displayName}`}>
      <div className="artist-topbar">
        <button type="button" className="btn artist-back-btn" onClick={onBack}>
          ← Back
        </button>
      </div>

      <header className="artist-hero">
        <div className="artist-hero-media">
          <PosterImage
            src={displayThumb ? hiRes(displayThumb, 640) : ''}
            artistName={displayName}
            posterKind="artist"
            fallbackText={displayName}
            loading="eager"
            size={640}
            alt={displayName}
          />
        </div>
        <div className="artist-hero-body">
          <small className="eyebrow">ARTIST</small>
          <h1>{displayName}</h1>
          {profile && (
            <p className="artist-hero-meta">
              {topSongs.length} {topSongs.length === 1 ? 'track' : 'tracks'}
              {releases.length > 0 ? ` · ${releases.length} ${releases.length === 1 ? 'release' : 'releases'}` : ''}
              {similarArtists.length > 0 ? ` · ${similarArtists.length} similar artists` : ''}
            </p>
          )}
          <div className="artist-hero-actions">
            <Magnet padding={58} magnetStrength={4.5} maxOffset={9} disabled={!topSongs.length}>
              <button
                type="button"
                className="m3-btn m3-btn--filled"
                disabled={!topSongs.length}
                onClick={() => playAll(false)}
              >
                <PlayIcon size={16} />
                <span>Play top songs</span>
              </button>
            </Magnet>
            <button
              type="button"
              className="btn"
              disabled={topSongs.length < 2}
              onClick={() => playAll(true)}
            >
              Shuffle
            </button>
          </div>
        </div>
      </header>

      {loading && !profile && (
        <div className="artist-loading" role="status" aria-label="Loading artist">
          <ArtworkLoader />
          <span>Loading artist catalogue…</span>
        </div>
      )}

      {error && !profile && (
        <div className="notice" role="alert">
          <b>Artist page couldn’t load.</b>
          <span>{error}</span>
          <button type="button" onClick={() => loadArtist(true)}>Retry</button>
        </div>
      )}

      {topSongs.length > 0 && (
        <section className="artist-section" aria-label="Popular tracks">
          <div className="discover-section-head">
            <div>
              <small className="eyebrow">TOP TRACKS</small>
              <h2>Popular songs</h2>
            </div>
            <span className="discover-meta-caption">{topSongs.length} songs</span>
          </div>
          <div className="discover-songs-grid">
            {topSongs.map((song) => {
              const isActive = currentId === song.videoId;
              const isPlayingRow = isActive && playing;
              return (
                <div className={`discover-song-row${isActive ? ' is-active' : ''}`} key={song.videoId}>
                  <button
                    type="button"
                    className="result-play"
                    onClick={() => playOrToggle(song, topSongs)}
                    aria-label={isPlayingRow ? `Pause ${song.name}` : `Play ${song.name}`}
                  >
                    <PosterImage
                      src={song.thumb ? hiRes(song.thumb, 200) : ''}
                      videoId={song.videoId}
                      titleText={song.name}
                      artistName={song.artist}
                      fallbackText={song.name}
                      size={200}
                      loading="eager"
                      alt=""
                    />
                    <span>{isPlayingRow ? <PauseIcon size={16} /> : <PlayIcon size={16} />}</span>
                  </button>
                  <button type="button" className="result-info" onClick={() => playOrToggle(song, topSongs)}>
                    <b>{song.name}</b>
                    <span>{song.artist}</span>
                  </button>
                  {song.duration > 0 && <span className="result-duration">{fmt(song.duration)}</span>}
                  <LikeButton liked={liked.has(song.videoId)} onToggle={() => toggleLike(song)} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {releases.length > 0 && (
        <section className="artist-section" aria-label="Albums and singles">
          <div className="discover-section-head">
            <div>
              <small className="eyebrow">DISCOGRAPHY</small>
              <h2>Albums &amp; singles</h2>
            </div>
          </div>
          <div className="artist-release-grid">
            {releases.map((release) => (
              <button
                key={release.albumId}
                type="button"
                className="artist-release-card"
                disabled={loadingAlbumId === release.albumId}
                onClick={() => void playAlbum(release)}
                aria-label={`Play album ${release.name}`}
              >
                <div className="artist-release-cover">
                  <PosterImage
                    src={release.thumb ? hiRes(release.thumb, 400) : ''}
                    albumId={release.albumId}
                    posterKind="album"
                    titleText={release.name}
                    artistName={displayName}
                    fallbackText={release.name}
                    size={400}
                    loading="lazy"
                    alt=""
                  />
                  <span className="discover-trend-play">
                    <PlayIcon size={17} />
                  </span>
                </div>
                <b title={release.name}>{release.name}</b>
                <span>{release.year ? String(release.year) : 'Release'}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {similarArtists.length > 0 && (
        <section className="artist-section" aria-label="Fans also like">
          <div className="discover-section-head">
            <div>
              <small className="eyebrow">EXPLORE MORE</small>
              <h2>Fans also like</h2>
            </div>
          </div>
          <div className="discover-artist-strip">
            {similarArtists.slice(0, 6).map((rel: Artist) => (
              <button
                key={`${rel.artistId || rel.name}`}
                type="button"
                className="discover-artist-card"
                onClick={() => onOpenArtist({ name: rel.name, artistId: rel.artistId, thumb: rel.thumb })}
              >
                <div className="artist-card-avatar">
                  <PosterImage
                    src={rel.thumb ? hiRes(rel.thumb, 280) : ''}
                    artistName={rel.name}
                    posterKind="artist"
                    fallbackText={rel.name}
                    size={280}
                    loading="lazy"
                    alt=""
                  />
                </div>
                <b>{rel.name}</b>
                <span>Artist</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
