import { useEffect, useState } from 'react';
import { ScaleLoader } from 'react-spinners';

type PosterImageProps = {
  src: string;
  fallbackSrc?: string;
  alt?: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  draggable?: boolean;
};

export default function PosterImage({
  src,
  fallbackSrc,
  alt = '',
  className = '',
  loading = 'lazy',
  draggable = false,
}: PosterImageProps) {
  const [activeSrc, setActiveSrc] = useState(src || fallbackSrc || '');
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src || fallbackSrc || '');
    setLoaded(false);
    setFailed(false);
  }, [src, fallbackSrc]);

  const handleError = () => {
    if (fallbackSrc && activeSrc !== fallbackSrc) {
      setActiveSrc(fallbackSrc);
      setLoaded(false);
      return;
    }
    setFailed(true);
  };

  return (
    <span className="poster-media">
      {!loaded && !failed && (
        <span className="poster-loading" aria-label="Loading artwork">
          <ScaleLoader color="#36d7b7" height={24} width={3} margin={2} />
        </span>
      )}
      {activeSrc && !failed && (
        <img
          className={className}
          src={activeSrc}
          alt={alt}
          loading={loading}
          draggable={draggable}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={handleError}
        />
      )}
    </span>
  );
}
