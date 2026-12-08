 <div align="center">

<img src="public/valotune-icon.svg" alt="ValoTune icon" width="112" />

# ValoTune

**Your music. Your flow.**

A music discovery and playback app for the web, built with React and TypeScript. Find songs and artists, build a listening queue, and follow lyrics while you listen.

[![Live app](https://img.shields.io/badge/Live-ValoTune-222222?style=for-the-badge&logo=vercel&logoColor=white)](https://valotune.vercel.app/)
[![Android](https://img.shields.io/badge/Available%20for-Android-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/Snapix/ValoTune)
[![React](https://img.shields.io/badge/React-18-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)

<sub>Made with the help of AI — and a lot of music obsession. 😅</sub>

</div>

## Features

- Search for songs and artists, with search suggestions.
- Discover music through recommendations and curated home sections.
- Play tracks, manage the queue, and control playback.
- View lyrics in the fullscreen player, with lyric display options.
- Save liked songs, recent plays, and preferences in your browser.
- Adjust appearance, playback, lyrics, and accessibility settings.
- Use the responsive interface on desktop and mobile.

## Built with

- **Frontend:** React, TypeScript, Vite
- **Backend:** Node.js, Express
- **Music search:** `ytmusic-api`
- **Playback:** YouTube IFrame Player API
- **Lyrics:** LRCLIB and YouTube Music
- **Mobile support:** Capacitor

## Run locally

**Requirements:** Node.js 20 or later and npm.

1. Clone the repository:

   ```bash
   git clone https://github.com/Snapix/ValoTune.git
   cd ValoTune
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the development servers:

   ```bash
   npm run dev
   ```

Open [http://localhost:5173](http://localhost:5173). The development setup runs the Express API on port `3001` and proxies `/api` requests from Vite.

## Production

Build the frontend:

```bash
npm run build
```

Start the server:

```bash
npm start
```

The server serves the production build from `dist` and handles the API routes.

## Project notes

- Music search uses the community-maintained `ytmusic-api` package. Search may be temporarily unavailable if YouTube changes its endpoints.
- Playback uses the YouTube IFrame Player API. Track availability can vary by region and YouTube restrictions.
- Liked songs, listening history, and preferences are stored locally in the browser.

## Links

- **Web app:** [valotune.vercel.app](https://valotune.vercel.app/)
- **Source code:** [github.com/Snapix/ValoTune](https://github.com/Snapix/ValoTune)
