import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isLive, meetingService, type EventItem } from '@/lib/events';

/** Compact event row with a calendar-style date block in the brand colours. */
export function EventCard({ event }: { event: EventItem }) {
  const theme = useTheme();
  const start = new Date(event.starts_at);
  const live = isLive(event);
  const online = event.audio_room ? 'Audio room in app' : meetingService(event.meeting_url);
  const where =
    event.mode === 'in_person'
      ? event.location
      : event.mode === 'hybrid'
        ? `${online} & ${event.location}`
        : online;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.backgroundElement, opacity: event.cancelled ? 0.55 : pressed ? 0.85 : 1 },
      ]}>
      <View style={styles.dateBlock}>
        <View style={[styles.dateTop, { backgroundColor: Brand.magenta }]}>
          <ThemedText style={styles.month}>{start.toLocaleDateString(undefined, { month: 'short' }).toUpperCase()}</ThemedText>
        </View>
        <View style={[styles.dateBottom, { backgroundColor: Brand.purple }]}>
          <ThemedText style={styles.day}>{start.getDate()}</ThemedText>
        </View>
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          {live && (
            <View style={[styles.live, { backgroundColor: theme.danger }]}>
              <ThemedText style={styles.liveText}>LIVE</ThemedText>
            </View>
          )}
          {event.cancelled && (
            <ThemedText type="smallBold" style={{ color: theme.danger, fontSize: 12 }}>
              CANCELLED
            </ThemedText>
          )}
        </View>
        <ThemedText type="smallBold" numberOfLines={2}>
          {event.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · {where}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
          {event.going_count} going
          {event.my_status === 'going' ? ' · ✓ You’re going' : event.my_status === 'maybe' ? ' · You might go' : ''}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 12, flexDirection: 'row', gap: 14, alignItems: 'center' },
  dateBlock: { width: 56, borderRadius: 12, overflow: 'hidden' },
  dateTop: { alignItems: 'center', paddingVertical: 3 },
  dateBottom: { alignItems: 'center', paddingVertical: 4 },
  month: { color: Brand.purple, fontSize: 11, lineHeight: 14, fontWeight: 800, letterSpacing: 1 },
  day: { color: '#fff', fontSize: 22, lineHeight: 28, fontWeight: 800 },
  live: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  liveText: { color: '#fff', fontSize: 10, lineHeight: 14, fontWeight: 800, letterSpacing: 1 },
});
