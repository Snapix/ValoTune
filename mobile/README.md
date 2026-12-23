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

1. Flutter searches through `/api/search`, which supplies track metadata and the YouTube video ID.
2. On Android, `ValoApi.resolveStream` calls the ArchiveTune-derived native resolver through a Flutter method channel. The native resolver uses its bundled youtubei.js runtime, QuickJS and OkHttp to obtain the direct audio URL and required request headers.
3. If the native resolver is unavailable or cannot resolve a track, ValoTune falls back to `/api/stream`. Other platforms use the API resolver directly.
4. The direct URL and headers are handed to the existing `just_audio` player, which uses ExoPlayer on Android. Local and downloaded files use the same player instance.

**Verification boundary:** the native resolver is now connected to the Flutter playback path and its Android build integration is checked in CI. A successful APK build does not by itself prove online playback on a physical device; end-to-end device playback still needs testing. YouTube may also change its player scripts or authentication requirements. This resolver is not an official YouTube API and is not affiliated with YouTube or Google.

## Android native resolver

The native Kotlin implementation and JavaScript runtime are extracted from `ValoTune-ArchiveTune-Android-source.zip` during the Android build. The checked-in integration script at `mobile/scripts/install_android_native_resolver.py` installs the method-channel bridge, adds the required QuickJS, OkHttp and coroutine dependencies, and sets the Android minimum SDK required by the resolver.

The build workflow installs Android API 37.0, verifies the native sources, runtime bundle, method channel and Gradle dependencies, then compiles and validates the APK. ArchiveTune-derived source files retain their GPL-3.0 notices; see `THIRD_PARTY_NOTICES.md` and `THIRD_PARTY_LICENSES/ArchiveTune-GPLv3.txt`.

## Linux desktop build

The Linux desktop target uses the MediaKit backend for just_audio and bundles the Linux media libraries. The Android-only ArchiveTune method channel is skipped on Linux; stream resolution uses the ValoTune API fallback.

A GitHub Actions workflow builds and validates an x86_64 AppImage:

- Open **Actions → Build ValoTune Linux AppImage → Run workflow** on `feat/flutter-material3-expressive`, or push a change under `mobile/`.
- Download the `valotune-linux-appimage` artifact from the completed run.
- Mark the AppImage executable and launch it:

```sh
chmod +x ValoTune-x86_64.AppImage
./ValoTune-x86_64.AppImage
```

The AppImage is intended for quick Linux desktop testing. It does not change or replace the Android APK workflow.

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

The Android GitHub Actions workflow checks the Node API dependencies, validates the generated native Android project, runs Dart analysis and tests, checks the APK archive/metadata, uploads it, and verifies the downloaded artifact checksum. The Linux workflow separately runs Dart analysis/tests, builds the desktop bundle, packages an AppImage and verifies its embedded files.

## Reference and implementation boundary

ArchiveTune's Android youtubei resolver and runtime are included in the checked-in reference archive and installed into the generated Android project at build time. ValoTune retains its Flutter UI, audio handler and API fallback. The derived Android source is distributed with the required GPL-3.0 notices and license.
