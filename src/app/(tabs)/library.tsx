import { Link } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookCover } from '@/components/book-cover';
import { ScreenTitle } from '@/components/brand';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { useBooks, useDownloads, type Book } from '@/lib/library';
import { useProgress, type Progress } from '@/lib/reading-sync';
import { useAuth } from '@/providers/auth-provider';

type Filter = 'all' | 'downloaded';

export default function Library() {
  const theme = useTheme();
  const { session } = useAuth();
  const books = useBooks();
  const downloads = useDownloads();
  const { all: progress } = useProgress(session?.user.id);
  const [filter, setFilter] = useState<Filter>('all');

  const list = (books.data ?? []).filter((b) => filter === 'all' || downloads[b.id]);
  const continueReading = (books.data ?? [])
    .filter((b) => progress[b.id] && progress[b.id].page < progress[b.id].totalPages)
    .sort((a, b) => progress[b.id].updatedAt.localeCompare(progress[a.id].updatedAt))[0];

  return (
    <ThemedView style={{ flex: 1 }}>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <FlatList
          data={list}
          keyExtractor={(b) => b.id}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={books.isRefetching} onRefresh={() => void books.refetch()} />}
          ListHeaderComponent={
            <View style={{ gap: 16, marginBottom: 8 }}>
              <ScreenTitle title="Library" subtitle="Download books to read anywhere, even offline." />
              <Link href="/resources" asChild>
                <Pressable style={StyleSheet.flatten([styles.resource, { backgroundColor: theme.primarySoft, borderColor: theme.primary }])}>
                  <ThemedText style={{ fontSize: 22 }}>🛒</ThemedText>
                  <View style={{ flex: 1 }}>
                    <ThemedText type="smallBold">Godly Brains Resource Centre</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">Browse our books and order copies</ThemedText>
                  </View>
                  <ThemedText style={{ color: theme.accent, fontSize: 22 }}>›</ThemedText>
                </Pressable>
              </Link>
              {continueReading && (
                <View style={{ gap: 8 }}>
                  <ThemedText type="smallBold" themeColor="textSecondary">
                    CONTINUE READING
                  </ThemedText>
                  <BookRow book={continueReading} progress={progress[continueReading.id]} downloaded={!!downloads[continueReading.id]} />
                </View>
              )}
              <View style={styles.filters}>
                {(['all', 'downloaded'] as const).map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => setFilter(f)}
                    style={[styles.chip, { backgroundColor: f === filter ? theme.primary : theme.backgroundElement }]}>
                    <ThemedText type="small" style={f === filter ? { color: theme.onPrimary, fontWeight: 700 } : undefined}>{f === 'all' ? 'All books' : 'Downloaded'}</ThemedText>
                  </Pressable>
                ))}
              </View>
            </View>
          }
          ListEmptyComponent={
            books.isPending ? (
              <ActivityIndicator style={{ marginTop: 32 }} />
            ) : (
              <ThemedText themeColor="textSecondary">
                {books.error && !books.data
                  ? "Couldn't load the library. Check your connection and pull to refresh."
                  : filter === 'downloaded'
                    ? 'No downloaded books yet. Download one to read offline.'
                    : 'No books available yet.'}
              </ThemedText>
            )
          }
          renderItem={({ item }) => (
            <BookRow book={item} progress={progress[item.id]} downloaded={!!downloads[item.id]} />
          )}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

function BookRow({ book, progress, downloaded }: { book: Book; progress?: Progress; downloaded: boolean }) {
  const theme = useTheme();
  const pct = progress ? Math.min(100, Math.round((progress.page / progress.totalPages) * 100)) : 0;
  return (
    <Link href={{ pathname: '/book/[id]', params: { id: book.id } }} asChild>
      <Pressable style={styles.row}>
        <BookCover book={book} />
        <View style={{ flex: 1, gap: 4 }}>
          <ThemedText type="smallBold" numberOfLines={2}>
            {book.title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {book.author}
          </ThemedText>
          {downloaded && (
            <ThemedText type="small" themeColor="textSecondary">
              ✓ Available offline
            </ThemedText>
          )}
          {progress && (
            <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
              <View style={[styles.fill, { width: `${pct}%`, backgroundColor: theme.primary }]} />
            </View>
          )}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  resource: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1, padding: 14 },
  content: { padding: 24, gap: 16, paddingBottom: 120 },
  filters: { flexDirection: 'row', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  row: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  track: { height: 4, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  fill: { height: 4 },
});
