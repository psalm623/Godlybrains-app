import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { EventCard } from '@/components/event-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { useEvents } from '@/lib/events';
import { useAuth } from '@/providers/auth-provider';

export default function Events() {
  const theme = useTheme();
  const { profile } = useAuth();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const q = useEvents(tab === 'upcoming');
  const isLeader = profile?.role === 'admin' || profile?.role === 'chapter_admin';

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: 'Events',
          headerRight: isLeader
            ? () => (
                <Pressable onPress={() => router.push('/admin/event-edit')} hitSlop={8}>
                  <ThemedText type="linkPrimary">New</ThemedText>
                </Pressable>
              )
            : undefined,
        }}
      />
      <FlatList
        data={q.data ?? []}
        keyExtractor={(e) => e.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        ListHeaderComponent={
          <View style={styles.tabs}>
            {(['upcoming', 'past'] as const).map((t) => (
              <Pressable
                key={t}
                onPress={() => setTab(t)}
                style={[styles.tab, { backgroundColor: tab === t ? theme.primary : theme.backgroundElement }]}>
                <ThemedText type="smallBold" style={{ color: tab === t ? theme.onPrimary : theme.text }}>
                  {t === 'upcoming' ? 'Upcoming' : 'Past'}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        }
        ListEmptyComponent={
          <ThemedText themeColor="textSecondary">
            {q.isPending ? 'Loading…' : tab === 'upcoming' ? 'No upcoming events yet.' : 'No past events.'}
          </ThemedText>
        }
        renderItem={({ item }) => <EventCard event={item} />}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  tab: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
});
