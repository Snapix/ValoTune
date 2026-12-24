import { useEffect, useMemo, useState } from 'react';
import { ScaleLoader } from 'react-spinners';
import {
  buildPosterCandidates,
  isPosterLoaded,
  markPosterFailed,
  markPosterLoaded,
  resolvePosterCacheKey,
  resolvePosterUrl,
  setCachedPosterUrl,
} from '../utils/posterCache';

type PosterImageProps = {
  src: string;
  fallbackSrc?: string;
  videoId?: string;
  albumId?: string;
  posterKind?: 'song' | 'album' | 'artist';
  artistName?: string;
  titleText?: string;
  fallbackText?: string;
  size?: number;
  alt?: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  draggable?: boolean;
};

export default function PosterImage({
  src,
  fallbackSrc,
  videoId,
  albumId,
  posterKind,
  artistName,
  titleText,
  fallbackText,
  size = 540,
  alt = '',
  className = '',
  loading = 'lazy',
  draggable = false,
}: PosterImageProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string>('');
  const [candidateIdx, setCandidateIdx] = useState(0);

  const effectiveSrc = resolvedUrl || src;

  const candidates = useMemo(
    () =>
      buildPosterCandidates({
        src: effectiveSrc,
        fallbackSrc,
        videoId,
        albumId,
        titleText,
        artistName,
        posterKind,
        size,
      }),
    [effectiveSrc, fallbackSrc, videoId, albumId, titleText, artistName, posterKind, size]
  );

  const activeSrc = candidates[candidateIdx] || '';
  const [loaded, setLoaded] = useState(() => isPosterLoaded(activeSrc));
  const [resolvingMissing, setResolvingMissing] = useState(false);

  useEffect(() => {
    setResolvedUrl('');
    setCandidateIdx(0);
  }, [src, fallbackSrc, videoId, albumId, titleText, artistName, posterKind]);

  useEffect(() => {
    setLoaded(isPosterLoaded(activeSrc));
  }, [activeSrc]);

  // If no usable candidates remain and we have metadata, resolve poster from /api/poster
  const exhausted = !activeSrc;
  const lookupKind: 'song' | 'artist' = posterKind === 'artist' || (!videoId && !albumId && !titleText && Boolean(artistName)) ? 'artist' : 'song';
  useEffect(() => {
    if (!exhausted) return;
    if (!videoId && !artistName && !titleText) return;
    const ctrl = new AbortController();
    setResolvingMissing(true);
    resolvePosterUrl({
      videoId,
      title: titleText,
      artist: artistName,
      kind: lookupKind,
      signal: ctrl.signal,
    })
      .then((url) => {
        if (ctrl.signal.aborted || !url) return;
        setCandidateIdx(0);
        setResolvedUrl(url);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setResolvingMissing(false);
      });
    return () => ctrl.abort();
  }, [exhausted, videoId, artistName, titleText, lookupKind]);

  const handleLoad = () => {
    if (activeSrc) {
      markPosterLoaded(activeSrc);
      const cacheKey = resolvePosterCacheKey({ videoId, albumId, titleText, artistName, posterKind });
      if (cacheKey) setCachedPosterUrl(cacheKey, activeSrc);
    }
    setLoaded(true);
  };

  const handleError = () => {
    if (activeSrc) markPosterFailed(activeSrc);
    if (candidateIdx + 1 < candidates.length) {
      const nextSrc = candidates[candidateIdx + 1];
      setCandidateIdx((idx) => idx + 1);
      setLoaded(isPosterLoaded(nextSrc));
      return;
    }
    setCandidateIdx(candidates.length);
    setLoaded(false);
  };

  const monogram = (fallbackText || artistName || titleText || '').trim().slice(0, 1).toUpperCase() || '♫';

  return (
    <span className="poster-media">
      {((!loaded && activeSrc) || resolvingMissing) && (
        <span className="poster-loading" aria-label="Loading artwork">
          <ScaleLoader color="#36d7b7" height={24} width={3} margin={2} />
        </span>
      )}
      {activeSrc ? (
        <img
          className={className}
          src={activeSrc}
          alt={alt}
          loading={loading}
          draggable={draggable}
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
        />
      ) : !resolvingMissing ? (
        <span className="poster-fallback-glyph" aria-hidden="true">
          {monogram}
        </span>
      ) : null}
    </span>
  );
}
