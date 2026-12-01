import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { ScreenTitle } from '@/components/brand';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { openOrderLink, resourceCoverUrl, useResourceBooks, type ResourceBook } from '@/lib/resources';
import { useAuth } from '@/providers/auth-provider';

export default function ResourceCentre() {
  const theme = useTheme();
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const q = useResourceBooks();

  return (
    <ThemedView style={{ flex: 1 }}>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <FlatList
        data={q.data ?? []}
        keyExtractor={(b) => b.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <ScreenTitle title="Resource Centre" subtitle="Godly Brains books you can order." />
            </View>
            {isAdmin && (
              <Pressable onPress={() => router.push('/admin/resource-edit')} hitSlop={8} style={[styles.add, { backgroundColor: theme.primary }]}>
                <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>+ Add</ThemedText>
              </Pressable>
            )}
          </View>
          <View style={styles.banner}>
            <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
              <View style={{ flex: 1, backgroundColor: Brand.magenta }} />
              <View style={{ flex: 1.6, backgroundColor: Brand.purple }} />
            </View>
            <View style={{ padding: 20, gap: 8 }}>
              <ThemedText type="smallBold" style={{ color: '#fff', letterSpacing: 1.5, fontSize: 12 }}>
                ✦ GODLY BRAINS BOOKHUB
              </ThemedText>
              <ThemedText style={{ color: '#fff', fontSize: 20, lineHeight: 26, fontWeight: 800 }}>
                Books from the Godly Brains Resource Centre
              </ThemedText>
              <ThemedText type="small" style={{ color: '#ffffffdd' }}>
                Browse below, then order your copies on the bookhub.
              </ThemedText>
              <Pressable onPress={() => openOrderLink()} style={styles.pill}>
                <ThemedText type="smallBold" style={{ color: Brand.purple }}>
                  Visit the bookhub to order →
                </ThemedText>
              </Pressable>
            </View>
          </View>
          </View>
        }
        ListEmptyComponent={
          <ThemedText themeColor="textSecondary" style={{ textAlign: 'center', marginTop: 12 }}>
            {q.isPending ? 'Loading…' : q.error && !q.data ? 'Couldn’t load. Pull to refresh.' : 'No books listed yet.'}
          </ThemedText>
        }
        renderItem={({ item }) => <ResourceRow book={item} isAdmin={isAdmin} />}
        ListFooterComponent={
          (q.data?.length ?? 0) > 0 ? (
            <Button variant="outline" title="🛒  Place an order on the bookhub" onPress={() => openOrderLink()} />
          ) : undefined
        }
      />
      </SafeAreaView>
    </ThemedView>
  );
}

function ResourceRow({ book, isAdmin }: { book: ResourceBook; isAdmin: boolean }) {
  const theme = useTheme();
  const cover = resourceCoverUrl(book);
  return (
    <Pressable
      disabled={!isAdmin}
      onPress={() => router.push({ pathname: '/admin/resource-edit', params: { id: book.id } })}
      style={[styles.row, { backgroundColor: theme.backgroundElement, opacity: book.is_published ? 1 : 0.6 }]}>
      {cover ? (
        <Image source={cover} style={styles.cover} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.cover, { backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' }]}>
          <ThemedText style={{ fontSize: 28 }}>📘</ThemedText>
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <ThemedText type="smallBold" numberOfLines={2}>
          {book.title}
        </ThemedText>
        {book.author && (
          <ThemedText type="small" themeColor="textSecondary">
            {book.author}
          </ThemedText>
        )}
        {book.description && (
          <ThemedText type="small" numberOfLines={3} style={{ fontSize: 13 }}>
            {book.description}
          </ThemedText>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
          {book.price && <ThemedText type="smallBold" style={{ color: theme.primary }}>{book.price}</ThemedText>}
          {!book.is_published && <ThemedText type="small" themeColor="textSecondary">Hidden</ThemedText>}
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => openOrderLink(book.order_url)} hitSlop={6} style={[styles.order, { backgroundColor: theme.primary }]}>
            <ThemedText type="smallBold" style={{ color: theme.onPrimary, fontSize: 13 }}>
              Order
            </ThemedText>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 120 },
  add: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 8 },
  banner: { borderRadius: 22, overflow: 'hidden', marginBottom: 4 },
  pill: { alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 6 },
  row: { borderRadius: 16, padding: 12, flexDirection: 'row', gap: 14 },
  cover: { width: 72, height: 104, borderRadius: 8 },
  order: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
});
