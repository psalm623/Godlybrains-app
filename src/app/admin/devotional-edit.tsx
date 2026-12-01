import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { upcomingDates, useAdminDevotionals } from '@/lib/devotionals';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export default function EditDevotional() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { profile, session } = useAuth();
  const qc = useQueryClient();
  const existing = useAdminDevotionals().data?.find((d) => d.id === id);
  const isAdmin = profile?.role === 'admin';

  const [date, setDate] = useState(() => existing?.publish_date ?? upcomingDates(1, 1)[0]);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [ref, setRef] = useState(existing?.scripture_ref ?? '');
  const [scripture, setScripture] = useState(existing?.scripture_text ?? '');
  const [body, setBody] = useState(existing?.body ?? '');
  const [prayer, setPrayer] = useState(existing?.prayer ?? '');
  const [author, setAuthor] = useState(existing?.author_name ?? profile?.full_name ?? '');
  // Chapter admins can only publish to their own chapter.
  const [chapterOnly, setChapterOnly] = useState(existing ? !!existing.chapter_id : !isAdmin);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return Alert.alert('Date must be YYYY-MM-DD.');
    if (!title.trim() || !ref.trim() || !body.trim()) return Alert.alert('Title, scripture reference and body are required.');
    setBusy(true);
    const row = {
      publish_date: date,
      title: title.trim(),
      scripture_ref: ref.trim(),
      scripture_text: scripture.trim() || null,
      body: body.trim(),
      prayer: prayer.trim() || null,
      author_name: author.trim() || null,
      chapter_id: chapterOnly ? profile?.chapter_id : null,
    };
    const { error } = existing
      ? await supabase.from('devotionals').update(row).eq('id', existing.id)
      : await supabase.from('devotionals').insert({ ...row, created_by: session?.user.id });
    setBusy(false);
    if (error) {
      return Alert.alert(
        'Could not save',
        error.code === '23505' ? 'There is already a devotional for that date.' : error.message,
      );
    }
    qc.invalidateQueries({ queryKey: ['admin-devotionals'] });
    qc.invalidateQueries({ queryKey: ['devotionals'] });
    router.back();
  }

  function remove() {
    if (!existing) return;
    Alert.alert('Delete devotional?', 'Reflections on it will be deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('devotionals').delete().eq('id', existing.id);
          if (error) return Alert.alert(error.message);
          qc.invalidateQueries({ queryKey: ['admin-devotionals'] });
          qc.invalidateQueries({ queryKey: ['devotionals'] });
          router.back();
        },
      },
    ]);
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ title: existing ? 'Edit devotional' : 'New devotional' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Label text="Publish date (YYYY-MM-DD)" />
        <Field value={date} onChangeText={setDate} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
        <Label text="Title" />
        <Field value={title} onChangeText={setTitle} />
        <Label text="Scripture reference" />
        <Field value={ref} onChangeText={setRef} placeholder="e.g. John 3:16" />
        <Label text="Scripture text (optional)" />
        <Field value={scripture} onChangeText={setScripture} multiline style={styles.multi} />
        <Label text="Devotional" />
        <Field
          value={body}
          onChangeText={setBody}
          multiline
          style={[styles.multi, { minHeight: 200 }]}
          placeholder="Separate paragraphs with a blank line."
        />
        <Label text="Prayer (optional)" />
        <Field value={prayer} onChangeText={setPrayer} multiline style={styles.multi} />
        <Label text="Author (optional)" />
        <Field value={author} onChangeText={setAuthor} />

        {isAdmin && (
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <ThemedText type="small">Only my chapter</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
                Off = every chapter sees it. A chapter devotional replaces the global one for that day.
              </ThemedText>
            </View>
            <Switch
              value={chapterOnly}
              onValueChange={setChapterOnly}
              trackColor={{ true: '#A53694', false: '#E8DAEE' }}
              thumbColor="#FFFFFF"
            />
          </View>
        )}

        <Button title="Save" onPress={save} busy={busy} />
        {existing && <Button variant="ghost" title="Delete" onPress={remove} />}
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
  multi: { minHeight: 90, textAlignVertical: 'top' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 12 },
});
