import { Image } from 'expo-image';
import { StyleSheet, useColorScheme, View, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';

const MARK_RATIO = 4984 / 3024;

/** The Godly Brains "GB" mark with the tagline underneath. */
export function Logo({ width = 220, tagline = true }: { width?: number; tagline?: boolean }) {
  const dark = useColorScheme() === 'dark';
  return (
    <View
      style={{ width, alignItems: 'center', gap: width * 0.05 }}
      accessible
      accessibilityLabel="Godly Brains: molding lives, making global impact">
      <Image
        source={dark ? require('@/assets/images/logo-mark-white.png') : require('@/assets/images/logo-mark.png')}
        style={{ width, height: width / MARK_RATIO }}
        contentFit="contain"
      />
      {tagline && (
        <ThemedText
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{
            fontSize: Math.max(8, width * 0.085),
            lineHeight: Math.max(10, width * 0.11),
            fontStyle: 'italic',
            fontWeight: 600,
            color: dark ? Brand.blush : Brand.mark,
          }}>
          Molding lives, making global impact
        </ThemedText>
      )}
    </View>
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
        <View style={{ flex: 1, backgroundColor: Brand.purple }} />
      </View>
      <ThemedText style={{ color: Brand.magenta, fontWeight: 800, fontSize: size * 0.36, lineHeight: size * 0.44 }}>
        {initials}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', overflow: 'hidden' },
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});

/**
 * Brand identifier (guidelines §05): four rounded "pill" segments from the GB monogram.
 * Use as decoration on Royal Purple surfaces, never on top of the logo.
 */
export function BrandShapes({ size = 120, color = Brand.lilac, opacity = 1, style }: { size?: number; color?: string; opacity?: number; style?: ViewStyle }) {
  const gap = size * 0.03;
  const w = (size - gap) / 2;
  const h = w * 0.68;
  const r = h / 2;
  const seg = (radii: ViewStyle) => <View style={[{ width: w, height: h, backgroundColor: color }, radii]} />;
  return (
    <View pointerEvents="none" style={[{ width: size, gap, opacity }, style]}>
      <View style={{ flexDirection: 'row', gap }}>
        {seg({ borderTopLeftRadius: r, borderBottomLeftRadius: r })}
        {seg({ borderTopRightRadius: r, borderBottomRightRadius: r })}
      </View>
      <View style={{ flexDirection: 'row', gap }}>
        {seg({ borderTopRightRadius: r, borderBottomRightRadius: r })}
        {seg({ borderTopRightRadius: r, borderBottomRightRadius: r })}
      </View>
    </View>
  );
}
