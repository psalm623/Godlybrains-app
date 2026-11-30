import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { coverUrl, type Book } from '@/lib/library';

export function BookCover({ book, width = 72 }: { book: Book; width?: number }) {
  const theme = useTheme();
  const uri = coverUrl(book);
  const style = [styles.cover, { width, height: width * 1.5, backgroundColor: theme.backgroundSelected }];
  if (uri) return <Image source={{ uri }} style={style} contentFit="cover" cachePolicy="disk" />;
  return (
    <View style={[style, styles.placeholder]}>
      <ThemedText type="smallBold" numberOfLines={3} style={{ textAlign: 'center', fontSize: width / 7 }}>
        {book.title}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { borderRadius: 6 },
  placeholder: { alignItems: 'center', justifyContent: 'center', padding: 6 },
});
