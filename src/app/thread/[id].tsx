import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Field } from '@/components/form';
import { chooseReportReason } from '@/components/report';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { forumError, REACTIONS, timeAgo, useLiveThread, usePostActions, usePosts, useThread, type Post } from '@/lib/forums';
import { useAuth } from '@/providers/auth-provider';


export default function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const thread = useThread(id);
  const posts = usePosts(id);
  const actions = usePostActions(id, userId);
  const isModerator = profile?.role === 'admin' || profile?.role === 'chapter_admin';
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Post | null>(null);
  const list = useRef<FlatList<Post>>(null);

  useLiveThread(id, (posts.data ?? []).map((p) => p.id));

  const t = thread.data;
  const locked = !!t?.locked;
  const canReply = !locked || isModerator;

  function send() {
    const body = text.trim();
    if (!body) return;
    const done = {
      onSuccess: () => {
        setText('');
        setEditing(null);
        if (!editing) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 300);
      },
      onError: (e: unknown) => Alert.alert('Could not post', forumError(e)),
    };
    if (editing) actions.edit.mutate({ post: editing, body }, done);
    else actions.reply.mutate(body, done);
  }

  function postMenu(p: Post) {
    const opts: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [];
    if (p.is_mine && !p.hidden) {
      opts.push({
        text: 'Edit',
        onPress: () => {
          setEditing(p);
          setText(p.body);
        },
      });
      opts.push({
        text: p.is_opening ? 'Delete thread' : 'Delete',
        style: 'destructive',
        onPress: () =>
          Alert.alert(p.is_opening ? 'Delete this thread?' : 'Delete this post?', undefined, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: () =>
                actions.remove.mutate(p, {
                  onSuccess: () => p.is_opening && router.back(),
                  onError: (e) => Alert.alert(forumError(e)),
                }),
            },
          ]),
      });
    }
    if (!p.is_mine) {
      opts.push({
        text: 'Report',
        onPress: () =>
          chooseReportReason((reason) =>
            actions.report.mutate(
              { target: p.is_opening ? 'thread' : 'post', id: p.is_opening ? id : p.id, reason },
              { onSuccess: () => Alert.alert('Thanks for reporting. A chapter leader will review it.') },
            ),
          ),
      });
    }
    if (isModerator) {
      const target = p.is_opening ? 'thread' : 'post';
      const targetId = p.is_opening ? id : p.id;
      const hidden = p.is_opening ? !!t?.hidden_at : p.hidden;
      opts.push({
        text: hidden ? 'Unhide' : 'Hide',
        style: 'destructive',
        onPress: () => actions.moderate.mutate({ target, id: targetId, action: hidden ? 'unhide' : 'hide' }),
      });
    }
    if (!opts.length) return;
    Alert.alert(p.is_opening ? 'Thread' : 'Post', undefined, [...opts, { text: 'Cancel', style: 'cancel' }]);
  }

  function threadMenu() {
    if (!t) return;
    Alert.alert('Moderate thread', undefined, [
      { text: t.pinned ? 'Unpin' : 'Pin to top', onPress: () => actions.moderate.mutate({ target: 'thread', id, action: t.pinned ? 'unpin' : 'pin' }) },
      { text: t.locked ? 'Unlock replies' : 'Lock replies', onPress: () => actions.moderate.mutate({ target: 'thread', id, action: t.locked ? 'unlock' : 'lock' }) },
      {
        text: 'Delete thread',
        style: 'destructive',
        onPress: () => actions.moderate.mutate({ target: 'thread', id, action: 'delete' }, { onSuccess: () => router.back() }),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  if (thread.isPending) return <ActivityIndicator style={{ flex: 1 }} />;
  if (!t) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText themeColor="textSecondary">This thread isn&apos;t available.</ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: isModerator
            ? () => (
                <Pressable onPress={threadMenu} hitSlop={8}>
                  <ThemedText type="linkPrimary">Moderate</ThemedText>
                </Pressable>
              )
            : undefined,
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <FlatList
          ref={list}
          data={posts.data ?? []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={{ gap: 4, marginBottom: 8 }}>
              <ThemedText type="subtitle" style={{ fontSize: 24, lineHeight: 30 }}>
                {t.pinned ? '📌 ' : ''}
                {t.title}
              </ThemedText>
              {locked && (
                <ThemedText type="small" themeColor="textSecondary">
                  🔒 This thread is locked. {isModerator ? 'You can still reply as a moderator.' : 'No new replies.'}
                </ThemedText>
              )}
              {t.hidden_at && (
                <ThemedText type="small" themeColor="textSecondary">
                  This thread is hidden from members.
                </ThemedText>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <PostCard
              post={item}
              onMenu={() => postMenu(item)}
              onReact={(emoji) => actions.react.mutate({ post: item, emoji }, { onError: (e) => Alert.alert(forumError(e)) })}
            />
          )}
        />

        <SafeAreaView edges={['bottom']}>
          {canReply ? (
            <View style={styles.composer}>
              {editing && (
                <Pressable
                  onPress={() => {
                    setEditing(null);
                    setText('');
                  }}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Editing your post · Cancel
                  </ThemedText>
                </Pressable>
              )}
              <View style={styles.composerRow}>
                <View style={{ flex: 1 }}>
                  <Field placeholder="Write a reply…" value={text} onChangeText={setText} multiline maxLength={8000} style={{ maxHeight: 120 }} />
                </View>
                <Button title={editing ? 'Save' : 'Send'} onPress={send} busy={actions.reply.isPending || actions.edit.isPending} />
              </View>
            </View>
          ) : null}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

function PostCard({ post, onMenu, onReact }: { post: Post; onMenu: () => void; onReact: (emoji: string) => void }) {
  const theme = useTheme();
  const ACCENT = theme.primary;
  const role = post.author_role === 'admin' ? 'Admin' : post.author_role === 'chapter_admin' ? 'Leader' : null;
  return (
    <Pressable
      onLongPress={onMenu}
      style={[
        styles.post,
        { backgroundColor: post.is_opening ? 'transparent' : theme.backgroundElement, opacity: post.hidden ? 0.5 : 1 },
      ]}>
      <View style={styles.postHeader}>
        <ThemedText type="smallBold" style={{ flex: 1 }}>
          {post.is_mine ? 'You' : post.author_name}
          {role ? <ThemedText type="small" style={{ color: ACCENT }}>{`  ${role}`}</ThemedText> : null}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
          {post.hidden ? 'Hidden · ' : ''}
          {timeAgo(post.created_at)}
          {post.edited ? ' · edited' : ''}
        </ThemedText>
      </View>
      <ThemedText style={post.is_opening ? { fontSize: 17, lineHeight: 26 } : undefined}>{post.body}</ThemedText>
      <View style={styles.reactions}>
        {REACTIONS.map((emoji) => {
          const r = post.reactions.find((x) => x.emoji === emoji);
          return (
            <Pressable
              key={emoji}
              onPress={() => onReact(emoji)}
              hitSlop={4}
              style={[
                styles.chip,
                { backgroundColor: r?.mine ? theme.primarySoft : post.is_opening ? theme.backgroundElement : theme.background },
                r?.mine && { borderColor: ACCENT, borderWidth: 1 },
              ]}>
              <ThemedText type="small">
                {emoji}
                {r?.count ? ` ${r.count}` : ''}
              </ThemedText>
            </Pressable>
          );
        })}
        <View style={{ flex: 1 }} />
        <Pressable onPress={onMenu} hitSlop={8}>
          <ThemedText type="small" themeColor="textSecondary">
            •••
          </ThemedText>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 10, paddingBottom: 24 },
  post: { borderRadius: 12, padding: 14, gap: 8 },
  postHeader: { flexDirection: 'row', alignItems: 'center' },
  reactions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  composer: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8, gap: 6 },
  composerRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
});
