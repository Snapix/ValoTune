import { useMemo } from 'react';
import {
  ANDROID_AUTO_INFO,
  NATIVE_RELEASES_URL,
  detectClientPlatform,
  getOrderedDownloads,
  getRecommendedDownload,
  type DetectedPlatformId,
} from '../utils/platformDetect';

export function PlatformIcon({ id, size = 22 }: { id: DetectedPlatformId | 'android-auto' | 'github'; size?: number }) {
  switch (id) {
    case 'android':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 10v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7" />
          <path d="M5 10a7 7 0 0 1 14 0" />
          <path d="M8.5 3.8 10 6" />
          <path d="M15.5 3.8 14 6" />
          <circle cx="9.5" cy="8.5" r="0.7" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="8.5" r="0.7" fill="currentColor" stroke="none" />
          <path d="M2 10.5v5" />
          <path d="M22 10.5v5" />
          <path d="M9.5 18v3" />
          <path d="M14.5 18v3" />
        </svg>
      );
    case 'android-tv':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2.5" y="4.5" width="19" height="12.5" rx="2.5" />
          <path d="M8 20h8" />
          <path d="M12 17v3" />
          <polygon points="10.5,8.5 15,10.8 10.5,13.1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'windows':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M3 4.8 10.8 3.7v7.5H3V4.8Zm8.8-1.2L21 2.2v9h-9.2V3.6ZM3 12.2h7.8v7.6L3 18.7v-6.5Zm8.8 0H21v9l-9.2-1.3v-7.7Z" />
        </svg>
      );
    case 'linux':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="14" rx="2.5" />
          <path d="m7.5 9.5 3 2.5-3 2.5" />
          <path d="M12.5 14.5h4" />
          <path d="M8 20.5h8" />
        </svg>
      );
    case 'android-auto':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3 4.5 19.5l7.5-3.2 7.5 3.2L12 3Z" />
          <path d="M12 8.5v7.8" />
        </svg>
      );
    case 'github':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.58 2 12.22c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.72-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.62.07-.62 1 .07 1.53 1.05 1.53 1.05.9 1.56 2.35 1.11 2.92.85.09-.66.35-1.11.63-1.37-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05A9.3 9.3 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.32 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.81-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.6.69.49A10.23 10.23 0 0 0 22 12.22C22 6.58 17.52 2 12 2Z" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M5 19h14" />
        </svg>
      );
  }
}

export default function AppDownloads() {
  const detectedPlatform = useMemo(() => detectClientPlatform(), []);
  const recommended = useMemo(() => getRecommendedDownload(detectedPlatform), [detectedPlatform]);
  const orderedDownloads = useMemo(() => getOrderedDownloads(detectedPlatform), [detectedPlatform]);

  return (
    <section className="app-downloads" aria-labelledby="app-downloads-heading">
      <div className="app-download-hero">
        <small className="eyebrow">NATIVE APPS NOW LIVE</small>
        <h1 id="app-downloads-heading" className="page-heading">
          Enjoy ValoTune <em>natively.</em>
        </h1>
        <p className="sub">
          Faster playback, smoother 3D lyrics, and a dedicated listening experience on Android, Android TV, Windows, and Linux.
        </p>
      </div>

      {recommended && (
        <div className="download-recommended" role="region" aria-label={`Recommended download for ${recommended.shortName}`}>
          <div className="download-recommended-main">
            <div className="download-icon is-featured">
              <PlatformIcon id={recommended.id} size={26} />
            </div>
            <div className="download-recommended-copy">
              <span className="download-badge">RECOMMENDED FOR YOUR DEVICE</span>
              <h2>{recommended.title}</h2>
              <p>{recommended.description}</p>
              <small className="download-meta">
                {recommended.formatLabel} · {recommended.fileName}
              </small>
            </div>
          </div>
          <div className="download-recommended-actions">
            <a
              className="download-action is-primary"
              href={recommended.url}
              target="_blank"
              rel="noreferrer"
            >
              <span>{recommended.actionLabel}</span>
              <span aria-hidden="true">↓</span>
            </a>
            <a
              className="download-secondary-link"
              href={NATIVE_RELEASES_URL}
              target="_blank"
              rel="noreferrer"
            >
              View all releases ↗
            </a>
          </div>
        </div>
      )}

      <div className="download-grid">
        {orderedDownloads.map((item) => {
          const isRecommended = recommended?.id === item.id;
          return (
            <article
              key={item.id}
              className={`download-card download-ready${isRecommended ? ' is-recommended' : ''}`}
            >
              <div className="download-card-top">
                <div className="download-icon">
                  <PlatformIcon id={item.id} size={22} />
                </div>
                {isRecommended && <span className="download-card-tag">Detected</span>}
              </div>
              <span className="download-platform">{item.platformTag}</span>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
              <a
                className={`download-action${isRecommended ? ' is-primary' : ''}`}
                href={item.url}
                target="_blank"
                rel="noreferrer"
              >
                <span>{item.actionLabel}</span>
                <span aria-hidden="true">↓</span>
              </a>
              <small className="download-note">
                <strong>{item.formatLabel}</strong> — {item.note}
              </small>
            </article>
          );
        })}
      </div>

      <aside className="download-auto-card" aria-label="Android Auto setup">
        <div className="download-auto-head">
          <div className="download-icon is-auto">
            <PlatformIcon id="android-auto" size={22} />
          </div>
          <div>
            <span className="download-platform">{ANDROID_AUTO_INFO.platformTag}</span>
            <h2>{ANDROID_AUTO_INFO.title}</h2>
            <p>{ANDROID_AUTO_INFO.description}</p>
            <p className="download-auto-tip">
              <strong>Setup tip:</strong> {ANDROID_AUTO_INFO.setupStep}
            </p>
          </div>
        </div>
        <a
          className="download-action is-outline"
          href={ANDROID_AUTO_INFO.url}
          target="_blank"
          rel="noreferrer"
        >
          <span>{ANDROID_AUTO_INFO.actionLabel}</span>
          <span aria-hidden="true">↗</span>
        </a>
      </aside>

      <div className="download-releases-bar">
        <div className="download-releases-copy">
          <PlatformIcon id="github" size={20} />
          <div>
            <strong>All versions & release notes on GitHub</strong>
            <span>Check the official releases page for updates, checksums, and older builds.</span>
          </div>
        </div>
        <a
          className="download-releases-btn"
          href={NATIVE_RELEASES_URL}
          target="_blank"
          rel="noreferrer"
        >
          GitHub Releases <span aria-hidden="true">↗</span>
        </a>
      </div>

      <p className="download-footnote">
        Already installed ValoTune? This download page stays on the website and is hidden inside the native app.
      </p>
    </section>
  );
}
