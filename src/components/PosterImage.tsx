import { useState } from 'react';
import { ScaleLoader } from 'react-spinners';

type PosterImageProps = { src: string; alt?: string; className?: string; loading?: 'eager' | 'lazy'; draggable?: boolean };

export default function PosterImage({ src, alt = '', className = '', loading = 'lazy', draggable = false }: PosterImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return <span className="poster-media">
    {!loaded && !failed && <span className="poster-loading" aria-label="Loading artwork"><ScaleLoader color="#36d7b7" height={24} width={3} margin={2} /></span>}
    <img className={className} src={src} alt={alt} loading={loading} draggable={draggable} onLoad={() => setLoaded(true)} onError={event => { setFailed(true); event.currentTarget.style.visibility = 'hidden'; }} />
  </span>;
}
