/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/** Godly Brains brand colours (GB Brand Guidelines 2026, section 03). */
export const Brand = {
  // Primary
  purple: '#31005B', // Royal Purple
  magenta: '#F4ACFF', // Candy Lilac (name kept for existing code)
  lilac: '#F4ACFF',
  // Secondary
  charcoal: '#2D2D2D',
  blush: '#FDEEFF', // Blush Mist
  ink: '#2D2D2D',
  mark: '#31005B',
} as const;

/** Merriweather (secondary typeface): scripture, devotionals, long-form and pull quotes. */
export const Serif = {
  regular: 'Merriweather_400Regular',
  bold: 'Merriweather_700Bold',
  italic: 'Merriweather_400Regular_Italic',
} as const;

/** Helvetica Neue (primary typeface) ships with iOS; Android falls back to its system sans. */
export const Sans = Platform.select({ ios: 'Helvetica Neue', default: undefined });

export const Colors = {
  light: {
    text: Brand.charcoal,
    background: Brand.blush,
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#F6D9FB',
    textSecondary: '#5E5468',
    primary: Brand.lilac, // fills: buttons, chips, selected states
    accent: Brand.purple, // accent text & icons on light backgrounds
    secondary: Brand.purple,
    onSecondary: '#FFFFFF',
    onPrimary: Brand.purple,
    primarySoft: '#F9D6FF',
    danger: '#C62D3A',
  },
  dark: {
    text: Brand.blush,
    background: '#1A0033', // deep Royal Purple
    backgroundElement: '#2A0A4A',
    backgroundSelected: '#3C1764',
    textSecondary: '#CDB8DD',
    primary: Brand.lilac,
    accent: Brand.lilac,
    secondary: Brand.lilac,
    onSecondary: Brand.purple,
    onPrimary: Brand.purple,
    primarySoft: '#3C1764',
    danger: '#FF6B76',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
