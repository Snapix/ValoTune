import { useEffect, useMemo, useState } from 'react';
import GlassSurface from './GlassSurface';
import {
  NATIVE_APP_PROMPT_STORAGE_KEY,
  NATIVE_RELEASES_URL,
  detectClientPlatform,
  getRecommendedDownload,
} from '../utils/platformDetect';
import { PlatformIcon } from './AppDownloads';

interface NativeAppPopupProps {
  enabled: boolean;
  hasPlayerBar: boolean;
  onOpenApps: () => void;
}

export default function NativeAppPopup({ enabled, hasPlayerBar, onOpenApps }: NativeAppPopupProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NATIVE_APP_PROMPT_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [ready, setReady] = useState(false);

  const detectedPlatform = useMemo(() => detectClientPlatform(), []);
  const recommended = useMemo(() => getRecommendedDownload(detectedPlatform), [detectedPlatform]);

  useEffect(() => {
    if (!enabled || dismissed) {
      setReady(false);
      return;
    }
    const timer = window.setTimeout(() => setReady(true), 700);
    return () => window.clearTimeout(timer);
  }, [dismissed, enabled]);

  if (!enabled || dismissed || !ready) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(NATIVE_APP_PROMPT_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors (e.g., private mode)
    }
    setDismissed(true);
  };

  return (
    <aside
      className={`native-app-popup${hasPlayerBar ? ' above-player' : ''}`}
      role="dialog"
      aria-live="polite"
      aria-label="ValoTune native app available"
    >
      <GlassSurface
        width="100%"
        height={138}
        borderRadius={24}
        tint="auto"
        tintOpacity={0}
        frost={14}
        refraction={1}
        depth={11}
        zoom={1}
        dispersion={0}
        shine={0.6}
        lightAngle={0}
        shadow={0.5}
        saturation={1}
        brightness={1}
        elasticity={1}
        followPointer={false}
        intro={false}
        adaptive
        className="native-app-popup-glass"
      >
        <div className="native-app-popup-inner">
          <button
            type="button"
            className="native-app-popup-close"
            onClick={dismiss}
            aria-label="Dismiss native app notice"
          >
            ×
          </button>

          <div className="native-app-popup-body">
            <div className="native-app-popup-icon">
              <PlatformIcon id={recommended ? recommended.id : 'other'} size={20} />
            </div>
          <div className="native-app-popup-copy">
            <strong>
              {recommended
                ? `ValoTune for ${recommended.shortName} is live`
                : 'ValoTune native apps are live'}
            </strong>
            <p>
              Available for Android, Android TV, Android Auto, Windows, and Linux.
            </p>
          </div>
        </div>

        <div className="native-app-popup-actions">
          <a
            className="native-app-popup-cta"
            href={NATIVE_RELEASES_URL}
            target="_blank"
            rel="noreferrer"
            onClick={dismiss}
          >
            <span>GitHub Releases</span>
            <span aria-hidden="true">↗</span>
          </a>
            <button
              type="button"
              className="native-app-popup-link"
              onClick={() => {
                onOpenApps();
              }}
            >
              All apps
            </button>
          </div>
        </div>
      </GlassSurface>
    </aside>
  );
}
