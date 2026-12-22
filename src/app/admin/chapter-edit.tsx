import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { saveChapter, useAdminChapters } from '@/lib/chapters';

export default function ChapterEdit() {
  const theme = useTheme();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useAdminChapters().data?.find((c) => c.id === id);

  const [campus, setCampus] = useState(existing?.campus ?? '');
  const [name, setName] = useState(existing?.name ?? '');
  const [city, setCity] = useState(existing?.city ?? '');
  const [active, setActive] = useState(existing?.is_active ?? true);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!campus.trim()) return Alert.alert('Add the campus or institution name.');
    setBusy(true);
    try {
      await saveChapter(
        { campus, name: name.trim() || `Godly Brains ${campus.trim()}`, city, is_active: active },
        existing?.id,
      );
      for (const key of ['admin-chapters', 'chapters', 'boards']) qc.invalidateQueries({ queryKey: [key] });
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ title: existing ? 'Edit chapter' : 'Add chapter' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Label text="Campus / institution" />
        <Field value={campus} onChangeText={setCampus} placeholder="e.g. Obafemi Awolowo University" maxLength={120} />
        <Label text="Chapter name (optional)" />
        <Field
          value={name}
          onChangeText={setName}
          placeholder={campus.trim() ? `Godly Brains ${campus.trim()}` : 'e.g. Godly Brains OAU'}
          maxLength={120}
        />
        <Label text="City (optional)" />
        <Field value={city} onChangeText={setCity} placeholder="e.g. Ile-Ife" maxLength={80} />

        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <View style={{ flex: 1 }}>
            <ThemedText type="smallBold">Open for sign-up</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Off = hidden from the sign-up list. Existing members keep their chapter.
            </ThemedText>
          </View>
          <Switch value={active} onValueChange={setActive} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
        </View>

        <Button title={existing ? 'Save changes' : 'Add chapter'} onPress={save} busy={busy} />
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
  card: { borderRadius: 16, padding: 16, marginTop: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
