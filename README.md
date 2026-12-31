<div align="center">

  <img src="https://raw.githubusercontent.com/Snapix/ValoTune/main/public/valotune-icon.svg" alt="ValoTune logo" width="140" />

  <h1>ValoTune</h1>
  <h3>Your music. Your flow.</h3>

  <p><strong>A cross-platform music player built around fast playback, synced word-by-word lyrics, and expressive Material 3 design.</strong></p>

  <p>
    <a href="https://github.com/Snapix/ValoTune/releases/tag/v1.5.0"><img src="https://img.shields.io/badge/DOWNLOAD-v1.5.0-6750A4?style=for-the-badge&logo=github&logoColor=white" alt="Download v1.5.0" /></a>
    <a href="https://valotune.vercel.app/"><img src="https://img.shields.io/badge/OPEN-Web_App-18181B?style=for-the-badge&logo=vercel&logoColor=white" alt="Open Web App" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Flutter-Material_3_Expressive-02569B?style=for-the-badge&logo=flutter&logoColor=white" alt="Flutter" />
    <img src="https://img.shields.io/badge/Android_%26_TV-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android & TV" />
    <img src="https://img.shields.io/badge/Windows-0078D6?style=for-the-badge&logo=windows&logoColor=white" alt="Windows" />
    <img src="https://img.shields.io/badge/Linux-AppImage-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Linux AppImage" />
  </p>

</div>

---

## Downloads (`v1.5.0`)

Grab the latest builds from the [v1.5.0 Release](https://github.com/Snapix/ValoTune/releases/tag/v1.5.0):

| Platform | File | Notes |
| --- | --- | --- |
| **Android & Google TV / Android TV** | `ValoTune-v1.5.0-universal.apk` | Universal APK (mobile, tablet, TV UI, Android Auto media UI) |
| **Windows (x64)** | `ValoTune-v1.5.0-windows-x64.zip` | Extract and run `valotune.exe` |
| **Linux (x86_64)** | `ValoTune-v1.5.0-x86_64.AppImage` | `chmod +x` and run directly |

> **Note:** Community builds are currently signed with the debug key on Android, unsigned on Windows, and accompanied by `SHA256SUMS.txt` on Linux/Android until production signing secrets are added.

---

## Highlights

- **Fast, resilient audio playback** — Hedged multi-client InnerTube resolution with Wave 1 fallback recovery, local disk caching, automatic retry before skipping, and top-result prefetching.
- **Multi-provider word-synced lyrics** — Parallel race across LiriQo, LRCLIB, BetterLyrics, YouTube Music, and Zarz-LRC with live one-line status logging, automatic deep search fallback, in-flight deduplication, and background word-sync upgrades.
- **Dual 3D lyrics modes** — Minimal pitch-black **Hollow** (3D Z-depth fly-through with word bloom glow) and **Board** (upright screen-facing words locked tightly to lyric timestamps), with neutral glass controls.
- **Material 3 Expressive UI & Liquid Glass Dock** — Dynamic poster-tinted theming or system/device theming, always-on ambient glow, blurred album-art player backdrop, smooth screen transitions, and an icon-only `GlassNavDock` with a spring-expanding draggable lens.
- **Cross-platform support** — Dedicated Android Mobile layout, 10-foot Android TV / Google TV D-pad interface, standard Android Auto media integration, Windows x64, and Linux AppImage.

---

## Technology

| Layer | Technology |
| --- | --- |
| Cross-platform app | Flutter (Dart), Material 3 Expressive (`feat/flutter-material3-expressive`) |
| Audio playback | `media_kit` (mpv), multi-client InnerTube, NewPipe / PoToken / YTExplode |
| Lyrics sources | LiriQo, LRCLIB, BetterLyrics (TTML), YouTube Music, Zarz-LRC |
| Web app & API server | React 18, TypeScript, Vite, Node.js, Express (`main`) |
| Local storage | `shared_preferences` + local disk audio cache |

---

## Important Notes

- Playback and search depend on YouTube Music availability and may be affected by regional or upstream service changes.
- Lyrics availability and word-level timing vary by track and provider.

<div align="center">

  <p>
    <a href="https://github.com/Snapix/ValoTune/releases/latest"><strong>Latest Release</strong></a> ·
    <a href="https://valotune.vercel.app/"><strong>Web App</strong></a> ·
    <a href="https://github.com/Snapix/ValoTune"><strong>Source Code</strong></a>
  </p>

  <sub>Built for people who love music. Improved one update at a time.</sub>

</div>
