import { Link, Stack } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { useAdminChapters } from '@/lib/chapters';

export default function AdminChapters() {
  const theme = useTheme();
  const q = useAdminChapters();

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: 'Chapters',
          headerRight: () => (
            <Link href="/admin/chapter-edit" asChild>
              <Pressable hitSlop={8}>
                <ThemedText type="linkPrimary">Add</ThemedText>
              </Pressable>
            </Link>
          ),
        }}
      />
      <FlatList
        data={q.data ?? []}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        ListHeaderComponent={
          <ThemedText type="small" themeColor="textSecondary" style={{ marginBottom: 8 }}>
            New members pick their chapter from this list when they sign up. Each chapter gets its own members-only
            forum board.
          </ThemedText>
        }
        ListEmptyComponent={
          q.isLoading ? undefined : (
            <ThemedText themeColor="textSecondary">No chapters yet. Tap Add to create the first one.</ThemedText>
          )
        }
        renderItem={({ item }) => (
          <Link href={{ pathname: '/admin/chapter-edit', params: { id: item.id } }} asChild>
            <Pressable style={StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement }])}>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="smallBold">{item.campus}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {item.name}
                  {item.city ? ` · ${item.city}` : ''}
                </ThemedText>
              </View>
              {!item.is_active && (
                <View style={[styles.badge, { backgroundColor: theme.backgroundSelected }]}>
                  <ThemedText type="small" style={{ fontSize: 11 }}>HIDDEN</ThemedText>
                </View>
              )}
              <ThemedText themeColor="textSecondary">›</ThemedText>
            </Pressable>
          </Link>
        )}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8 },
  row: { borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
});
