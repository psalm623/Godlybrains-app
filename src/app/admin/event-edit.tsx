import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { upcomingDates } from '@/lib/devotionals';
import { useEvent, type EventItem } from '@/lib/events';
import { useBooks } from '@/lib/library';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

const MODES: { value: EventItem['mode']; label: string }[] = [
  { value: 'online', label: 'Online' },
  { value: 'in_person', label: 'In person' },
  { value: 'hybrid', label: 'Both' },
];

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const localTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function EditEvent() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const theme = useTheme();
  const qc = useQueryClient();
  const { profile, session } = useAuth();
  const existing = useEvent(id ?? '').data;
  const books = useBooks().data ?? [];
  const isAdmin = profile?.role === 'admin';

  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [date, setDate] = useState(() => (existing ? localDay(existing.starts_at) : upcomingDates(1, 7)[0]));
  const [start, setStart] = useState(existing ? localTime(existing.starts_at) : '18:00');
  const [end, setEnd] = useState(existing ? localTime(existing.ends_at) : '19:30');
  const [mode, setMode] = useState<EventItem['mode']>(existing?.mode ?? 'online');
  const [url, setUrl] = useState(existing?.meeting_url ?? '');
  const [audioRoom, setAudioRoom] = useState(existing?.audio_room ?? true);
  const [location, setLocation] = useState(existing?.location ?? '');
  const [bookId, setBookId] = useState<string | null>(existing?.book_id ?? null);
  const [chapterOnly, setChapterOnly] = useState(existing ? !!existing.chapter_id : !isAdmin);
  const [busy, setBusy] = useState(false);

  function toIso(day: string, time: string) {
    const d = new Date(`${day}T${time}:00`); // interpreted in the device's timezone
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  async function save() {
    if (title.trim().length < 3) return Alert.alert('Give the event a title.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Alert.alert('Date must be YYYY-MM-DD.');
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return Alert.alert('Times must be HH:MM (24-hour).');
    const startsAt = toIso(date, start);
    let endsAt = toIso(date, end);
    if (!startsAt || !endsAt) return Alert.alert('Check the date and times.');
    if (endsAt <= startsAt) endsAt = new Date(Date.parse(endsAt) + 864e5).toISOString(); // ends after midnight
    if (mode !== 'in_person' && !audioRoom && !/^https:\/\//i.test(url.trim()))
      return Alert.alert('Add the meeting link (starting with https://), or use the in-app audio room.');
    if (mode !== 'online' && !location.trim()) return Alert.alert('Add where the event is happening.');

    setBusy(true);
    const row = {
      title: title.trim(),
      description: description.trim() || null,
      starts_at: startsAt,
      ends_at: endsAt,
      mode,
      meeting_url: mode === 'in_person' || audioRoom ? null : url.trim(),
      audio_room: mode !== 'in_person' && audioRoom,
      location: mode === 'online' ? null : location.trim(),
      book_id: bookId,
      chapter_id: chapterOnly ? profile?.chapter_id : null,
    };
    const { error } = existing
      ? await supabase.from('events').update(row).eq('id', existing.id)
      : await supabase.from('events').insert({ ...row, created_by: session?.user.id });
    setBusy(false);
    if (error) return Alert.alert('Could not save', error.message);
    qc.invalidateQueries({ queryKey: ['events'] });
    router.back();
  }

  function cancelEvent() {
    if (!existing) return;
    Alert.alert('Cancel this event?', 'People who said they’re going will be notified.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel event',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('events').update({ cancelled_at: new Date().toISOString() }).eq('id', existing.id);
          if (error) return Alert.alert(error.message);
          qc.invalidateQueries({ queryKey: ['events'] });
          router.back();
        },
      },
    ]);
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ title: existing ? 'Edit event' : 'New event' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Label text="Title" />
        <Field value={title} onChangeText={setTitle} placeholder="e.g. Monthly book review" maxLength={140} />

        <Label text="Date (YYYY-MM-DD)" />
        <Field value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" autoCapitalize="none" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Label text="Starts (HH:MM)" />
            <Field value={start} onChangeText={setStart} keyboardType="numbers-and-punctuation" />
          </View>
          <View style={{ flex: 1 }}>
            <Label text="Ends (HH:MM)" />
            <Field value={end} onChangeText={setEnd} keyboardType="numbers-and-punctuation" />
          </View>
        </View>

        <Label text="Where" />
        <View style={styles.segment}>
          {MODES.map((m) => (
            <Pressable
              key={m.value}
              onPress={() => setMode(m.value)}
              style={[styles.segmentItem, { backgroundColor: mode === m.value ? theme.primary : theme.backgroundElement }]}>
              <ThemedText type="smallBold" style={{ color: mode === m.value ? theme.onPrimary : theme.text }}>
                {m.label}
              </ThemedText>
            </Pressable>
          ))}
        </View>
        {mode !== 'in_person' && (
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <ThemedText type="small">🎙️ In-app audio room</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
                Members join a live audio room inside Godly Brains. Off = use an external link.
              </ThemedText>
            </View>
            <Switch value={audioRoom} onValueChange={setAudioRoom} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </View>
        )}
        {mode !== 'in_person' && !audioRoom && (
          <Field value={url} onChangeText={setUrl} placeholder="Meeting link: Google Meet, Zoom or YouTube" autoCapitalize="none" keyboardType="url" />
        )}
        {mode !== 'online' && <Field value={location} onChangeText={setLocation} placeholder="Venue, e.g. Chapel Hall, Room 2" />}

        <Label text="Book for this session (optional)" />
        <View style={styles.chips}>
          {[{ id: null, title: 'None' }, ...books].map((b) => (
            <Pressable
              key={b.id ?? 'none'}
              onPress={() => setBookId(b.id)}
              style={[styles.chip, { backgroundColor: bookId === b.id ? theme.primarySoft : theme.backgroundElement, borderColor: bookId === b.id ? theme.primary : 'transparent' }]}>
              <ThemedText type="small" numberOfLines={1}>
                {b.title}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        <Label text="Details (optional)" />
        <Field value={description} onChangeText={setDescription} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} placeholder="What to prepare, agenda, who's leading…" />

        {isAdmin && (
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <ThemedText type="small">Only my chapter</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
                Off = every chapter can see and join.
              </ThemedText>
            </View>
            <Switch value={chapterOnly} onValueChange={setChapterOnly} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </View>
        )}

        <Button title={existing ? 'Save changes' : 'Create event'} onPress={save} busy={busy} />
        {existing && !existing.cancelled && <Button variant="ghost" title="Cancel event" onPress={cancelEvent} />}
        {!existing && (
          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            Members will get a notification when you create it.
          </ThemedText>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function Label({ text }: { text: string }) {
  return (
    <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: 8 }}>
      {text}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 6, paddingBottom: 64 },
  segment: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  segmentItem: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1.5, maxWidth: '100%' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 12 },
});
