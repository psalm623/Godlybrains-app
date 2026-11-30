import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { timeAgo, useBoards, useThreads } from '@/lib/forums';

export default function BoardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const board = useBoards().data?.find((b) => b.id === id);
  const threads = useThreads(id);

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: board?.name ?? '',
          headerRight: () => (
            <Link href={{ pathname: '/thread-new', params: { board: id } }} asChild>
              <Pressable hitSlop={8}>
                <ThemedText type="linkPrimary">New thread</ThemedText>
              </Pressable>
            </Link>
          ),
        }}
      />
      <FlatList
        data={threads.data ?? []}
        keyExtractor={(t) => t.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={threads.isRefetching} onRefresh={() => void threads.refetch()} />}
        ListHeaderComponent={
          board?.description ? (
            <ThemedText type="small" themeColor="textSecondary" style={{ marginBottom: 8 }}>
              {board.description}
            </ThemedText>
          ) : undefined
        }
        ListEmptyComponent={
          threads.isPending ? (
            <ActivityIndicator style={{ marginTop: 32 }} />
          ) : (
            <ThemedText themeColor="textSecondary">No threads yet. Start the conversation!</ThemedText>
          )
        }
        renderItem={({ item }) => (
          <Link href={{ pathname: '/thread/[id]', params: { id: item.id } }} asChild>
            <Pressable style={StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement, opacity: item.hidden ? 0.5 : 1 }])}>
              <ThemedText type="smallBold">
                {item.pinned ? '📌 ' : ''}
                {item.locked ? '🔒 ' : ''}
                {item.title}
              </ThemedText>
              <View style={styles.meta}>
                <ThemedText type="small" themeColor="textSecondary">
                  {item.author_name}
                  {item.hidden ? ' · hidden' : ''}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  💬 {item.reply_count} · {timeAgo(item.last_post_at)}
                </ThemedText>
              </View>
            </Pressable>
          </Link>
        )}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8 },
  row: { borderRadius: 12, padding: 14, gap: 4 },
  meta: { flexDirection: 'row', justifyContent: 'space-between' },
});
