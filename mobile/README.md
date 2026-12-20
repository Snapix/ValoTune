# ValoTune Flutter

Native Android workspace using Flutter and Material 3.

## First milestone
- Material 3 dark interface and bottom navigation.
- ValoTune API integration for recommendations, search, and Zarz lyrics.
- Local liked songs and recently played history.
- Embedded YouTube playback surface.
- GitHub Actions analysis and debug APK artifact workflow.

API defaults to `https://valotune.vercel.app`; override with `--dart-define=VALOTUNE_API=https://your-api.example`.

Build from this directory with `flutter pub get`, `flutter analyze`, and `flutter build apk --debug`.

This is the first native port milestone, not full web feature parity. Playlist CRUD, queue management, background playback/media notifications, downloads, device sync, and the advanced synchronized/3D lyrics player remain to be ported.
