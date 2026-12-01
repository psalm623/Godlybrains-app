import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/form';
import { BrandShapes } from '@/components/brand';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatEventTime, hasEnded, isJoinable, isLive, meetingService, useEvent, useRsvp, type RsvpStatus } from '@/lib/events';
import { useBooks } from '@/lib/library';
import { useAuth } from '@/providers/auth-provider';

const RSVP_OPTIONS: { status: RsvpStatus; label: string }[] = [
  { status: 'going', label: '✓ Going' },
  { status: 'maybe', label: 'Maybe' },
  { status: 'no', label: 'Can’t go' },
];

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const { session, profile } = useAuth();
  const { data: event, isPending } = useEvent(id);
  const rsvp = useRsvp(session?.user.id);
  const book = useBooks().data?.find((b) => b.id === event?.book_id);
  // Super admins edit any event; chapter admins only their own chapter's events.
  const canEdit =
    profile?.role === 'admin' ||
    (profile?.role === 'chapter_admin' && !!event?.chapter_id && event.chapter_id === profile.chapter_id);

  if (!event) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText themeColor="textSecondary">{isPending ? 'Loading…' : 'This event isn’t available.'}</ThemedText>
      </ThemedView>
    );
  }

  const ended = hasEnded(event);
  const joinable = isJoinable(event);
  const live = isLive(event);
  const service = event.audio_room ? 'Godly Brains audio room' : meetingService(event.meeting_url);

  function join() {
    if (event?.audio_room) return router.push({ pathname: '/room/[id]', params: { id: event.id } });
    if (!event?.meeting_url) return;
    Linking.openURL(event.meeting_url).catch(() => Alert.alert('Could not open the meeting link.'));
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: canEdit
            ? () => (
                <Pressable onPress={() => router.push({ pathname: '/admin/event-edit', params: { id: event.id } })} hitSlop={8}>
                  <ThemedText type="linkPrimary">Edit</ThemedText>
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView contentContainerStyle={styles.content}>
        {/* Hero */}
        <View style={styles.hero}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: Brand.purple }]} />
          <BrandShapes size={150} opacity={0.14} style={{ position: 'absolute', right: -30, top: -24 }} />
          <View style={{ padding: 22, gap: 8 }}>
            <ThemedText type="smallBold" style={styles.eyebrow}>
              {event.cancelled ? '❌ CANCELLED' : live ? '🔴 HAPPENING NOW' : ended ? 'PAST EVENT' : '📅 UPCOMING EVENT'}
            </ThemedText>
            <ThemedText style={styles.title}>{event.title}</ThemedText>
            <ThemedText style={styles.when}>{formatEventTime(event)}</ThemedText>
          </View>
        </View>

        {/* Where */}
        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          {event.mode !== 'in_person' && (
            <InfoRow icon="💻" title={service ?? 'Online'} text={joinable ? 'The meeting is open. Tap Join below.' : 'Join opens 15 minutes before the start.'} />
          )}
          {event.mode !== 'online' && <InfoRow icon="📍" title="In person" text={event.location ?? ''} />}
          <InfoRow
            icon="👥"
            title={`${event.going_count} going${event.maybe_count ? ` · ${event.maybe_count} maybe` : ''}`}
            text={event.chapter_id ? 'Your chapter' : 'Open to every chapter'}
          />
          {book && (
            <Pressable onPress={() => router.push({ pathname: '/book/[id]', params: { id: book.id } })}>
              <InfoRow icon="📖" title={book.title} text="Book for this session · tap to open" />
            </Pressable>
          )}
        </View>

        {/* Join */}
        {(event.meeting_url || event.audio_room) && !event.cancelled && !ended && (
          <Button title={event.audio_room ? (joinable ? '🎙️  Join audio room' : '🎙️  Audio room (opens soon)') : joinable ? `Join on ${service}` : `Join on ${service} (opens soon)`} onPress={joinable ? join : () => Alert.alert('Not open yet', 'You can join from 15 minutes before the event starts.')} variant={joinable ? 'primary' : 'outline'} />
        )}

        {/* RSVP */}
        {!event.cancelled && !ended && (
          <View style={{ gap: 8 }}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={{ letterSpacing: 1 }}>
              WILL YOU BE THERE?
            </ThemedText>
            <View style={styles.rsvpRow}>
              {RSVP_OPTIONS.map((o) => {
                const active = event.my_status === o.status;
                return (
                  <Pressable
                    key={o.status}
                    onPress={() =>
                      rsvp.mutate(
                        { event, status: active ? null : o.status },
                        { onError: () => Alert.alert('Could not save', 'Check your connection and try again.') },
                      )
                    }
                    style={[
                      styles.rsvp,
                      { backgroundColor: active ? theme.primary : theme.backgroundElement },
                    ]}>
                    <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.text }}>
                      {o.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Going or maybe? We’ll remind you an hour before.
            </ThemedText>
          </View>
        )}

        {event.description && (
          <View style={{ gap: 6 }}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={{ letterSpacing: 1 }}>
              ABOUT THIS EVENT
            </ThemedText>
            <ThemedText style={{ fontSize: 16, lineHeight: 25 }}>{event.description}</ThemedText>
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function InfoRow({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 6 }}>
      <ThemedText style={{ fontSize: 20 }}>{icon}</ThemedText>
      <View style={{ flex: 1 }}>
        <ThemedText type="smallBold">{title}</ThemedText>
        {!!text && (
          <ThemedText type="small" themeColor="textSecondary">
            {text}
          </ThemedText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 20, gap: 20, paddingBottom: 64 },
  hero: { borderRadius: 24, overflow: 'hidden' },
  eyebrow: { color: '#F7D6EF', letterSpacing: 1.5, fontSize: 12 },
  title: { color: '#fff', fontSize: 26, lineHeight: 32, fontWeight: 800 },
  when: { color: '#fff', fontSize: 15, lineHeight: 22, opacity: 0.95 },
  card: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8 },
  rsvpRow: { flexDirection: 'row', gap: 8 },
  rsvp: { flex: 1, borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
});
