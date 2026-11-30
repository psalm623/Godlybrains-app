import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';

/** Web fallback: the offline PDF reader is only available in the mobile app. */
export function PdfView({ style }: { style?: StyleProp<ViewStyle>; [key: string]: unknown }) {
  return (
    <View style={[styles.box, style]}>
      <ThemedText themeColor="textSecondary">Open the Godly Brains app on your phone to read this book.</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignItems: 'center', justifyContent: 'center', padding: 24 } });
