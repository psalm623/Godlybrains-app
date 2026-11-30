import { router, Stack } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { BookCover } from '@/components/book-cover';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { useAdminBooks } from '@/lib/admin-books';
import type { Book } from '@/lib/library';

export default function AdminBooks() {
  const theme = useTheme();
  const q = useAdminBooks();

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: 'Manage books',
          headerRight: () => (
            <Pressable onPress={() => router.push('/admin/book-edit')} hitSlop={8}>
              <ThemedText type="linkPrimary">Add book</ThemedText>
            </Pressable>
          ),
        }}
      />
      <FlatList
        data={q.data ?? []}
        keyExtractor={(b) => b.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        ListEmptyComponent={
          <ThemedText themeColor="textSecondary">{q.isPending ? 'Loading…' : 'No books yet. Tap “Add book”.'}</ThemedText>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/admin/book-edit', params: { id: item.id } })}
            style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
            <BookCover book={item as unknown as Book} width={52} />
            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText type="smallBold" numberOfLines={2}>
                {item.title}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {item.author}
              </ThemedText>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                <Tag text={item.is_published ? 'Published' : 'Draft'} strong={item.is_published} />
                <Tag text={item.visibility === 'all' ? 'All chapters' : `${item.chapter_ids.length} chapter(s)`} />
              </View>
            </View>
            <ThemedText style={{ color: theme.primary, fontSize: 22 }}>›</ThemedText>
          </Pressable>
        )}
      />
    </ThemedView>
  );
}

function Tag({ text, strong }: { text: string; strong?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: strong ? theme.primary : theme.backgroundSelected }]}>
      <ThemedText type="small" style={{ fontSize: 11, lineHeight: 15, color: strong ? theme.onPrimary : theme.text }}>
        {text}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  row: { borderRadius: 16, padding: 12, flexDirection: 'row', gap: 14, alignItems: 'center' },
  tag: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
});
