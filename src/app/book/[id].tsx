import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { BookCover } from '@/components/book-cover';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { useBoardForBook } from '@/lib/forums';
import { downloadBook, removeDownload, useBook, useDownloads } from '@/lib/library';
import { deleteBookmark, useBookmarks, useProgress } from '@/lib/reading-sync';
import { useAuth } from '@/providers/auth-provider';

export default function BookDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { data: book } = useBook(id);
  const downloads = useDownloads();
  const { current: progress } = useProgress(userId, id);
  const bookmarks = useBookmarks(userId, id);
  const [busy, setBusy] = useState(false);
  const board = useBoardForBook(id);

  if (!book) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText themeColor="textSecondary">This book isn&apos;t available.</ThemedText>
      </ThemedView>
    );
  }

  const downloaded = !!downloads[book.id];
  const outdated = downloaded && downloads[book.id].updatedAt !== book.updated_at;
  const supported = book.format === 'pdf';

  const open = (page?: number) =>
    router.push({ pathname: '/read/[id]', params: { id: book.id, ...(page ? { page: String(page) } : {}) } });

  async function download() {
    setBusy(true);
    try {
      await downloadBook(book!);
    } catch (e) {
      Alert.alert('Download failed', e instanceof Error ? e.message : 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    Alert.alert('Remove download?', 'Your progress and bookmarks are kept.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeDownload(book!) },
    ]);
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={{ alignItems: 'center', gap: 12 }}>
          <BookCover book={book} width={140} />
          <ThemedText type="subtitle" style={{ textAlign: 'center', fontSize: 24, lineHeight: 30 }}>
            {book.title}
          </ThemedText>
          <ThemedText themeColor="textSecondary">{book.author}</ThemedText>
          {progress && (
            <ThemedText type="small" themeColor="textSecondary">
              Page {progress.page} of {progress.totalPages}
            </ThemedText>
          )}
        </View>

        <View style={{ gap: 8 }}>
          {!supported ? (
            <ThemedText themeColor="textSecondary">EPUB reading is coming soon.</ThemedText>
          ) : downloaded ? (
            <>
              <Button title={progress ? 'Continue reading' : 'Start reading'} onPress={() => open()} />
              {outdated && <Button variant="ghost" title="Update to latest edition" onPress={download} busy={busy} />}
              <Button variant="ghost" title="Remove download" onPress={remove} />
            </>
          ) : (
            <Button title="Download to read offline" onPress={download} busy={busy} />
          )}
        </View>

        {book.description && <ThemedText>{book.description}</ThemedText>}

        {board && (
          <Button
            variant="ghost"
            title={`💬 Discuss this book${board.thread_count ? ` (${board.thread_count})` : ''}`}
            onPress={() => router.push({ pathname: '/board/[id]', params: { id: board.id } })}
          />
        )}

        {bookmarks.length > 0 && (
          <View style={{ gap: 8 }}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              BOOKMARKS
            </ThemedText>
            {bookmarks.map((b) => (
              <Pressable
                key={b.id}
                disabled={!downloaded}
                onPress={() => open(b.page)}
                onLongPress={() =>
                  Alert.alert('Delete bookmark?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => userId && deleteBookmark(userId, b.id) },
                  ])
                }
                style={[styles.bookmark, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText type="smallBold">Page {b.page}</ThemedText>
                {b.note && <ThemedText type="small">{b.note}</ThemedText>}
              </Pressable>
            ))}
            <ThemedText type="small" themeColor="textSecondary">
              Long-press a bookmark to delete it.
            </ThemedText>
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 24, gap: 24, paddingBottom: 64 },
  bookmark: { borderRadius: 12, padding: 12, gap: 2 },
});
