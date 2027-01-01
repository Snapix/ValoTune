import { SmartGlassLens, SmartGlassSurface } from './SmartGlass';

export interface FloatingNavItem {
  label: string;
}

interface FloatingNavDockProps {
  items: FloatingNavItem[];
  activeIndex: number;
  onChange: (index: number) => void;
  showLabels?: boolean;
  useWebGL?: boolean;
}

function DockIcon({ label }: { label: string }) {
  switch (label.toLowerCase()) {
    case 'home':
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5" />
        </svg>
      );
    case 'library':
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5V5a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1v14.5" />
          <path d="M10.5 19.5V5a1 1 0 0 1 1-1H14a1 1 0 0 1 1 1v14.5" />
          <path d="m17 6 3 13" />
          <path d="M3 19.5h18" />
        </svg>
      );
    case 'discover':
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'settings':
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      );
    case 'app':
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12" />
          <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
          <path d="M5 19h14" />
        </svg>
      );
    default:
      return null;
  }
}

export default function FloatingNavDock({
  items,
  activeIndex,
  onChange,
  showLabels = true,
  useWebGL = true,
}: FloatingNavDockProps) {
  const dockWidth = showLabels
    ? `min(${Math.max(320, items.length * 90 + 16)}px, calc(100vw - 24px))`
    : `min(${Math.max(240, items.length * 56 + 16)}px, calc(100vw - 24px))`;

  return (
    <div className="floating-nav-dock">
      <SmartGlassSurface
        webgl={useWebGL}
        className="floating-nav-glass"
        width={dockWidth}
        height={60}
        borderRadius={30}
        tint="auto"
        tintOpacity={0.62}
        frost={10}
        refraction={1}
        depth={20}
        zoom={1}
        dispersion={0.18}
        shine={1}
        lightAngle={0}
        shadow={0.55}
        saturation={1.08}
        brightness={1}
        elasticity={0.9}
        interactive
        adaptive
        followPointer={false}
        intro={false}
      >
        <nav className={`floating-nav-list${showLabels ? '' : ' icons-only'}`} aria-label="Main navigation">
          {items.map((item, i) => {
            const isActive = i === activeIndex;
            return (
              <button
                key={item.label}
                type="button"
                className={`floating-nav-btn${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                onClick={() => onChange(i)}
              >
                <DockIcon label={item.label} />
                {showLabels && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>
        <SmartGlassLens
          webgl={useWebGL}
          control="tabs"
          value={activeIndex}
          count={items.length}
          onChange={onChange}
        />
      </SmartGlassSurface>
    </div>
  );
}
