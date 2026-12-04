# ValoTune

A responsive music discovery and playback app built with React, TypeScript, Vite, Express, and YouTube Music search. Playback uses the official YouTube IFrame Player API.

## Development

```bash
npm install
npm run dev
```

Vite runs on http://localhost:5173 and proxies `/api` to the local API on port 3001.

## Production

```bash
npm run build
npm start
```

Liked songs, recently played tracks, and preferences are stored in the browser. Music search depends on the unofficial `ytmusic-api` package and can be temporarily unavailable if YouTube changes its endpoints.

## Changelog (fix pass)
- New home: AccordionGallery (trending/popular), DepthCarousel songs picker (drag only), drag-only shelves, PulseHeart likes. Requires `gsap` (`npm install`).
- Fixed swapped Library/Discover tabs, stray literal `\n` in the page, duplicated lyric text (missing `.sr-only`), LRCLIB CORS-breaking header, YouTube Music lyrics response shape, lyrics ignoring the native-app API base URL.
- Seek bar now commits on release (no more seek spam); fullscreen player rebuilt (no clipped content, side-by-side lyrics on desktop, Player/Lyrics tabs on mobile, back button closes it).
- Player height is measured live (`--player-h`) so toasts/content never collide with it; stylesheet consolidated.
