import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, FlatList, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/brand';
import { Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { supabase, type Chapter, type UserRole } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

type Member = {
  id: string;
  full_name: string | null;
  role: UserRole;
  chapter_id: string | null;
  chapter_campus: string | null;
  email: string;
  joined_at: string;
  current_streak: number;
  last_read_day: string | null;
};

const ROLE_LABEL: Record<UserRole, string> = { member: 'Member', chapter_admin: 'Chapter admin', admin: 'Super admin' };

export default function Members() {
  const theme = useTheme();
  const qc = useQueryClient();
  const { profile, session } = useAuth();
  const isAdmin = profile?.role === 'admin';
  // Chapter admins are pinned to their chapter on the server; super admins can filter.
  const [chapter, setChapter] = useState<string | null>(isAdmin ? null : (profile?.chapter_id ?? null));
  const [search, setSearch] = useState('');

  const chapters = useQuery({
    queryKey: ['chapters'],
    enabled: isAdmin,
    queryFn: async () => (await supabase.from('chapters').select('id, name, campus, city').order('campus')).data as Chapter[],
  });
  const members = useQuery({
    queryKey: ['members', chapter],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_members', { p_chapter: chapter });
      if (error) throw error;
      return data as Member[];
    },
  });

  const s = search.trim().toLowerCase();
  const list = (members.data ?? []).filter(
    (m) => !s || m.full_name?.toLowerCase().includes(s) || m.email.toLowerCase().includes(s),
  );

  function changeRole(m: Member) {
    if (!isAdmin || m.id === session?.user.id) return;
    const roles: UserRole[] = ['member', 'chapter_admin', 'admin'];
    const apply = async (role: UserRole) => {
      if (role === m.role) return;
      const { error } = await supabase.from('profiles').update({ role }).eq('id', m.id);
      if (error) return Alert.alert('Couldn’t change role', error.message);
      qc.invalidateQueries({ queryKey: ['members'] });
    };
    const title = `Role for ${m.full_name || m.email}`;
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title, options: [...roles.map((r) => ROLE_LABEL[r]), 'Cancel'], cancelButtonIndex: roles.length },
        (i) => i < roles.length && apply(roles[i]),
      );
    } else {
      Alert.alert(title, `Currently: ${ROLE_LABEL[m.role]}`, [
        ...roles.filter((r) => r !== m.role).map((r) => ({ text: `Make ${ROLE_LABEL[r]}`, onPress: () => apply(r) })),
        { text: 'Cancel', style: 'cancel' as const },
      ]);
    }
  }

  const campus = isAdmin ? null : members.data?.[0]?.chapter_campus;

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ title: isAdmin ? 'All members' : 'My chapter' }} />
      <FlatList
        data={list}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={members.isRefetching} onRefresh={() => void members.refetch()} />}
        ListHeaderComponent={
          <View style={{ gap: 10, marginBottom: 6 }}>
            <ThemedText type="small" themeColor="textSecondary">
              {isAdmin
                ? 'Every member across all chapters. Tap someone to change their role.'
                : `Members of ${campus ?? 'your chapter'}. You can only see your own chapter.`}
            </ThemedText>
            {isAdmin && (
              <View style={styles.chips}>
                {[{ id: null, campus: 'All chapters' } as const, ...(chapters.data ?? [])].map((c) => (
                  <Pressable
                    key={c.id ?? 'all'}
                    onPress={() => setChapter(c.id)}
                    style={[styles.chip, { backgroundColor: chapter === c.id ? theme.primary : theme.backgroundElement }]}>
                    <ThemedText type="small" style={{ color: chapter === c.id ? theme.onPrimary : theme.text }}>
                      {c.campus}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            )}
            <Field value={search} onChangeText={setSearch} placeholder="Search by name or email" autoCapitalize="none" />
            {members.data && (
              <ThemedText type="smallBold" themeColor="textSecondary">
                {list.length} {list.length === 1 ? 'member' : 'members'}
              </ThemedText>
            )}
          </View>
        }
        ListEmptyComponent={
          <ThemedText themeColor="textSecondary">
            {members.isPending ? 'Loading…' : members.error ? 'Couldn’t load members.' : 'No members found.'}
          </ThemedText>
        }
        renderItem={({ item }) => (
          <Pressable
            disabled={!isAdmin}
            onPress={() => changeRole(item)}
            style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
            <Avatar name={item.full_name} size={42} />
            <View style={{ flex: 1, gap: 1 }}>
              <ThemedText type="smallBold" numberOfLines={1}>
                {item.full_name || 'Unnamed'}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {item.email}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
                {isAdmin && item.chapter_campus ? `${item.chapter_campus} · ` : ''}
                🔥 {item.current_streak} · {item.last_read_day ? `last read ${item.last_read_day}` : 'not read yet'}
              </ThemedText>
            </View>
            {item.role !== 'member' && (
              <View style={[styles.tag, { backgroundColor: theme.primary }]}>
                <ThemedText type="small" style={{ color: theme.onPrimary, fontSize: 11, lineHeight: 15 }}>
                  {item.role === 'admin' ? 'Admin' : 'Leader'}
                </ThemedText>
              </View>
            )}
          </Pressable>
        )}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 48 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  row: { borderRadius: 14, padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' },
  tag: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
});
