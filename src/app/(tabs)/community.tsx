import { Link, router } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenTitle } from '@/components/brand';
import { EventCard } from '@/components/event-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { useEvents } from '@/lib/events';
import { timeAgo, useBoards, type Board } from '@/lib/forums';

const SECTIONS: { kind: Board['kind']; title: string }[] = [
  { kind: 'general', title: '🌍 ALL CHAPTERS · EVERYONE CAN JOIN' },
  { kind: 'chapter', title: 'YOUR CHAPTER ONLY' },
  { kind: 'book', title: 'BOOK DISCUSSIONS' },
];

export default function Community() {
  const boards = useBoards();
  const events = useEvents(true);
  const next = (events.data ?? []).filter((e) => !e.cancelled).slice(0, 2);
  const sections = SECTIONS.map((s) => ({
    title: s.title,
    data: (boards.data ?? []).filter((b) => b.kind === s.kind),
  })).filter((s) => s.data.length > 0);

  return (
    <ThemedView style={{ flex: 1 }}>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <SectionList
          sections={sections}
          keyExtractor={(b) => b.id}
          contentContainerStyle={styles.content}
          stickySectionHeadersEnabled={false}
          refreshControl={<RefreshControl refreshing={boards.isRefetching} onRefresh={() => void boards.refetch()} />}
          ListHeaderComponent={
            <View style={{ gap: 10 }}>
              <ScreenTitle title="Community" subtitle="Discuss books, pray together and meet your chapter." />
              <View style={styles.sectionHead}>
                <ThemedText type="smallBold" themeColor="textSecondary">
                  UPCOMING EVENTS
                </ThemedText>
                <Pressable onPress={() => router.push('/events')} hitSlop={8}>
                  <ThemedText type="linkPrimary">See all</ThemedText>
                </Pressable>
              </View>
              {next.length ? (
                next.map((e) => <EventCard key={e.id} event={e} />)
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  No events scheduled yet.
                </ThemedText>
              )}
            </View>
          }
          ListEmptyComponent={
            boards.isPending ? (
              <ActivityIndicator style={{ marginTop: 32 }} />
            ) : (
              <ThemedText themeColor="textSecondary">Connect to the internet to see discussions.</ThemedText>
            )
          }
          renderSectionHeader={({ section }) => (
            <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: 16 }}>
              {section.title}
            </ThemedText>
          )}
          renderItem={({ item }) => <BoardRow board={item} />}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

function BoardRow({ board }: { board: Board }) {
  const theme = useTheme();
  const featured = board.kind === 'general' && board.name === 'Godly Brains Open Forum';
  const ink = featured ? { color: theme.onSecondary } : undefined;
  return (
    <Link href={{ pathname: '/board/[id]', params: { id: board.id } }} asChild>
      <Pressable
        style={StyleSheet.flatten([
          styles.row,
          { backgroundColor: board.kind === 'chapter' ? theme.primarySoft : theme.backgroundElement },
          board.kind === 'chapter' && { borderLeftWidth: 4, borderLeftColor: theme.primary },
          featured && { backgroundColor: theme.secondary, paddingVertical: 18 },
        ])}>
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="smallBold" style={ink}>
            {featured ? '🌍 ' : board.kind === 'chapter' ? '🔒 ' : board.kind === 'book' ? '📖 ' : '💬 '}
            {board.name}
          </ThemedText>
          {board.description && (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2} style={featured ? { color: theme.primary } : undefined}>
              {board.description}
            </ThemedText>
          )}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <ThemedText type="small" themeColor="textSecondary" style={ink}>
            {board.thread_count} {board.thread_count === 1 ? 'thread' : 'threads'}
          </ThemedText>
          {board.last_activity && (
            <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
              {timeAgo(board.last_activity)}
            </ThemedText>
          )}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: 8, paddingBottom: 120 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  row: { borderRadius: 12, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' },
});
