import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenTitle } from '@/components/brand';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatMinutes, useLeaderboard, useMyStats, type MyStats } from '@/lib/progress';
import { flushReadingSync, usePendingSessions } from '@/lib/reading-sync';
import { useAuth } from '@/providers/auth-provider';


const ACCENT = Brand.purple;
const FLAME = Brand.magenta;

export default function ProgressScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const userId = session?.user.id;
  const stats = useMyStats();
  const board = useLeaderboard();
  const pending = usePendingSessions(userId);

  async function refresh() {
    if (userId) await flushReadingSync(userId);
    await Promise.all([stats.refetch(), board.refetch()]);
  }

  const data = stats.data;
  const s = data?.stats;
  const readToday = data?.week.at(-1) && data.week.at(-1)!.seconds >= data.qualifying_seconds;

  return (
    <ThemedView style={{ flex: 1 }}>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={stats.isRefetching} onRefresh={refresh} />}>
          <ScreenTitle title="Progress" subtitle="Small steps every day add up." />

          {!data ? (
            stats.isPending ? (
              <ActivityIndicator style={{ marginTop: 32 }} />
            ) : (
              <ThemedText themeColor="textSecondary">Connect to the internet to load your progress.</ThemedText>
            )
          ) : (
            <>
              {/* Streak */}
              <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                <View style={styles.streakRow}>
                  <ThemedText style={styles.flame}>{(s?.current_streak ?? 0) > 0 ? '🔥' : '🌱'}</ThemedText>
                  <View style={{ flex: 1 }}>
                    <ThemedText style={styles.big}>
                      {s?.current_streak ?? 0} day{s?.current_streak === 1 ? '' : 's'}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {readToday
                        ? 'You read today. Well done!'
                        : `Read ${Math.round(data.qualifying_seconds / 60)} minutes today to ${
                            s?.current_streak ? 'keep your streak' : 'start a streak'
                          }.`}
                    </ThemedText>
                  </View>
                </View>
                <View style={styles.metaRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Longest: {s?.longest_streak ?? 0} days
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {'❄️'.repeat(s?.freezes ?? 0)} {s?.freezes ?? 0}/2 freezes
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  Every 7-day run earns a freeze, which covers a missed day.
                </ThemedText>
              </View>

              {pending.length > 0 && (
                <ThemedText type="small" themeColor="textSecondary">
                  {pending.length} reading session{pending.length === 1 ? '' : 's'} waiting to sync. Pull to retry.
                </ThemedText>
              )}

              {/* This week */}
              <WeekChart data={data} />

              {/* Totals */}
              <View style={styles.totals}>
                <Stat label="Time read" value={formatMinutes(s?.total_seconds ?? 0)} />
                <Stat label="Pages" value={String(s?.total_pages ?? 0)} />
                <Stat label="Books" value={String(s?.books_finished ?? 0)} />
              </View>

              {/* Badges */}
              <ThemedText type="smallBold" themeColor="textSecondary">
                BADGES
              </ThemedText>
              <View style={styles.badges}>
                {data.badges.map((b) => (
                  <View
                    key={b.code}
                    style={[styles.badge, { backgroundColor: theme.backgroundElement, opacity: b.awarded_at ? 1 : 0.4 }]}>
                    <ThemedText style={{ fontSize: 28, lineHeight: 36 }}>{b.awarded_at ? b.icon : '🔒'}</ThemedText>
                    <ThemedText type="smallBold" style={{ textAlign: 'center' }}>
                      {b.name}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center', fontSize: 12, lineHeight: 16 }}>
                      {b.description}
                    </ThemedText>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Leaderboard */}
          {board.data && board.data.length > 0 && (
            <>
              <ThemedText type="smallBold" themeColor="textSecondary">
                CHAPTER · THIS WEEK
              </ThemedText>
              <View style={[styles.card, { backgroundColor: theme.backgroundElement, gap: 0 }]}>
                {board.data.map((r, i) => (
                  <View key={r.user_id} style={styles.leaderRow}>
                    <ThemedText type="smallBold" style={{ width: 24 }}>
                      {i + 1}
                    </ThemedText>
                    <ThemedText type={r.is_me ? 'smallBold' : 'small'} style={{ flex: 1 }} numberOfLines={1}>
                      {r.full_name || 'Reader'}
                      {r.is_me ? ' (you)' : ''}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {r.current_streak > 0 ? `🔥${r.current_streak}  ` : ''}
                      {formatMinutes(r.week_seconds)}
                    </ThemedText>
                  </View>
                ))}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function WeekChart({ data }: { data: MyStats }) {
  const theme = useTheme();
  const max = Math.max(data.qualifying_seconds * 2, ...data.week.map((d) => d.seconds));
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="smallBold">This week</ThemedText>
      <View style={styles.chart}>
        {data.week.map((d) => {
          const met = d.seconds >= data.qualifying_seconds;
          const label = new Date(d.day + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'narrow' });
          return (
            <View key={d.day} style={styles.barCol}>
              <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                {d.seconds ? formatMinutes(d.seconds) : ''}
              </ThemedText>
              <View style={[styles.barTrack, { backgroundColor: theme.backgroundSelected }]}>
                <View
                  style={{
                    height: `${Math.max(d.seconds ? 4 : 0, (d.seconds / max) * 100)}%`,
                    backgroundColor: met ? FLAME : ACCENT,
                    borderRadius: 4,
                  }}
                />
              </View>
              <ThemedText type="small" themeColor={d.day === data.today ? 'text' : 'textSecondary'}>
                {label}
              </ThemedText>
            </View>
          );
        })}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        Pink days met the {Math.round(data.qualifying_seconds / 60)}-minute goal.
      </ThemedText>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText style={styles.statValue}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: 16, paddingBottom: 120 },
  card: { borderRadius: 16, padding: 16, gap: 10 },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flame: { fontSize: 44, lineHeight: 54 },
  big: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  chart: { flexDirection: 'row', justifyContent: 'space-between', height: 140, gap: 6 },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  barTrack: { flex: 1, width: '70%', borderRadius: 4, justifyContent: 'flex-end', overflow: 'hidden' },
  totals: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, borderRadius: 16, padding: 12, gap: 2 },
  statValue: { fontSize: 22, lineHeight: 28, fontWeight: 700 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badge: { width: '31.5%', borderRadius: 16, padding: 10, alignItems: 'center', gap: 2 },
  leaderRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 8 },
});
