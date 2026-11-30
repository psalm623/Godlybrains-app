import { Image } from 'expo-image';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';

const LOGO_RATIO = 625 / 519;

/** The full Godly Brains logo (with tagline). */
export function Logo({ width = 220 }: { width?: number }) {
  return (
    <Image
      source={require('@/assets/images/logo.png')}
      style={{ width, height: width / LOGO_RATIO }}
      contentFit="contain"
      accessibilityLabel="Godly Brains: molding lives, making global impact"
    />
  );
}

/** Two-tone bar echoing the logo's magenta | purple blocks. */
export function BrandBar({ height = 4, style }: { height?: number; style?: ViewStyle }) {
  return (
    <View style={[styles.bar, { height, borderRadius: height / 2 }, style]}>
      <View style={{ flex: 1, backgroundColor: Brand.magenta }} />
      <View style={{ width: 3 }} />
      <View style={{ flex: 1, backgroundColor: Brand.purple }} />
    </View>
  );
}

/** Screen title with the brand bar underneath. */
export function ScreenTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 6, marginBottom: 4 }}>
      <ThemedText type="subtitle" style={{ fontSize: 30, lineHeight: 36, fontWeight: 800 }}>
        {title}
      </ThemedText>
      <BrandBar style={{ width: 56 }} />
      {subtitle && (
        <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: 4 }}>
          {subtitle}
        </ThemedText>
      )}
    </View>
  );
}

/** Round initials avatar split in the brand colours. */
export function Avatar({ name, size = 72 }: { name?: string | null; size?: number }) {
  const initials =
    (name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || 'GB';
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
        <View style={{ flex: 1, backgroundColor: Brand.magenta }} />
        <View style={{ flex: 1, backgroundColor: Brand.purple }} />
      </View>
      <ThemedText style={{ color: '#fff', fontWeight: 800, fontSize: size * 0.36, lineHeight: size * 0.44 }}>
        {initials}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', overflow: 'hidden' },
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
