import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { DevotionalView } from '@/components/devotional-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useDevotionals } from '@/lib/devotionals';

export default function DevotionalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useDevotionals();
  const devotional = data?.find((d) => d.id === id);

  return (
    <ThemedView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {devotional ? (
          <DevotionalView devotional={devotional} />
        ) : (
          <ThemedText themeColor="textSecondary">This devotional isn&apos;t available.</ThemedText>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingBottom: 64 },
});
