import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/providers/auth-provider';

const DELETED = [
  'Your profile, name and email address',
  'Your reading progress, bookmarks, streaks and badges',
  'Your devotional reflections and amens',
  'Your forum threads, replies and reactions',
  'Your event RSVPs and notification settings',
  'Books downloaded to this phone',
];

export default function DeleteAccount() {
  const theme = useTheme();
  const { session, deleteAccount } = useAuth();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = confirm.trim().toUpperCase() === 'DELETE';

  function submit() {
    if (!ready) return;
    Alert.alert('Delete your account?', 'This is permanent and cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete forever',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await deleteAccount();
            // Signing out sends the app back to the sign-in screen.
            Alert.alert('Account deleted', 'Your Godly Brains account and data have been deleted.');
          } catch (e) {
            setBusy(false);
            Alert.alert('Couldn’t delete your account', e instanceof Error ? e.message : undefined);
          }
        },
      },
    ]);
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Delete account' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <ThemedText type="subtitle" style={styles.title}>
          Delete your account
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          This permanently deletes the account for {session?.user.email ?? 'this email'} and everything linked to it:
        </ThemedText>

        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          {DELETED.map((item) => (
            <View key={item} style={styles.row}>
              <ThemedText style={{ color: theme.danger }}>✕</ThemedText>
              <ThemedText type="small" style={{ flex: 1 }}>
                {item}
              </ThemedText>
            </View>
          ))}
        </View>

        <ThemedText type="small" themeColor="textSecondary">
          Deletion happens straight away and cannot be undone. Books, devotionals and events published by the ministry
          are not affected. You can create a new account later, but your old data will not come back.
        </ThemedText>

        <ThemedText type="smallBold" style={{ marginTop: 8 }}>
          Type DELETE to confirm
        </ThemedText>
        <Field value={confirm} onChangeText={setConfirm} placeholder="DELETE" autoCapitalize="characters" autoCorrect={false} />

        <View style={{ opacity: ready ? 1 : 0.5 }}>
          <Button title={busy ? 'Deleting…' : 'Permanently delete my account'} onPress={submit} busy={busy} />
        </View>
        <Button variant="ghost" title="Keep my account" onPress={() => router.back()} />
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: 12, paddingBottom: 64 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: 800 },
  card: { borderRadius: 16, padding: 16, gap: 10 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
});
