import { useMemo, useState } from 'react';
import FluidGlass, { type FluidGlassShape } from './FluidGlass';
import { useWebGLHero, type ResolvedGlassTier } from '../utils/glassPerf';
import {
  NATIVE_RELEASES_URL,
  detectClientPlatform,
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

interface PlatformShowcaseItem {
  id: 'android' | 'android-tv' | 'android-auto' | 'windows' | 'linux';
  tag: string;
  name: string;
  description: string;
  note: string;
}

const PLATFORMS: readonly PlatformShowcaseItem[] = [
  {
    id: 'android',
    tag: 'ANDROID',
    name: 'Android',
    description: 'Smooth native playback, background audio, and full synced lyrics on phones and tablets.',
    note: 'APK build · Includes Android Auto',
  },
  {
    id: 'android-tv',
    tag: 'ANDROID TV',
    name: 'Android TV',
    description: 'Built for the big screen with remote-friendly navigation and couch-ready 3D lyrics.',
    note: 'Android TV & Google TV',
  },
  {
    id: 'android-auto',
    tag: 'ANDROID AUTO',
    name: 'Android Auto',
    description: 'Preinstalled inside the Android app — no separate download required.',
    note: 'Enable Unknown apps in Android Auto settings',
  },
  {
    id: 'windows',
    tag: 'WINDOWS',
    name: 'Windows',
    description: 'Dedicated desktop performance with snappy controls, media keys, and crisp lyrics.',
    note: 'Windows x64 package',
  },
  {
    id: 'linux',
    tag: 'LINUX',
    name: 'Linux',
    description: 'Portable native desktop app that runs seamlessly across modern Linux distributions.',
    note: 'AppImage · x86_64',
  },
] as const;

export default function AppDownloads({ glassTier = 'balanced' }: { glassTier?: ResolvedGlassTier }) {
  const detectedPlatform = useMemo(() => detectClientPlatform(), []);
  const [glassShape, setGlassShape] = useState<FluidGlassShape>('lens');
  const showFluidGlass = useWebGLHero(glassTier);

  return (
    <section className="app-downloads" aria-labelledby="app-downloads-heading">
      <div className="app-download-hero">
        {showFluidGlass ? (
          <div className="app-download-fluid-stage" aria-hidden="true">
            <FluidGlass
              text="ValoTune"
              shape={glassShape}
              onShapeChange={setGlassShape}
              size={210}
              refraction={1}
              dispersion={0.35}
              interaction="follow"
              morphOnClick
              fontWeight={800}
              background="transparent"
            />
          </div>
        ) : (
          <div className="app-download-lite-wordmark" aria-hidden="true">
            <span>ValoTune</span>
          </div>
        )}
        <small className="eyebrow">
          {showFluidGlass
            ? `NATIVE APPS · CLICK THE GLASS TO MORPH (${glassShape.toUpperCase()})`
            : 'NATIVE APPS'}
        </small>
        <h1 id="app-downloads-heading" className="page-heading">
          Enjoy ValoTune <em>natively.</em>
        </h1>
        <p className="sub">
          Available for Android, Android TV, Android Auto, Windows, and Linux.
        </p>
        <div className="app-download-single-cta">
          <a
            className="download-action is-primary download-github-cta"
            href={NATIVE_RELEASES_URL}
            target="_blank"
            rel="noreferrer"
          >
            <PlatformIcon id="github" size={18} />
            <span>Download on GitHub Releases</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      <div className="download-grid is-five" aria-label="Supported platforms">
        {PLATFORMS.map((item) => {
          const isDetected = detectedPlatform === item.id;
          return (
            <article
              key={item.id}
              className={`download-card is-info${isDetected ? ' is-recommended' : ''}`}
            >
              <div className="download-card-top">
                <div className={`download-icon${item.id === 'android-auto' ? ' is-auto' : ''}`}>
                  <PlatformIcon id={item.id} size={22} />
                </div>
                {isDetected && <span className="download-card-tag">Your device</span>}
              </div>
              <span className="download-platform">{item.tag}</span>
              <h2>{item.name}</h2>
              <p>{item.description}</p>
              <small className="download-note">{item.note}</small>
            </article>
          );
        })}
      </div>

      <p className="download-footnote">
        All builds and release notes are hosted on GitHub Releases. This page stays on the website and is hidden inside the native app.
      </p>
    </section>
  );
}
