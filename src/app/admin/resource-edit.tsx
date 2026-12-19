import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { formatSize, pickFile, type PickedFile } from '@/lib/admin-books';
import { BOOKHUB_URL, deleteResourceBook, isCoverLink, saveResourceBook, useResourceBooks } from '@/lib/resources';

export default function EditResource() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const theme = useTheme();
  const qc = useQueryClient();
  const existing = useResourceBooks().data?.find((b) => b.id === id);

  const [title, setTitle] = useState(existing?.title ?? '');
  const [author, setAuthor] = useState(existing?.author ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [price, setPrice] = useState(existing?.price ?? '');
  const [orderUrl, setOrderUrl] = useState(existing?.order_url ?? '');
  const [sortOrder, setSortOrder] = useState(String(existing?.sort_order ?? 0));
  const [published, setPublished] = useState(existing?.is_published ?? true);
  const [cover, setCover] = useState<PickedFile | null>(null);
  const [coverMode, setCoverMode] = useState<'upload' | 'link'>(isCoverLink(existing?.cover_path) ? 'link' : 'upload');
  const [coverUrl, setCoverUrl] = useState(isCoverLink(existing?.cover_path) ? existing.cover_path : '');
  const [busy, setBusy] = useState(false);
  const picking = useRef(false);

  async function chooseCover() {
    if (picking.current) return;
    picking.current = true;
    try {
      const f = await pickFile('image');
      if (f) setCover(f);
    } catch (e) {
      Alert.alert('Couldn’t use that image', e instanceof Error ? e.message : undefined);
    } finally {
      picking.current = false;
    }
  }

  async function save() {
    if (!title.trim()) return Alert.alert('Add the book’s title.');
    if (orderUrl.trim() && !/^https:\/\//i.test(orderUrl.trim()))
      return Alert.alert('The order link must start with https://');
    if (coverMode === 'link' && coverUrl.trim() && !isCoverLink(coverUrl.trim()))
      return Alert.alert('The cover image link must start with https://');
    setBusy(true);
    try {
      await saveResourceBook(
        {
          title,
          author,
          description,
          price,
          order_url: orderUrl,
          sort_order: parseInt(sortOrder, 10) || 0,
          is_published: published,
          cover: coverMode === 'upload' ? cover : null,
          coverUrl: coverMode === 'link' ? coverUrl : undefined,
        },
        existing,
      );
      qc.invalidateQueries({ queryKey: ['resource-books'] });
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!existing) return;
    Alert.alert('Remove this book from the Resource Centre?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteResourceBook(existing);
            qc.invalidateQueries({ queryKey: ['resource-books'] });
            router.back();
          } catch (e) {
            Alert.alert('Couldn’t remove', e instanceof Error ? e.message : undefined);
          }
        },
      },
    ]);
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ title: existing ? 'Edit resource book' : 'Add resource book' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Label text="Title" />
        <Field value={title} onChangeText={setTitle} maxLength={200} placeholder="Book title" />
        <Label text="Author (optional)" />
        <Field value={author} onChangeText={setAuthor} maxLength={200} />
        <Label text="Price (optional)" />
        <Field value={price} onChangeText={setPrice} placeholder="e.g. ₦3,500" maxLength={40} />
        <Label text="Description (optional)" />
        <Field value={description} onChangeText={setDescription} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
        <Label text="Order link (optional)" />
        <Field
          value={orderUrl}
          onChangeText={setOrderUrl}
          placeholder={BOOKHUB_URL}
          autoCapitalize="none"
          keyboardType="url"
        />
        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
          Leave empty to send people to the bookhub.
        </ThemedText>

        <Label text="Cover image (optional)" />
        <View style={styles.modes}>
          {(['upload', 'link'] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => setCoverMode(m)}
              style={[styles.mode, { backgroundColor: coverMode === m ? theme.primary : theme.backgroundElement }]}>
              <ThemedText type="smallBold" style={{ color: coverMode === m ? theme.onPrimary : theme.text }}>
                {m === 'upload' ? 'Upload image' : 'Use image link'}
              </ThemedText>
            </Pressable>
          ))}
        </View>
        {coverMode === 'link' ? (
          <>
            <Field value={coverUrl} onChangeText={setCoverUrl} placeholder="https://…/cover.jpg" autoCapitalize="none" keyboardType="url" />
            {isCoverLink(coverUrl.trim()) ? (
              <Image source={{ uri: coverUrl.trim() }} style={styles.preview} contentFit="cover" />
            ) : null}
          </>
        ) : (
        <Pressable
          onPress={chooseCover}
          style={[styles.pick, { borderColor: cover ? theme.primary : theme.backgroundSelected, backgroundColor: cover ? theme.primarySoft : theme.backgroundElement }]}>
          <ThemedText style={{ fontSize: 24 }}>🖼️</ThemedText>
          <View style={{ flex: 1 }}>
            <ThemedText type="smallBold" numberOfLines={1}>
              {cover ? cover.name : existing?.cover_path && !isCoverLink(existing.cover_path) ? 'Current cover (tap to replace)' : 'Choose a cover image'}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {cover ? formatSize(cover.size) : 'JPG or PNG, up to 5 MB'}
            </ThemedText>
          </View>
        </Pressable>
        )}

        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <ThemedText type="smallBold">Visible to members</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Off = hidden (only admins see it).</ThemedText>
            </View>
            <Switch value={published} onValueChange={setPublished} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </View>
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <ThemedText type="smallBold">Display order</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Lower numbers show first.</ThemedText>
            </View>
            <Field value={sortOrder} onChangeText={setSortOrder} keyboardType="number-pad" style={{ width: 70, textAlign: 'center' }} />
          </View>
        </View>

        <Button title={existing ? 'Save changes' : 'Add book'} onPress={save} busy={busy} />
        {existing && <Button variant="ghost" title="Remove book" onPress={remove} />}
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
  modes: { flexDirection: 'row', gap: 8 },
  mode: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 999 },
  preview: { width: 120, height: 170, borderRadius: 10, alignSelf: 'center' },
  content: { padding: 16, gap: 6, paddingBottom: 64 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', padding: 14 },
  card: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 4, marginTop: 12, marginBottom: 8 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
});
