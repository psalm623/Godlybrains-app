import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { deleteBook, formatSize, pickFile, saveBook, useAdminBooks, type PickedFile } from '@/lib/admin-books';
import { supabase, type Chapter } from '@/lib/supabase';

export default function EditBook() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const theme = useTheme();
  const qc = useQueryClient();
  const existing = useAdminBooks().data?.find((b) => b.id === id);
  const chapters = useQuery({
    queryKey: ['chapters'],
    queryFn: async () => (await supabase.from('chapters').select('id, name, campus, city').order('campus')).data as Chapter[],
  });

  const [title, setTitle] = useState(existing?.title ?? '');
  const [author, setAuthor] = useState(existing?.author ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [pdf, setPdf] = useState<PickedFile | null>(null);
  const [cover, setCover] = useState<PickedFile | null>(null);
  const [allChapters, setAllChapters] = useState((existing?.visibility ?? 'all') === 'all');
  const [chapterIds, setChapterIds] = useState<string[]>(existing?.chapter_ids ?? []);
  const [published, setPublished] = useState(existing?.is_published ?? true);
  const [busy, setBusy] = useState<string | null>(null);

  const picking = useRef(false);

  async function choose(kind: 'pdf' | 'image') {
    // Android allows one picker at a time; ignore extra taps while one is open.
    if (picking.current) return;
    picking.current = true;
    try {
      const f = await pickFile(kind);
      if (!f) return;
      if (kind === 'pdf') {
        setPdf(f);
        // Suggest a title from the file name when creating.
        if (!title.trim()) setTitle(f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim());
      } else setCover(f);
    } catch (e) {
      Alert.alert('Couldn’t use that file', e instanceof Error ? e.message : undefined);
    } finally {
      picking.current = false;
    }
  }

  async function save() {
    if (title.trim().length < 1) return Alert.alert('Add the book’s title.');
    if (author.trim().length < 1) return Alert.alert('Add the author.');
    if (!existing && !pdf) return Alert.alert('Choose the PDF to upload.');
    if (!allChapters && chapterIds.length === 0) return Alert.alert('Choose at least one chapter, or make it visible to all.');

    setBusy(pdf ? 'Uploading PDF…' : 'Saving…');
    try {
      await saveBook(
        { title, author, description, pdf, cover, visibility: allChapters ? 'all' : 'chapters', chapterIds, published },
        existing,
      );
      qc.invalidateQueries({ queryKey: ['admin-books'] });
      qc.invalidateQueries({ queryKey: ['books'] });
      qc.invalidateQueries({ queryKey: ['boards'] }); // new books get a discussion board
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t save the book', e instanceof Error ? e.message : 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }

  function remove() {
    if (!existing) return;
    Alert.alert('Delete this book?', 'It will be removed for everyone, along with its discussion board and reading progress.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy('Deleting…');
          try {
            await deleteBook(existing);
            qc.invalidateQueries({ queryKey: ['admin-books'] });
            qc.invalidateQueries({ queryKey: ['books'] });
            router.back();
          } catch (e) {
            Alert.alert('Couldn’t delete', e instanceof Error ? e.message : undefined);
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }

  const toggleChapter = (cid: string) =>
    setChapterIds((ids) => (ids.includes(cid) ? ids.filter((x) => x !== cid) : [...ids, cid]));

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ title: existing ? 'Edit book' : 'Add book' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Label text="PDF file" />
        <FilePick
          icon="📄"
          label={pdf ? pdf.name : existing ? 'Current PDF (tap to replace)' : 'Choose a PDF'}
          detail={pdf ? formatSize(pdf.size) : existing ? 'Readers will be offered the new edition' : 'Up to 50 MB'}
          selected={!!pdf}
          onPress={() => choose('pdf')}
        />

        <Label text="Title" />
        <Field value={title} onChangeText={setTitle} placeholder="e.g. The Pursuit of God" maxLength={200} />
        <Label text="Author" />
        <Field value={author} onChangeText={setAuthor} placeholder="e.g. A. W. Tozer" maxLength={200} />
        <Label text="Description (optional)" />
        <Field value={description} onChangeText={setDescription} multiline style={{ minHeight: 100, textAlignVertical: 'top' }} />

        <Label text="Cover image (optional)" />
        <FilePick
          icon="🖼️"
          label={cover ? cover.name : existing?.cover_path ? 'Current cover (tap to replace)' : 'Choose a cover image'}
          detail={cover ? formatSize(cover.size) : 'JPG or PNG, up to 5 MB'}
          selected={!!cover}
          onPress={() => choose('image')}
        />

        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <Row title="Published" subtitle={published ? 'Members can see and download it.' : 'Draft: only admins can see it.'}>
            <Switch value={published} onValueChange={setPublished} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </Row>
          <Row title="All chapters" subtitle={allChapters ? 'Every chapter can read it.' : 'Only the chapters chosen below.'}>
            <Switch value={allChapters} onValueChange={setAllChapters} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </Row>
          {!allChapters && (
            <View style={styles.chips}>
              {(chapters.data ?? []).map((c) => {
                const on = chapterIds.includes(c.id);
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => toggleChapter(c.id)}
                    style={[styles.chip, { backgroundColor: on ? theme.primary : theme.background }]}>
                    <ThemedText type="small" style={{ color: on ? theme.onPrimary : theme.text }}>
                      {c.campus}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        <Button title={busy ?? (existing ? 'Save changes' : 'Upload book')} onPress={save} busy={!!busy} />
        {existing && <Button variant="ghost" title="Delete book" onPress={remove} />}
        <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
          Only upload books you have the right to distribute.
        </ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

function FilePick({ icon, label, detail, selected, onPress }: { icon: string; label: string; detail: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.pick, { borderColor: selected ? theme.primary : theme.backgroundSelected, backgroundColor: selected ? theme.primarySoft : theme.backgroundElement }]}>
      <ThemedText style={{ fontSize: 26 }}>{icon}</ThemedText>
      <View style={{ flex: 1 }}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {label}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
      </View>
      <ThemedText type="linkPrimary">{selected ? 'Change' : 'Browse'}</ThemedText>
    </Pressable>
  );
}

function Row({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <View style={{ flex: 1 }}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {subtitle}
        </ThemedText>
      </View>
      {children}
    </View>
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
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', padding: 14 },
  card: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 4, marginTop: 12, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
});
