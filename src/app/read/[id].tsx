import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PdfView } from '@/components/pdf-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useReadingSession } from '@/hooks/use-reading-session';
import { useTheme } from '@/hooks/use-theme';
import { useBook, useDownloads } from '@/lib/library';
import { addBookmark, flushReadingSync, saveProgress, useProgress } from '@/lib/reading-sync';
import { useAuth } from '@/providers/auth-provider';

export default function Reader() {
  const { id, page: pageParam } = useLocalSearchParams<{ id: string; page?: string }>();
  const theme = useTheme();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { data: book } = useBook(id);
  const downloads = useDownloads();
  const { current: saved } = useProgress(userId, id);

  // Decide the starting page once, from the bookmark param or saved progress.
  const [startPage] = useState(() => (pageParam ? Number(pageParam) : undefined));
  const initialPage = startPage ?? saved?.page ?? 1;

  const [page, setPage] = useState(initialPage);
  const [total, setTotal] = useState(saved?.totalPages ?? 0);
  const [chrome, setChrome] = useState(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tracker = useReadingSession(userId, id, initialPage);

  // Flush progress to the server when the reader closes.
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (userId) flushReadingSync(userId);
    };
  }, [userId]);

  const record = downloads[id];
  if (!book || !record) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText themeColor="textSecondary">Download this book to read it.</ThemedText>
        <Pressable onPress={() => router.back()}>
          <ThemedText type="linkPrimary">Go back</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  function onPageChanged(p: number, n: number) {
    setPage(p);
    setTotal(n);
    tracker.onPage(p);
    if (!userId) return;
    // Debounce so flicking through pages doesn't hammer storage.
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveProgress(userId, id, p, n), 600);
  }

  function bookmark() {
    if (!userId) return;
    if (Platform.OS === 'ios') {
      Alert.prompt(`Bookmark page ${page}`, 'Add a note (optional)', (note) =>
        addBookmark(userId, id, page, note?.trim() || null),
      );
    } else {
      // Alert.prompt is iOS-only; Android saves without a note for now.
      addBookmark(userId, id, page, null).then(() => Alert.alert(`Bookmarked page ${page}`));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <PdfView
        source={{ uri: record.uri }}
        page={initialPage}
        enablePaging
        trustAllCerts={false}
        onLoadComplete={(n) => setTotal(n)}
        onPageChanged={onPageChanged}
        onPageSingleTap={() => {
          tracker.onInteraction();
          setChrome((c) => !c);
        }}
        onError={(e) => {
          console.warn(e);
          Alert.alert('Could not open this book', 'Try removing the download and downloading it again.');
        }}
        style={[styles.pdf, { backgroundColor: theme.background }]}
      />

      {chrome && (
        <>
          <SafeAreaView edges={['top']} style={[styles.bar, styles.top, { backgroundColor: theme.background }]}>
            <Pressable onPress={() => router.back()} hitSlop={12}>
              <ThemedText type="smallBold">‹ Done</ThemedText>
            </Pressable>
            <ThemedText type="small" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
              {book.title}
            </ThemedText>
            <Pressable onPress={bookmark} hitSlop={12}>
              <ThemedText type="smallBold">Bookmark</ThemedText>
            </Pressable>
          </SafeAreaView>
          <SafeAreaView edges={['bottom']} style={[styles.bar, styles.bottom, { backgroundColor: theme.background }]}>
            <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1, textAlign: 'center' }}>
              {total ? `Page ${page} of ${total} · ${Math.round((page / total) * 100)}%` : 'Loading…'}
            </ThemedText>
          </SafeAreaView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  pdf: { flex: 1 },
  bar: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  top: { top: 0 },
  bottom: { bottom: 0 },
});
