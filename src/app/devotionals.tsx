import { Link } from 'expo-router';
import { FlatList, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { usePastDevotionals } from '@/lib/devotionals';

export default function PastDevotionals() {
  const theme = useTheme();
  const { days } = usePastDevotionals();

  return (
    <ThemedView style={{ flex: 1 }}>
      <FlatList
        data={days}
        keyExtractor={(d) => d.id}
        contentContainerStyle={styles.content}
        ListEmptyComponent={<ThemedText themeColor="textSecondary">No devotionals yet.</ThemedText>}
        renderItem={({ item }) => (
          <Link href={{ pathname: '/devotional/[id]', params: { id: item.id } }} asChild>
            <Pressable style={StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement }])}>
              <ThemedText type="small" themeColor="textSecondary">
                {new Date(item.publish_date + 'T12:00:00').toLocaleDateString(undefined, {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                })}
                {' · '}
                {item.scripture_ref}
              </ThemedText>
              <ThemedText type="smallBold">{item.title}</ThemedText>
            </Pressable>
          </Link>
        )}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8 },
  row: { borderRadius: 12, padding: 14, gap: 2 },
});
