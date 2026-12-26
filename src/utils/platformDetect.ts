export type DetectedPlatformId = 'android' | 'android-tv' | 'windows' | 'linux' | 'other';

export const NATIVE_RELEASES_URL = 'https://github.com/Snapix/ValoTune/releases';
export const NATIVE_APP_PROMPT_STORAGE_KEY = 'vt:native-app-prompt-dismissed-v1';

export interface NativeDownloadItem {
  id: Exclude<DetectedPlatformId, 'other'>;
  platformTag: string;
  title: string;
  shortName: string;
  description: string;
  formatLabel: string;
  note: string;
  actionLabel: string;
  fileName: string;
  url: string;
}

export const NATIVE_DOWNLOADS: readonly NativeDownloadItem[] = [
  {
    id: 'android',
    platformTag: 'ANDROID',
    title: 'ValoTune for Android',
    shortName: 'Android',
    description: 'Smooth native playback, background audio, and full synced lyrics — with Android Auto preinstalled.',
    formatLabel: 'APK · Direct download',
    note: 'Includes Android Auto support right out of the box. Allow installing unknown apps if prompted.',
    actionLabel: 'Download APK',
    fileName: 'ValoTune-Android.apk',
    url: 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-Android.apk',
  },
  {
    id: 'android-tv',
    platformTag: 'ANDROID TV · GOOGLE TV',
    title: 'ValoTune for TV',
    shortName: 'Android TV',
    description: 'Built for the big screen with remote-friendly navigation and couch-ready 3D lyrics.',
    formatLabel: 'APK · TV build',
    note: 'Works on Android TV and Google TV devices. Sideload via your file manager or Downloader app.',
    actionLabel: 'Download TV APK',
    fileName: 'ValoTune-AndroidTV.apk',
    url: 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-AndroidTV.apk',
  },
  {
    id: 'windows',
    platformTag: 'WINDOWS',
    title: 'ValoTune for Windows',
    shortName: 'Windows',
    description: 'Dedicated desktop performance with snappy controls, media keys, and crisp lyrics on your PC.',
    formatLabel: 'ZIP · Windows x64',
    note: 'Extract the archive and run the ValoTune executable — no complex setup needed.',
    actionLabel: 'Download for Windows',
    fileName: 'ValoTune-windows-x64.zip',
    url: 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-windows-x64.zip',
  },
  {
    id: 'linux',
    platformTag: 'LINUX',
    title: 'ValoTune for Linux',
    shortName: 'Linux',
    description: 'A portable native desktop app that runs seamlessly across modern Linux distributions.',
    formatLabel: 'AppImage · x86_64',
    note: 'Mark the file as executable (chmod +x) and launch directly.',
    actionLabel: 'Download AppImage',
    fileName: 'ValoTune-x86_64.AppImage',
    url: 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-x86_64.AppImage',
  },
] as const;

export const ANDROID_AUTO_INFO = {
  platformTag: 'ANDROID AUTO',
  title: 'Preinstalled with the Android app',
  description:
    'Android Auto comes bundled inside the ValoTune Android APK — no separate download needed.',
  setupStep:
    'To see ValoTune in your car, open Android Auto settings on your phone and enable Unknown apps (under Developer settings).',
  actionLabel: 'Get Android APK',
  url: 'https://github.com/Snapix/ValoTune/releases/download/Flutter/ValoTune-Android.apk',
} as const;

export interface PlatformDetectInput {
  userAgent?: string;
  platform?: string;
  uaDataPlatform?: string;
}

const TV_UA_PATTERN =
  /\b(android\s*tv|google\s*tv|smart-?tv|aft[a-z0-9]+|bravia|shield\s*android\s*tv|mitv|mibox|chromecast|crkey|leanback|nvidia\s*shield|googletv)\b/i;

export function detectClientPlatform(input?: PlatformDetectInput): DetectedPlatformId {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const navUaData = nav as (Navigator & { userAgentData?: { platform?: string } }) | undefined;

  const ua = (input?.userAgent ?? nav?.userAgent ?? '').trim();
  const legacyPlatform = (input?.platform ?? nav?.platform ?? '').trim();
  const uaDataPlatform = (input?.uaDataPlatform ?? navUaData?.userAgentData?.platform ?? '').trim();

  const lowerUa = ua.toLowerCase();
  const lowerLegacy = legacyPlatform.toLowerCase();
  const lowerUaData = uaDataPlatform.toLowerCase();

  // Check TV cues first (many Android TV / Google TV browsers also include "Android" in UA)
  if (
    TV_UA_PATTERN.test(ua) ||
    (lowerUa.includes('android') && /\btv\b/i.test(ua))
  ) {
    return 'android-tv';
  }

  // Android phones & tablets
  if (lowerUaData === 'android' || lowerUa.includes('android')) {
    return 'android';
  }

  // Windows
  if (
    lowerUaData === 'windows' ||
    lowerUa.includes('windows') ||
    lowerLegacy.startsWith('win')
  ) {
    return 'windows';
  }

  // Exclude ChromeOS, macOS, iOS from Linux fallback
  const isChromeOs = lowerUaData.includes('chrome os') || lowerUa.includes('cros');
  const isAppleMobile =
    lowerUaData === 'ios' ||
    /\b(iphone|ipad|ipod)\b/i.test(ua);
  const isMac =
    lowerUaData === 'macos' ||
    lowerLegacy.startsWith('mac') ||
    lowerUa.includes('macintosh');

  if (isChromeOs || isAppleMobile || isMac) {
    return 'other';
  }

  // Linux desktop
  if (
    lowerUaData === 'linux' ||
    lowerUa.includes('linux') ||
    lowerLegacy.includes('linux') ||
    /\b(x11|wayland|ubuntu|fedora|arch)\b/i.test(ua)
  ) {
    return 'linux';
  }

  return 'other';
}

export function getDownloadById(id: Exclude<DetectedPlatformId, 'other'>): NativeDownloadItem {
  return NATIVE_DOWNLOADS.find((item) => item.id === id) || NATIVE_DOWNLOADS[0];
}

export function getRecommendedDownload(platformId: DetectedPlatformId): NativeDownloadItem | null {
  if (platformId === 'other') return null;
  return NATIVE_DOWNLOADS.find((item) => item.id === platformId) || null;
}

export function getOrderedDownloads(platformId: DetectedPlatformId): NativeDownloadItem[] {
  if (platformId === 'other') return [...NATIVE_DOWNLOADS];
  const recommended = NATIVE_DOWNLOADS.filter((item) => item.id === platformId);
  const rest = NATIVE_DOWNLOADS.filter((item) => item.id !== platformId);
  return [...recommended, ...rest];
}
