import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANDROID_AUTO_INFO,
  NATIVE_DOWNLOADS,
  NATIVE_RELEASES_URL,
  detectClientPlatform,
  getOrderedDownloads,
  getRecommendedDownload,
} from './platformDetect';

test('contains exact official release URLs for all platforms', () => {
  const byId = Object.fromEntries(NATIVE_DOWNLOADS.map((d) => [d.id, d.url]));
  assert.equal(byId.android, 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-Android.apk');
  assert.equal(byId['android-tv'], 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-AndroidTV.apk');
  assert.equal(byId.windows, 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-windows-x64.zip');
  assert.equal(byId.linux, 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-x86_64.AppImage');
  assert.equal(NATIVE_RELEASES_URL, 'https://github.com/Snapix/ValoTune/releases');
  assert.equal(ANDROID_AUTO_INFO.url, byId.android);
  assert.match(ANDROID_AUTO_INFO.setupStep, /unknown apps/i);
});

test('detects Android TV and Google TV before generic Android', () => {
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 12; Google TV) AppleWebKit/537.36 Chrome/110.0 Safari/537.36' }),
    'android-tv',
  );
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 11; BRAVIA 4K UR3) AppleWebKit/537.36' }),
    'android-tv',
  );
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 9; AFTMM Build/NS6281) AppleWebKit/537.36' }),
    'android-tv',
  );
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 12; Android TV) AppleWebKit/537.36' }),
    'android-tv',
  );
});

test('detects Android phone/tablet cleanly', () => {
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36' }),
    'android',
  );
  assert.equal(
    detectClientPlatform({ uaDataPlatform: 'Android', userAgent: 'Mozilla/5.0 (Linux; Android 13)' }),
    'android',
  );
});

test('detects Windows and Linux desktops cleanly', () => {
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' }),
    'windows',
  );
  assert.equal(
    detectClientPlatform({ uaDataPlatform: 'Windows', userAgent: 'Mozilla/5.0' }),
    'windows',
  );
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' }),
    'linux',
  );
  assert.equal(
    detectClientPlatform({ uaDataPlatform: 'Linux', userAgent: 'Mozilla/5.0' }),
    'linux',
  );
});

test('returns other for macOS, iOS, and ChromeOS instead of misclassifying as Linux', () => {
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/605.1.15 Safari/605.1.15' }),
    'other',
  );
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15' }),
    'other',
  );
  assert.equal(
    detectClientPlatform({ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/124.0' }),
    'other',
  );
});

test('orders recommended download first and returns null for other', () => {
  const ordered = getOrderedDownloads('linux');
  assert.equal(ordered[0].id, 'linux');
  assert.equal(ordered.length, 4);
  assert.equal(getRecommendedDownload('windows')?.id, 'windows');
  assert.equal(getRecommendedDownload('android-tv')?.fileName, 'ValoTune-AndroidTV.apk');
  assert.equal(getRecommendedDownload('other'), null);
});
