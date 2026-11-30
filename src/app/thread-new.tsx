import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';

import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { forumError, useBoards, useCreateThread } from '@/lib/forums';

export default function NewThread() {
  const { board: boardId } = useLocalSearchParams<{ board: string }>();
  const board = useBoards().data?.find((b) => b.id === boardId);
  const create = useCreateThread();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  function submit() {
    if (title.trim().length < 3) return Alert.alert('Give your thread a title (at least 3 characters).');
    if (!body.trim()) return Alert.alert('Write something to start the conversation.');
    create.mutate(
      { boardId, title: title.trim(), body: body.trim() },
      {
        onSuccess: (id) => router.replace({ pathname: '/thread/[id]', params: { id } }),
        onError: (e) => Alert.alert('Could not post', forumError(e)),
      },
    );
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {board && (
          <ThemedText type="small" themeColor="textSecondary">
            Posting in {board.name}
            {board.kind === 'chapter' ? ' (only your chapter can see this)' : ''}
          </ThemedText>
        )}
        <Field placeholder="Title" value={title} onChangeText={setTitle} maxLength={160} />
        <Field
          placeholder="What would you like to discuss?"
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={8000}
          style={{ minHeight: 180, textAlignVertical: 'top' }}
        />
        <Button title="Post thread" onPress={submit} busy={create.isPending} />
        <ThemedText type="small" themeColor="textSecondary">
          Be kind and stay on topic. Posts can be reported and reviewed by chapter leaders.
        </ThemedText>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
});
