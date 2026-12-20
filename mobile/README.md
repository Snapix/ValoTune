# ValoTune Flutter

The Flutter application lives in `mobile/`. It uses the ValoTune API for discovery and lyrics, and a persistent audio handler for playback.

## Implemented in this branch

- Material 3 adaptive dark/light interface with Home, Search, Library and Settings.
- Song search and recommendation shelves from the ValoTune API.
- Native audio playback using `just_audio` (Android uses ExoPlayer/Media3).
- `audio_service` background service for the media notification, lock-screen controls and headset/media buttons.
- Queue, previous/next, seek, shuffle, repeat and a sleep timer.
- Liked songs, listening history, playlists and queue persistence using local preferences.
- Add/remove songs in playlists and delete playlists.
- Offline downloads of resolved online tracks, plus importing local audio files.
- Zarz and LiriQo lyrics selection; timestamped LRC lines follow the player clock.
- Persistent mini-player and full player backed by the same audio handler.
- Artwork loading placeholders and error states.

## Playback path

1. The Flutter client searches through `/api/search`, which supplies track metadata and the YouTube video ID.
2. Before online playback, the app calls `/api/stream`.
3. The server uses YouTube.js / InnerTube to request and decipher an audio-only format, then returns a short-lived Google Video URL.
4. The Android player streams the resolved URL through ExoPlayer. Local and downloaded files use the same player instance.

**Known limitation:** the server-side InnerTube route is currently experimental and is not yet a verified online playback source. The preview deployment was tested against multiple public video IDs and returned HTTP 502 because the upstream responses did not include a usable decipherable audio URL. ArchiveTune handles additional device-bound playback authentication and proof-of-origin tokens; this server-side prototype does not. Therefore, online YouTube playback must be treated as unavailable/unverified until a supported resolver is implemented and tested end-to-end. Local imported audio and downloaded files use the same ExoPlayer-backed player. This resolver is not an official YouTube API and is not affiliated with YouTube.

## Android online audio resolution

On Android, online tracks are resolved first by the ArchiveTune-derived
youtubei implementation included in `ValoTune-ArchiveTune-Android-source.zip`.
The build workflow extracts its Kotlin and JavaScript runtime sources, installs
the method-channel bridge, and adds the QuickJS, OkHttp, and coroutine runtime
dependencies to the generated Android project. The resolved direct audio URL
and required request headers are then passed to the Media3/ExoPlayer-backed
`just_audio` player. If the native resolver is unavailable, the app falls back
to the ValoTune `/api/stream` endpoint.

The resolver uses YouTube InnerTube/player-script behavior and is not an
official YouTube API. Availability can still change when YouTube changes its
player or authentication requirements. ArchiveTune-derived files retain their
GPL-3.0 notices; see the repository's `THIRD_PARTY_NOTICES.md`.

## Android background service

The CI workflow generates the Android platform project and injects the required `audio_service` foreground-service and media-button declarations into `AndroidManifest.xml`. The app requires Android's media playback foreground-service permission. Notifications may also require the user to grant notification permission on Android 13 and later.

## Build and validation

From `mobile/`:

```sh
flutter pub get
flutter analyze
flutter test
flutter build apk --debug --dart-define=VALOTUNE_API=https://valotune.vercel.app
```

The GitHub Actions workflow also checks the Node API dependencies and stream-resolver exports, validates the generated APK as a ZIP/APK, and verifies the downloaded artifact checksum.

## Reference and implementation boundary

ArchiveTune was used as an architectural and UI reference for stream resolution, persistent playback, queue/media-session behavior and settings organization. Its source files were not copied into ValoTune. The Flutter playback integration is implemented independently with Flutter plugins and the existing ValoTune API.
