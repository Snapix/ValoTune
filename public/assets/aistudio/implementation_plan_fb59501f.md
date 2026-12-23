# ValoTune Material 3 Expressive Overhaul & Auto-DPI Plan

A complete visual and interaction upgrade bringing Material 3 Expressive dark-first tonal surfaces, full per-track dynamic color palettes, tactile spring controls, tighter Settings and modal polish, and automatic PC/mobile DPI scaling across ValoTune — while preserving every existing page layout, navigation order, and keeping the 3D Lyrics view completely untouched.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> The four choices below reflect your confirmed preferences and govern every styling and interaction decision in this update.

- **Confirmed — App-wide scope + tighter Settings & modals**: Material 3 Expressive tokens, tonal surfaces, spring buttons, wavy/pill sliders, switches, chips, and inverse snackbars apply across Home, Library, Discover, Settings, App Downloads, mini player, fullscreen player, onboarding, and modals (with cleaner, tighter Settings and modal presentation). Existing layouts, element order, and routing remain unchanged.
- **Confirmed — Full dynamic palette shift per track**: Whenever a song is active, the entire app seamlessly shifts its Material 3 tonal palette (surface steps, primary, primary container, secondary container, tertiary, outline) to match the playing track's deterministic color family. When nothing is playing, it falls back cleanly to the M3 Expressive lavender dark base (`#D0BCFF` primary on `#0E0D11` / `#141218` surfaces).
- **Confirmed — Automatic fluid DPI adjustment**: Viewport- and pixel-ratio-aware fluid scaling adjusts typography, spacing rhythm, card sizing, and artwork dimensions smoothly across high-DPI PC laptops (125%–200% scaling), fullscreen monitors (1080p–4K), and compact mobile devices without introducing collisions or shrinking touch targets below comfortable minimums.
- **Confirmed — Keep Light, Dark, and AMOLED options; leave 3D Lyrics untouched**: Theme switching continues to support Dark, Light, System, AMOLED Black, and High Contrast with properly paired M3 tonal tokens for each mode. The fullscreen 3D Lyrics stage and its dock remain completely unchanged.

---

## 1. Overview & Core Concept

- **What It Does**: Unifies ValoTune under one cohesive Material 3 Expressive design token system with dynamic per-track theming, tactile pill-to-squircle controls, thick expressive sliders (including a wavy animated scrubber), crisp switches and chips, tighter Settings/modal styling, and automatic fluid DPI adaptation across PC and mobile screens.
- **Who It Serves**: Daily listeners moving between fullscreen desktop browsers, high-DPI Windows/Linux/Mac laptops, and mobile phones who want fluid, glitch-free visuals without losing the familiar ValoTune structure.
- **Key Value**: Eliminates hardcoded color mismatches, overlapping header/player controls, and tight viewport clipping while giving every interaction springy, unmistakable tactile feedback.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **Default Launch (No Track Playing)**: Opens on the signature dark M3 Expressive lavender palette (`--m3-surface-dim` backdrop, stepped `--m3-surface-container*` tonal hierarchy, `#D0BCFF` hero accents).
2. **Track Starts Playing**: Smoothly transitions tonal surfaces, active navigation indicator, slider fills, hero buttons, selected filter chips, and fullscreen player card to the track's assigned dark (or light-paired) M3 Expressive palette.
3. **Browsing & Interacting**: Buttons morph from pills (`9999px`) to rounded squircles (`12px–16px`) on press/selection with a subtle radial ripple and spring curve. Settings switches smoothly expand their thumb and reveal a crisp checkmark.
4. **Seeking & Volume**: Mini player seek bar and fullscreen scrubber render thick pill tracks with a visible gap around a vertical pill thumb, subtle expansion while dragging, an end-stop dot, and smooth sine-wave motion during playback that flattens when paused.
5. **Switching Themes or Viewing Modals**: Light, Dark, System, AMOLED Black, and High Contrast modes each render matched surface-to-text contrast. Playlist picker and Settings views sit tightly within safe-area bounds with clear tonal separation and zero overlapping controls.

### Visual Identity & Theme
- **Aesthetic Direction**: Material 3 Expressive — dark-first tonal minimalism with playful spring geometry and zero neon glows or heavy drop shadows.
- **Color Palette & Dual-Theme Parity**:
  - **Base Dark Tokens**: `--m3-surface-dim` (`#0E0D11`), `--m3-surface` (`#141218`), `--m3-surface-container-lowest` (`#0F0D13`), `--m3-surface-container-low` (`#1D1B20`), `--m3-surface-container` (`#211F26`), `--m3-surface-container-high` (`#2B2930`), `--m3-surface-container-highest` (`#36343B`), `--m3-primary` (`#D0BCFF`), `--m3-on-primary` (`#381E72`), `--m3-primary-container` (`#4F378B`), `--m3-on-primary-container` (`#EADDFF`), `--m3-secondary-container` (`#4A4458`), `--m3-tertiary` (`#EFB8C8`), `--m3-inverse-surface` / `--m3-inverse-on-surface` for toasts.
  - **Dynamic Track Palettes**: All 6 curated tonal palettes (`plum`, `terracotta`, `sage`, `cobalt`, `amber`, `rose`) now drive the *entire* app when a track is playing — plus matching high-contrast **Light mode** tonal variants so text never becomes unreadable on light surfaces, and true-black **AMOLED** surface overrides on dark mode.
  - **Legacy Token Aliasing**: Existing semantic variables (`--bg`, `--panel`, `--panel2`, `--surface`, `--ink`, `--muted`, `--line`, `--line-strong`, `--accent`) map directly onto `--m3-*` tokens so every existing view transitions cleanly without structural rewrites.
- **Typography & Hierarchy**:
  - Display: `Plus Jakarta Sans` (paired with `Bricolage Grotesque` for track hero titles in fullscreen), tight tracking (`-0.02em` to `-0.03em`), balanced headlines.
  - Body & UI: Existing clean sans stack with tabular numerals (`tabular-nums`) for all durations, offsets, counts, and percentages.
  - Fluid Auto-DPI Scale: Clamped root sizing and density custom properties keep text readable on both high-DPI scaled laptops (125%–200%) and compact 320–430px phones while keeping comfortable line lengths.
- **Surface Separation & Restraint**: Tonal elevation (stepped container brightness + subtle `--m3-outline-variant` hairlines) replaces heavy shadows and large blur glows across cards, top bar, mini player, Settings panels, and modals. Inline crisp SVGs everywhere; no emojis added as UI icons.

### Interactive Feedback, Motion & Collision Fixes
- **Expressive Motion Curves**:
  - `--m3-spring-fast` (`cubic-bezier(0.34, 1.56, 0.64, 1)`) for press, toggles, ripples, and icon pops.
  - `--m3-spring-default` (`cubic-bezier(0.22, 1.28, 0.36, 1)`) for pill-to-squircle morphs and cards.
  - `--m3-spring-spatial` (`cubic-bezier(0.18, 1.15, 0.28, 1)`) for drawer/panel transitions and modals.
  - `--m3-ease-effects` (`cubic-bezier(0.2, 0, 0, 1)`) for tonal color and opacity fades.
  - Respects both `prefers-reduced-motion` and the in-app **Reduce animations** toggle.
- **Targeted UI Glitch & Collision Fixes**:
  - **Top bar responsive wrap**: Align breakpoints cleanly across 320px–600px, 601px–860px, and desktop so the brand wordmark, navigation pill bar, and Buddy toggle never overlap or crowd each other. Fix active nav pill text contrast to use `--m3-on-primary` instead of hardcoded white.
  - **Fullscreen PC & high-DPI laptop fit**: Use dynamic viewport height (`100dvh`), responsive artwork sizing, and proportional spacing so the Material Player card and Lyrics column always fit inside 1280×720, 1366×768, 1536×864 (125% DPI), 1440×900, and 4K viewports without clipping or awkward scrolling.
  - **Mobile fullscreen & toast clearance**: Ensure `.m3p-shell`, safe-area insets, snackbar positioning, and bottom mini player heights never collide on 360×640, 390×844, or 430×932 viewports. Guarantee minimum 44px touch targets on mobile.
  - **Tighter Settings & Modal polish**: Tighten vertical rhythm in Settings rows, give the category rail and detail panel clear tonal surfaces, and polish the Playlist Picker modal with clean spacing, backdrop scrim, and scroll containment.

---

## 3. Key Product Decisions & Trade-Offs

- **Global M3 Token Layer + Alias Mapping vs. Rewriting Views**
  - *Chosen Approach*: Load a dedicated M3 Expressive token layer and expressive interaction styles globally, then alias legacy CSS variables onto `--m3-*`.
  - *Why*: Guarantees zero layout changes across all existing pages while giving every view, modal, and theme mode complete tonal consistency.
  - *Alternatives Considered*: Rebuilding every page with new wrapper components — passed over because it risks breaking existing layout geometry, scroll dragging, and drag-and-drop/onboarding behavior.
- **Automatic Dynamic Palette Shift via Root CSS Variables**
  - *Chosen Approach*: Derive the active track's dark *or* light M3 tonal palette deterministically from the playing song and apply those variables at the document root (with smooth color transitions).
  - *Why*: Delivers a cohesive full-app shift without prop-drilling or rewriting state/audio logic, while preserving Light, Dark, AMOLED, and High Contrast readability.
  - *Alternatives Considered*: Keeping track colors trapped inside the fullscreen player — rejected based on your preference for a full dynamic palette shift across the entire app.
- **CSS-Driven Auto-DPI & Fluid Viewport Scaling**
  - *Chosen Approach*: Combine a lightweight device-pixel-ratio / viewport detector (setting responsive scaling tokens) with CSS `clamp()` rules tied to `vw`, `dvh`, and media queries for high-DPI/compact viewports — never using brittle CSS `zoom`.
  - *Why*: Keeps hitboxes, sliders, tooltips, and pointer coordinates (`getBoundingClientRect`) 100% accurate across PC fullscreen, high-DPI laptops, and mobile screens.
  - *Alternatives Considered*: Applying CSS `zoom` or `transform: scale()` on the root — avoided because it breaks pointer drag math for sliders, carousels, and fixed overlays.
- **Preserving 3D Lyrics As-Is**
  - *Chosen Approach*: Do not touch the 3D Lyrics rendering engine, timing logic, header, or bottom dock.
  - *Why*: Directly respects your confirmed preference and avoids regressions in the tuned 3D transition timing.

---

## 4. Technical Architecture & Data Strategy

```text
┌────────────────────────────────────────────────────────────────────┐
│  Root Theme & Auto-DPI Layer                                       │
│  • Base M3 Expressive dark/light/AMOLED/high-contrast tokens       │
│  • Expressive spring curves, shape tokens, ripple & control styles │
│  • Dynamic track palette sync (playing song -> root --m3-* vars)   │
│  • Fluid Auto-DPI observer (viewport + DPR -> scale/density vars)  │
└───────────────────────────────┬────────────────────────────────────┘
                                │ CSS Custom Properties (no layout rewrite)
        ┌───────────────────────┼───────────────────────┐
        ▼                       ▼                       ▼
┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
│  App Shell       │   │  Views & Modals  │   │  Fullscreen      │
│  • Top Bar + Nav │   │  • Home          │   │  • M3 Player     │
│  • Mini Player   │   │  • Library       │   │  • Lyrics Panel  │
│  • Inverse Toast │   │  • Discover      │   │  • Playlist      │
│  • Onboarding    │   │  • Settings      │   │    Picker Modal  │
│                  │   │  • App Downloads │   │  • 3D Lyrics     │
│                  │   │                  │   │    (untouched)   │
└────────┬─────────┘   └────────┬─────────┘   └────────┬─────────┘
         └──────────────────────┼──────────────────────┘
                                ▼
┌────────────────────────────────────────────────────────────────────┐
│  Reusable Expressive Controls (Pure styling + micro-interactions)  │
│  • Global pointer ripple delegation for M3 pill/squircle buttons   │
│  • Upgraded thick pill Slider (wavy active track for playback)     │
│  • Upgraded Switch (52×32 track, morphing thumb + SVG checkmark)   │
│  • Upgraded Filter Chips, Select Inputs & Active Nav Indicator     │
└────────────────────────────────────────────────────────────────────┘
```

### Data Model & State
- No changes to storage schemas, playback logic, queue handling, lyrics fetching, or backend routes.
- Active track identity (`videoId`) remains the sole input to the deterministic palette selector; existing theme preferences (`dark`, `light`, `system`, `amoledBlack`, `highContrast`, `reduceMotion`, `ambientBackground`) remain stored in local preferences exactly as before.

### Interactive Component & State Mapping
- **Track Change → Palette Shift**: Updating the current song updates the root `--m3-*` palette variables (adapting automatically to dark vs. light mode and AMOLED black surface overrides) so every visible surface, button, slider, nav pill, and modal transitions smoothly.
- **Window Resize / DPI Change → Fluid Scaling**: A lightweight listener computes safe viewport/density scaling variables (using `visualViewport` / `window.innerWidth` / `window.innerHeight` / `devicePixelRatio`) and updates root tokens cleanly on resize or monitor move.
- **Button Press → Ripple + Shape Morph**: A lightweight delegated pointer listener spawns a temporary compositor-only radial ripple on interactive M3 buttons without modifying individual view event handlers or breaking React click events.
- **Slider Drag / Playing State → Thick Pill + Wavy Scrubber**: Mini player seek bar receives the current playing state so its active pill track animates smoothly while playing and flattens when paused, while keeping exact slider width, `commitOnEnd` seek semantics, keyboard Arrow support, and drag precision.
- **Switch / Chip / Tab Toggle → Spring Morph**: Existing Settings toggles, Discover/Library filter tabs, genre chips, and modal actions retain their exact handlers and ARIA roles while gaining M3 Expressive shape morphing, checkmark indicators, and tonal active states.

### Verification Plan
- Unit tests covering both dark and light dynamic palette generation (ensuring readable foreground/background contrast pairs) and clamped auto-DPI scale computation across mobile, laptop high-DPI, and 4K viewports.
- Full TypeScript & Vite production build check.
- Real-browser visual inspection across key viewports (`1920×1080`, `1440×900`, `1280×720` high-DPI laptop, `768×1024`, `540×900` narrow wrap check, `390×844` mobile, and `360×640` compact mobile) in both Dark/AMOLED and Light modes, verifying Home, Discover, Library, Settings, Playlist Picker modal, Mini Player, and Fullscreen Player for zero collisions, clipping, overflow, or contrast issues.
