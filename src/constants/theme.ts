/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/** Godly Brains brand colours, sampled from the logo. */
export const Brand = {
  magenta: '#A53694',
  purple: '#61447C',
  ink: '#2F2F2F', // tagline text
  mark: '#31005B', // GB logo mark
} as const;

export const Colors = {
  light: {
    text: '#241A2B',
    background: '#FCFAFD',
    backgroundElement: '#F3ECF5',
    backgroundSelected: '#E8DAEE',
    textSecondary: '#6E6178',
    primary: Brand.magenta,
    secondary: Brand.purple,
    onPrimary: '#FFFFFF',
    primarySoft: '#F6E4F2', // tinted surfaces, selected chips
    danger: '#C62D3A',
  },
  dark: {
    text: '#F7F1F9',
    background: '#151018',
    backgroundElement: '#221A27',
    backgroundSelected: '#33263B',
    textSecondary: '#B9ADC2',
    primary: '#D267C0', // lifted for contrast on dark backgrounds
    secondary: '#A487C4',
    onPrimary: '#FFFFFF',
    primarySoft: '#3A2140',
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
