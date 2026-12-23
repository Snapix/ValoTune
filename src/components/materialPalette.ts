export type MaterialPaletteId = 'lavender' | 'plum' | 'terracotta' | 'sage' | 'cobalt' | 'amber' | 'rose';
export type MaterialArtType =
  | 'plum-orbit'
  | 'terracotta-dunes'
  | 'sage-botanical'
  | 'cobalt-prism'
  | 'amber-sun'
  | 'rose-bloom';

export interface MaterialPalette {
  id: MaterialPaletteId;
  artType: MaterialArtType;
  bg: string;
  surface: string;
  surfaceLowest: string;
  surfaceLow: string;
  card: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
}

/** Default M3 Expressive dark lavender base palette (when no track is active). */
export const DEFAULT_DARK_PALETTE: MaterialPalette = {
  id: 'lavender',
  artType: 'plum-orbit',
  bg: '#0E0D11',
  surface: '#141218',
  surfaceLowest: '#0F0D13',
  surfaceLow: '#1D1B20',
  card: '#211F26',
  surfaceContainer: '#211F26',
  surfaceContainerHigh: '#2B2930',
  surfaceContainerHighest: '#36343B',
  primary: '#D0BCFF',
  onPrimary: '#381E72',
  primaryContainer: '#4F378B',
  onPrimaryContainer: '#EADDFF',
  secondary: '#CCC2DC',
  onSecondary: '#332D41',
  secondaryContainer: '#4A4458',
  onSecondaryContainer: '#E8DEF8',
  tertiary: '#EFB8C8',
  onTertiary: '#492532',
  tertiaryContainer: '#633B48',
  onTertiaryContainer: '#FFD8E4',
  onSurface: '#E6E0E9',
  onSurfaceVariant: '#CAC4D0',
  outline: '#938F99',
  outlineVariant: '#49454F',
  inverseSurface: '#E6E0E9',
  inverseOnSurface: '#322F35',
};

/** Default M3 Expressive light lavender base palette. */
export const DEFAULT_LIGHT_PALETTE: MaterialPalette = {
  id: 'lavender',
  artType: 'plum-orbit',
  bg: '#F2EFF6',
  surface: '#FEF7FF',
  surfaceLowest: '#FFFFFF',
  surfaceLow: '#F7F2FA',
  card: '#F3EDF7',
  surfaceContainer: '#F3EDF7',
  surfaceContainerHigh: '#ECE6F0',
  surfaceContainerHighest: '#E6E0E9',
  primary: '#6750A4',
  onPrimary: '#FFFFFF',
  primaryContainer: '#EADDFF',
  onPrimaryContainer: '#21005D',
  secondary: '#625B71',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#E8DEF8',
  onSecondaryContainer: '#1D192B',
  tertiary: '#7D5260',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#FFD8E4',
  onTertiaryContainer: '#31111D',
  onSurface: '#1D1B20',
  onSurfaceVariant: '#49454F',
  outline: '#79747E',
  outlineVariant: '#CAC4D0',
  inverseSurface: '#322F35',
  inverseOnSurface: '#F5EFF7',
};

/**
 * Strictly dark Material 3 Expressive dynamic tonal palettes.
 * Deep dark M3 surface tones subtly tinted per track.
 */
export const DARK_PALETTES: Record<Exclude<MaterialPaletteId, 'lavender'>, MaterialPalette> = {
  plum: {
    id: 'plum',
    artType: 'plum-orbit',
    bg: '#100D12',
    surface: '#161218',
    surfaceLowest: '#0D0A0F',
    surfaceLow: '#1B161E',
    card: '#1F1922',
    surfaceContainer: '#241E28',
    surfaceContainerHigh: '#2E2633',
    surfaceContainerHighest: '#39303F',
    primary: '#F6A8F0',
    onPrimary: '#4D0E4D',
    primaryContainer: '#692569',
    onPrimaryContainer: '#FFD6F9',
    secondary: '#D8BFD8',
    onSecondary: '#3C273F',
    secondaryContainer: '#463149',
    onSecondaryContainer: '#F3DCF5',
    tertiary: '#FFB1C1',
    onTertiary: '#541D2A',
    tertiaryContainer: '#6F3340',
    onTertiaryContainer: '#FFD9E0',
    onSurface: '#F3E9F4',
    onSurfaceVariant: '#C7B8CB',
    outline: '#948599',
    outlineVariant: '#4B3E4F',
    inverseSurface: '#F3E9F4',
    inverseOnSurface: '#322B35',
  },
  terracotta: {
    id: 'terracotta',
    artType: 'terracotta-dunes',
    bg: '#120E0D',
    surface: '#181311',
    surfaceLowest: '#0F0B0A',
    surfaceLow: '#1D1715',
    card: '#211A18',
    surfaceContainer: '#271F1C',
    surfaceContainerHigh: '#322824',
    surfaceContainerHighest: '#3D312C',
    primary: '#FFB59E',
    onPrimary: '#5D1903',
    primaryContainer: '#832F12',
    onPrimaryContainer: '#FFDBD0',
    secondary: '#E3C0B4',
    onSecondary: '#422B22',
    secondaryContainer: '#4B332A',
    onSecondaryContainer: '#F8DDD4',
    tertiary: '#F2C04A',
    onTertiary: '#412D00',
    tertiaryContainer: '#5E4200',
    onTertiaryContainer: '#FFE099',
    onSurface: '#F5EAE7',
    onSurfaceVariant: '#CCB9B2',
    outline: '#988680',
    outlineVariant: '#4E3F3A',
    inverseSurface: '#F5EAE7',
    inverseOnSurface: '#352D2B',
  },
  sage: {
    id: 'sage',
    artType: 'sage-botanical',
    bg: '#0D110E',
    surface: '#121713',
    surfaceLowest: '#0A0E0B',
    surfaceLow: '#161C17',
    card: '#1A211B',
    surfaceContainer: '#1F2620',
    surfaceContainerHigh: '#28312A',
    surfaceContainerHighest: '#323D34',
    primary: '#9BD7A8',
    onPrimary: '#03381B',
    primaryContainer: '#1B502D',
    onPrimaryContainer: '#B7F4C3',
    secondary: '#B8CCB9',
    onSecondary: '#243526',
    secondaryContainer: '#2F4031',
    onSecondaryContainer: '#D6EAD8',
    tertiary: '#9FCEDB',
    onTertiary: '#053540',
    tertiaryContainer: '#214D58',
    onTertiaryContainer: '#BFEAF7',
    onSurface: '#EBF0EB',
    onSurfaceVariant: '#BAC7BB',
    outline: '#869387',
    outlineVariant: '#3F4C41',
    inverseSurface: '#EBF0EB',
    inverseOnSurface: '#2C332D',
  },
  cobalt: {
    id: 'cobalt',
    artType: 'cobalt-prism',
    bg: '#0D0F15',
    surface: '#12151E',
    surfaceLowest: '#0A0C12',
    surfaceLow: '#161923',
    card: '#1B1F2B',
    surfaceContainer: '#1F2330',
    surfaceContainerHigh: '#292E3E',
    surfaceContainerHighest: '#343A4D',
    primary: '#B4C4FF',
    onPrimary: '#05277E',
    primaryContainer: '#173BB0',
    onPrimaryContainer: '#DCE1FF',
    secondary: '#C0C5DD',
    onSecondary: '#293044',
    secondaryContainer: '#333A52',
    onSecondaryContainer: '#DFE3F8',
    tertiary: '#DFB6FF',
    onTertiary: '#411863',
    tertiaryContainer: '#5A307B',
    onTertiaryContainer: '#F2DCFF',
    onSurface: '#ECEEF8',
    onSurfaceVariant: '#BAC0D6',
    outline: '#858BA3',
    outlineVariant: '#41475E',
    inverseSurface: '#ECEEF8',
    inverseOnSurface: '#2D303A',
  },
  amber: {
    id: 'amber',
    artType: 'amber-sun',
    bg: '#120F0B',
    surface: '#17130E',
    surfaceLowest: '#0E0C08',
    surfaceLow: '#1D1812',
    card: '#221C15',
    surfaceContainer: '#272119',
    surfaceContainerHigh: '#332B20',
    surfaceContainerHighest: '#3E3528',
    primary: '#FFB95C',
    onPrimary: '#482B00',
    primaryContainer: '#674000',
    onPrimaryContainer: '#FFDDB3',
    secondary: '#DAC4A8',
    onSecondary: '#3C2E1B',
    secondaryContainer: '#493B27',
    onSecondaryContainer: '#F6E1C6',
    tertiary: '#C5CE88',
    onTertiary: '#2F3402',
    tertiaryContainer: '#454B16',
    onTertiaryContainer: '#E1EA9F',
    onSurface: '#F4EDE4',
    onSurfaceVariant: '#CCBEAC',
    outline: '#978A79',
    outlineVariant: '#4D4234',
    inverseSurface: '#F4EDE4',
    inverseOnSurface: '#342F28',
  },
  rose: {
    id: 'rose',
    artType: 'rose-bloom',
    bg: '#120D0F',
    surface: '#181214',
    surfaceLowest: '#0E0A0C',
    surfaceLow: '#1D1518',
    card: '#22191C',
    surfaceContainer: '#271D21',
    surfaceContainerHigh: '#33262B',
    surfaceContainerHighest: '#3E2F35',
    primary: '#FFB1C6',
    onPrimary: '#63022B',
    primaryContainer: '#891944',
    onPrimaryContainer: '#FFD9E2',
    secondary: '#E1BEC7',
    onSecondary: '#412A31',
    secondaryContainer: '#4B323A',
    onSecondaryContainer: '#FADDE4',
    tertiary: '#F0BC99',
    onTertiary: '#492910',
    tertiaryContainer: '#643F24',
    onTertiaryContainer: '#FFDCBF',
    onSurface: '#F5E9EC',
    onSurfaceVariant: '#CCB9BE',
    outline: '#97858A',
    outlineVariant: '#4F3E43',
    inverseSurface: '#F5E9EC',
    inverseOnSurface: '#352C2F',
  },
};

/**
 * Paired Light Material 3 Expressive dynamic tonal palettes for full-app theme parity.
 */
export const LIGHT_PALETTES: Record<Exclude<MaterialPaletteId, 'lavender'>, MaterialPalette> = {
  plum: {
    id: 'plum',
    artType: 'plum-orbit',
    bg: '#F4EEF6',
    surface: '#FCF6FE',
    surfaceLowest: '#FFFFFF',
    surfaceLow: '#F8F1FA',
    card: '#F2EAF5',
    surfaceContainer: '#F2EAF5',
    surfaceContainerHigh: '#ECE2EF',
    surfaceContainerHighest: '#E5DAE9',
    primary: '#8A308A',
    onPrimary: '#FFFFFF',
    primaryContainer: '#FFD6F9',
    onPrimaryContainer: '#360036',
    secondary: '#6B566E',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#F3DCF5',
    onSecondaryContainer: '#251428',
    tertiary: '#854A59',
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#FFD9E0',
    onTertiaryContainer: '#360C18',
    onSurface: '#1F1A21',
    onSurfaceVariant: '#4E4351',
    outline: '#7F7382',
    outlineVariant: '#CFC2D2',
    inverseSurface: '#342E36',
    inverseOnSurface: '#F7EEF8',
  },
  terracotta: {
    id: 'terracotta',
    artType: 'terracotta-dunes',
    bg: '#F7F0ED',
    surface: '#FFF8F6',
    surfaceLowest: '#FFFFFF',
    surfaceLow: '#FAF2EF',
    card: '#F5EBE7',
    surfaceContainer: '#F5EBE7',
    surfaceContainerHigh: '#EFE3DF',
    surfaceContainerHighest: '#E9DCD7',
    primary: '#A33E1A',
    onPrimary: '#FFFFFF',
    primaryContainer: '#FFDBD0',
    onPrimaryContainer: '#390C00',
    secondary: '#76574C',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#F8DDD4',
    onSecondaryContainer: '#2B160E',
    tertiary: '#745B00',
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#FFE099',
    onTertiaryContainer: '#241A00',
    onSurface: '#221A17',
    onSurfaceVariant: '#53433E',
    outline: '#85736C',
    outlineVariant: '#D8C2BA',
    inverseSurface: '#382E2B',
    inverseOnSurface: '#FDEEE9',
  },
  sage: {
    id: 'sage',
    artType: 'sage-botanical',
    bg: '#EEF3EE',
    surface: '#F6FBF6',
    surfaceLowest: '#FFFFFF',
    surfaceLow: '#F1F6F1',
    card: '#EBF1EB',
    surfaceContainer: '#EBF1EB',
    surfaceContainerHigh: '#E4ECE4',
    surfaceContainerHighest: '#DDE5DD',
    primary: '#2B6B40',
    onPrimary: '#FFFFFF',
    primaryContainer: '#B7F4C3',
    onPrimaryContainer: '#00210D',
    secondary: '#4D6350',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#D6EAD8',
    onSecondaryContainer: '#0C1F10',
    tertiary: '#396571',
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#BFEAF7',
    onTertiaryContainer: '#001F27',
    onSurface: '#181D18',
    onSurfaceVariant: '#424942',
    outline: '#727972',
    outlineVariant: '#C1C9C1',
    inverseSurface: '#2D322D',
    inverseOnSurface: '#EEF3EE',
  },
  cobalt: {
    id: 'cobalt',
    artType: 'cobalt-prism',
    bg: '#EEF0F8',
    surface: '#F8F9FF',
    surfaceLowest: '#FFFFFF',
    surfaceLow: '#F2F3FB',
    card: '#ECEEF7',
    surfaceContainer: '#ECEEF7',
    surfaceContainerHigh: '#E5E7F2',
    surfaceContainerHighest: '#DEE1EC',
    primary: '#2B4EC8',
    onPrimary: '#FFFFFF',
    primaryContainer: '#DCE1FF',
    onPrimaryContainer: '#001552',
    secondary: '#555D77',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#DFE3F8',
    onSecondaryContainer: '#121A30',
    tertiary: '#6E4592',
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#F2DCFF',
    onTertiaryContainer: '#270046',
    onSurface: '#191B23',
    onSurfaceVariant: '#444653',
    outline: '#757784',
    outlineVariant: '#C5C6D4',
    inverseSurface: '#2E3039',
    inverseOnSurface: '#F0F1FA',
  },
  amber: {
    id: 'amber',
    artType: 'amber-sun',
    bg: '#F6F1E9',
    surface: '#FFF8F1',
    surfaceLowest: '#FFFFFF',
    surfaceLow: '#FAF3EA',
    card: '#F4ECE2',
    surfaceContainer: '#F4ECE2',
    surfaceContainerHigh: '#EEE5DA',
    surfaceContainerHighest: '#E7DDD2',
    primary: '#855300',
    onPrimary: '#FFFFFF',
    primaryContainer: '#FFDDB3',
    onPrimaryContainer: '#2A1700',
    secondary: '#6F5B40',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#F6E1C6',
    onSecondaryContainer: '#261906',
    tertiary: '#565F25',
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#E1EA9F',
    onTertiaryContainer: '#171C00',
    onSurface: '#211B13',
    onSurfaceVariant: '#504538',
    outline: '#827567',
    outlineVariant: '#D5C4B2',
    inverseSurface: '#372F26',
    inverseOnSurface: '#FBEFE2',
  },
  rose: {
    id: 'rose',
    artType: 'rose-bloom',
    bg: '#F7EEF0',
    surface: '#FFF8F9',
    surfaceLowest: '#FFFFFF',
    surfaceLow: '#FAF1F3',
    card: '#F4EAED',
    surfaceContainer: '#F4EAED',
    surfaceContainerHigh: '#EEE3E6',
    surfaceContainerHighest: '#E7DCDE',
    primary: '#A82658',
    onPrimary: '#FFFFFF',
    primaryContainer: '#FFD9E2',
    onPrimaryContainer: '#3E001A',
    secondary: '#74565F',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#FADDE4',
    onSecondaryContainer: '#2B151C',
    tertiary: '#7C5438',
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#FFDCBF',
    onTertiaryContainer: '#2E1504',
    onSurface: '#22191C',
    onSurfaceVariant: '#514347',
    outline: '#837377',
    outlineVariant: '#D6C2C7',
    inverseSurface: '#382E31',
    inverseOnSurface: '#FDEEEF',
  },
};

const PALETTE_ORDER: Array<Exclude<MaterialPaletteId, 'lavender'>> = [
  'plum',
  'terracotta',
  'sage',
  'cobalt',
  'amber',
  'rose',
];

/** Deterministically pick an M3 Expressive tonal palette for a track key & theme mode. */
export function pickMaterialPalette(seed: string, mode: 'dark' | 'light' = 'dark'): MaterialPalette {
  const input = String(seed || '').trim();
  if (!input) return mode === 'light' ? DEFAULT_LIGHT_PALETTE : DEFAULT_DARK_PALETTE;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % PALETTE_ORDER.length;
  const id = PALETTE_ORDER[idx];
  return mode === 'light' ? LIGHT_PALETTES[id] : DARK_PALETTES[id];
}

/** Converts a MaterialPalette into root/container CSS custom properties. */
export function paletteToCssVars(palette: MaterialPalette, amoled = false): Record<string, string> {
  const surfaceDim = amoled ? '#000000' : palette.bg;
  const surface = amoled ? '#040406' : palette.surface;
  const surfaceLowest = amoled ? '#000000' : palette.surfaceLowest;
  const surfaceLow = amoled ? '#0A0A0D' : palette.surfaceLow;
  const surfaceContainer = amoled ? '#111116' : palette.surfaceContainer;
  const surfaceContainerHigh = amoled ? '#191920' : palette.surfaceContainerHigh;
  const surfaceContainerHighest = amoled ? '#23232C' : palette.surfaceContainerHighest;
  const card = amoled ? '#0E0E12' : palette.card;
  const outlineVariant = amoled ? '#31303A' : palette.outlineVariant;

  return {
    '--m3-surface-dim': surfaceDim,
    '--m3-surface': surface,
    '--m3-surface-container-lowest': surfaceLowest,
    '--m3-surface-container-low': surfaceLow,
    '--m3-surface-container': surfaceContainer,
    '--m3-surface-container-high': surfaceContainerHigh,
    '--m3-surface-container-highest': surfaceContainerHighest,
    '--m3-primary': palette.primary,
    '--m3-on-primary': palette.onPrimary,
    '--m3-primary-container': palette.primaryContainer,
    '--m3-on-primary-container': palette.onPrimaryContainer,
    '--m3-secondary': palette.secondary,
    '--m3-on-secondary': palette.onSecondary,
    '--m3-secondary-container': palette.secondaryContainer,
    '--m3-on-secondary-container': palette.onSecondaryContainer,
    '--m3-tertiary': palette.tertiary,
    '--m3-on-tertiary': palette.onTertiary,
    '--m3-tertiary-container': palette.tertiaryContainer,
    '--m3-on-tertiary-container': palette.onTertiaryContainer,
    '--m3-on-surface': palette.onSurface,
    '--m3-on-surface-variant': palette.onSurfaceVariant,
    '--m3-outline': palette.outline,
    '--m3-outline-variant': outlineVariant,
    '--m3-inverse-surface': palette.inverseSurface,
    '--m3-inverse-on-surface': palette.inverseOnSurface,
    '--m3-bg': surfaceDim,
    '--m3-card': card,
  };
}

/** Relative luminance helper for WCAG contrast checks (hex #RRGGBB). */
export function contrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const clean = hex.replace('#', '');
    const n = parseInt(clean, 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const a = lum(hexA);
  const b = lum(hexB);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Format seconds into M:SS (clamped at 0 for invalid values). */
export function formatMaterialTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}
