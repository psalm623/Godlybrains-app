import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { timeAgo, useOpenReports, type OpenReport } from '@/lib/forums';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export default function Reports() {
  const theme = useTheme();
  const { profile } = useAuth();
  const qc = useQueryClient();
  const isModerator = profile?.role === 'admin' || profile?.role === 'chapter_admin';
  const reports = useOpenReports(isModerator);

  async function act(r: OpenReport, action: 'hide' | 'dismiss') {
    const { error } =
      action === 'dismiss'
        ? await supabase.rpc('dismiss_reports', { p_target: r.target_type, p_id: r.target_id })
        : r.target_type === 'reflection'
          ? await supabase.rpc('moderate_reflection', { p_id: r.target_id, p_hide: true })
          : await supabase.rpc('moderate_forum', { p_target: r.target_type, p_id: r.target_id, p_action: 'hide' });
    if (error) return Alert.alert(error.message);
    qc.invalidateQueries({ queryKey: ['open-reports'] });
  }

  function open(r: OpenReport) {
    if (r.thread_id) router.push({ pathname: '/thread/[id]', params: { id: r.thread_id } });
    else if (r.devotional_id) router.push({ pathname: '/devotional/[id]', params: { id: r.devotional_id } });
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <FlatList
        data={reports.data ?? []}
        keyExtractor={(r) => r.target_type + r.target_id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={reports.isRefetching} onRefresh={() => void reports.refetch()} />}
        ListEmptyComponent={
          <ThemedText themeColor="textSecondary">{reports.isPending ? 'Loading…' : 'No open reports. 🎉'}</ThemedText>
        }
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="small" themeColor="textSecondary">
              {item.target_type === 'thread' ? 'Thread' : item.target_type === 'post' ? 'Reply' : 'Reflection'} by{' '}
              {item.author_name} · reported {item.report_count}× · {timeAgo(item.first_reported)}
            </ThemedText>
            <Pressable onPress={() => open(item)}>
              <ThemedText numberOfLines={4}>{item.excerpt}</ThemedText>
            </Pressable>
            <ThemedText type="small" themeColor="textSecondary">
              Reasons: {item.reasons}
            </ThemedText>
            <View style={styles.actions}>
              <Pressable onPress={() => open(item)} hitSlop={6}>
                <ThemedText type="linkPrimary">View</ThemedText>
              </Pressable>
              <Pressable onPress={() => act(item, 'dismiss')} hitSlop={6}>
                <ThemedText type="smallBold">Keep</ThemedText>
              </Pressable>
              <Pressable onPress={() => act(item, 'hide')} hitSlop={6}>
                <ThemedText type="smallBold" style={{ color: theme.danger }}>
                  Hide
                </ThemedText>
              </Pressable>
            </View>
          </View>
        )}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  card: { borderRadius: 12, padding: 14, gap: 6 },
  actions: { flexDirection: 'row', gap: 20, justifyContent: 'flex-end', marginTop: 4 },
});
