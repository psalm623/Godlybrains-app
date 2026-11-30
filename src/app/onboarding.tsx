import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenTitle } from '@/components/brand';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { supabase, type Chapter } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export default function Onboarding() {
  const theme = useTheme();
  const { session, refreshProfile, signOut } = useAuth();
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase
      .from('chapters')
      .select('id, name, campus, city')
      .eq('is_active', true)
      .order('campus')
      .then(({ data, error }) => {
        if (error) Alert.alert(error.message);
        setChapters(data ?? []);
      });
  }, []);

  async function join() {
    if (!selected || !session) return;
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ chapter_id: selected }).eq('id', session.user.id);
    if (error) {
      setBusy(false);
      Alert.alert(error.message);
      return;
    }
    await refreshProfile(); // router switches to (tabs) once chapter_id is set
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <SafeAreaView style={styles.container}>
        <ScreenTitle title="Choose your campus chapter" />
        <ThemedText themeColor="textSecondary">You&apos;ll see your chapter&apos;s forums, events and leaderboard.</ThemedText>

        {chapters === null ? (
          <ActivityIndicator style={{ marginTop: 32 }} />
        ) : (
          <FlatList
            data={chapters}
            keyExtractor={(c) => c.id}
            contentContainerStyle={{ gap: 8, paddingVertical: 16 }}
            ListEmptyComponent={<ThemedText>No chapters yet. Ask an admin to add yours.</ThemedText>}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => setSelected(item.id)}
                style={[
                  styles.row,
                  { backgroundColor: item.id === selected ? theme.primarySoft : theme.backgroundElement },
                  item.id === selected && { borderColor: theme.primary, borderWidth: 2 },
                ]}>
                <ThemedText type="smallBold">{item.campus}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {item.name}
                  {item.city ? ` · ${item.city}` : ''}
                </ThemedText>
              </Pressable>
            )}
          />
        )}

        <View style={{ gap: 8 }}>
          <Button title="Join chapter" onPress={join} busy={busy} />
          <Button variant="ghost" title="Sign out" onPress={signOut} />
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 8 },
  row: { borderRadius: 12, padding: 16 },
});
