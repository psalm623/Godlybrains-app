import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, BrandBar, Logo } from '@/components/brand';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { supabase, type Chapter } from '@/lib/supabase';
import { openPrivacyPolicy } from '@/lib/resources';
import { useAuth } from '@/providers/auth-provider';

export default function Profile() {
  const theme = useTheme();
  const { session, profile, signOut } = useAuth();
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const isLeader = profile?.role === 'admin' || profile?.role === 'chapter_admin';

  useEffect(() => {
    if (!profile?.chapter_id) return;
    supabase
      .from('chapters')
      .select('id, name, campus, city')
      .eq('id', profile.chapter_id)
      .single()
      .then(({ data }) => setChapter(data));
  }, [profile?.chapter_id]);

  return (
    <ThemedView style={{ flex: 1 }}>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.container}>
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <Avatar name={profile?.full_name} size={84} />
            <ThemedText type="subtitle" style={styles.name}>
              {profile?.full_name || 'Your profile'}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {session?.user.email}
            </ThemedText>
            {isLeader && (
              <View style={[styles.badge, { backgroundColor: theme.primary }]}>
                <ThemedText type="smallBold" style={{ color: theme.onPrimary, fontSize: 12 }}>
                  {profile?.role === 'admin' ? 'SUPER ADMIN' : 'CHAPTER ADMIN'}
                </ThemedText>
              </View>
            )}
          </View>

          <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText style={{ fontSize: 24 }}>🎓</ThemedText>
            <View style={{ flex: 1 }}>
              <ThemedText type="small" themeColor="textSecondary">
                Chapter
              </ThemedText>
              <ThemedText type="smallBold">{chapter ? chapter.campus : '…'}</ThemedText>
              {chapter && (
                <ThemedText type="small" themeColor="textSecondary">
                  {chapter.name}
                  {chapter.city ? ` · ${chapter.city}` : ''}
                </ThemedText>
              )}
            </View>
          </View>

          {isLeader && (
            <View style={{ gap: 10 }}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={{ letterSpacing: 1 }}>
                LEADER TOOLS
              </ThemedText>
              {profile?.role === 'admin' && (
                <>
                  <Button variant="secondary" title="📚  Manage books" onPress={() => router.push('/admin/books')} />
                  <Button variant="secondary" title="☀️  Manage devotionals" onPress={() => router.push('/admin/devotionals')} />
                  <Button variant="secondary" title="🏫  Manage chapters" onPress={() => router.push('/admin/chapters')} />
                </>
              )}
              <Button variant="secondary" title="📅  New event" onPress={() => router.push('/admin/event-edit')} />
              <Button
                variant="secondary"
                title={profile?.role === 'admin' ? '👥  All members' : '👥  My chapter members'}
                onPress={() => router.push('/admin/members')}
              />
              <Button variant="outline" title="Review reports" onPress={() => router.push('/admin/reports')} />
            </View>
          )}

          <Button variant="outline" title="🔥  My progress & badges" onPress={() => router.push('/progress')} />
          <Button variant="outline" title="🔔  Notification settings" onPress={() => router.push('/settings')} />
          <Button variant="ghost" title="Sign out" onPress={signOut} />
          <Button variant="ghost" title="Privacy policy" onPress={openPrivacyPolicy} />
          <Button variant="ghost" title="Delete account" onPress={() => router.push('/delete-account')} />

          <View style={styles.footer}>
            <BrandBar style={{ width: 80 }} />
            <Logo width={140} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 16, paddingBottom: 120 },
  card: { borderRadius: 24, padding: 24, alignItems: 'center', gap: 6 },
  name: { fontSize: 24, lineHeight: 30, fontWeight: 800, marginTop: 8, textAlign: 'center' },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginTop: 6 },
  row: { borderRadius: 16, padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center' },
  footer: { alignItems: 'center', gap: 16, marginTop: 24, opacity: 0.9 },
});
