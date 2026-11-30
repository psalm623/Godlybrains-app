import { Link, Stack } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { localDate, upcomingDates, useAdminDevotionals } from '@/lib/devotionals';

export default function AdminDevotionals() {
  const theme = useTheme();
  const q = useAdminDevotionals();
  const today = localDate();

  // Flag gaps in the next 14 days so admins can see what still needs writing.
  const scheduled = new Set(q.data?.map((d) => d.publish_date));
  const gaps = upcomingDates(14).filter(
    (d) => !scheduled.has(d),
  );

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: 'Devotionals',
          headerRight: () => (
            <Link href="/admin/devotional-edit" asChild>
              <Pressable hitSlop={8}>
                <ThemedText type="linkPrimary">New</ThemedText>
              </Pressable>
            </Link>
          ),
        }}
      />
      <FlatList
        data={q.data ?? []}
        keyExtractor={(d) => d.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        ListHeaderComponent={
          gaps.length > 0 ? (
            <View style={[styles.warn, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="smallBold">{gaps.length} unscheduled days in the next 2 weeks</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {gaps.slice(0, 5).join(', ')}
                {gaps.length > 5 ? '…' : ''}
              </ThemedText>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Link href={{ pathname: '/admin/devotional-edit', params: { id: item.id } }} asChild>
            <Pressable style={StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement }])}>
              <ThemedText type="small" themeColor="textSecondary">
                {item.publish_date}
                {item.publish_date === today ? ' · Today' : item.publish_date > today ? ' · Scheduled' : ''}
                {item.chapter_id ? ' · Chapter only' : ''}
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
  warn: { borderRadius: 12, padding: 14, gap: 4, marginBottom: 8 },
});
