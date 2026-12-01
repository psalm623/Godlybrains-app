import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import { Button, Field } from '@/components/form';
import { chooseReportReason } from '@/components/report';
import { ThemedText } from '@/components/themed-text';
import { Brand, Serif } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  useAddReflection,
  usePendingReflections,
  useReflectionActions,
  useReflections,
  type Devotional,
  type Reflection,
} from '@/lib/devotionals';
import { useAuth } from '@/providers/auth-provider';


export function DevotionalView({ devotional }: { devotional: Devotional }) {
  const theme = useTheme();
  const date = new Date(devotional.publish_date + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <View style={{ gap: 20 }}>
      <View style={{ gap: 4 }}>
        <ThemedText type="smallBold" style={{ color: theme.accent, letterSpacing: 1.2 }}>
          {date.toUpperCase()}
        </ThemedText>
        <ThemedText type="subtitle" style={{ fontSize: 30, lineHeight: 36, fontWeight: 800 }}>
          {devotional.title}
        </ThemedText>
      </View>

      <View style={[styles.scripture, { backgroundColor: Brand.purple }]}>
        <View style={[styles.scriptureStripe, { backgroundColor: Brand.magenta }]} />
        <View style={{ flex: 1, gap: 10, padding: 20 }}>
          <ThemedText style={styles.quoteMark}>“</ThemedText>
          {devotional.scripture_text && (
            <ThemedText style={styles.scriptureText}>{devotional.scripture_text}</ThemedText>
          )}
          <ThemedText type="smallBold" style={{ color: '#F3D9EE', letterSpacing: 0.5 }}>
            — {devotional.scripture_ref.toUpperCase()}
          </ThemedText>
        </View>
      </View>

      {devotional.body.split(/\n{2,}/).map((para, i) => (
        <ThemedText key={i} style={{ fontSize: 16, lineHeight: 28, fontFamily: Serif.regular, fontWeight: 400 }}>
          {para}
        </ThemedText>
      ))}

      {devotional.prayer && (
        <View style={[styles.prayer, { backgroundColor: theme.primarySoft }]}>
          <ThemedText type="smallBold" style={{ color: theme.accent, letterSpacing: 1 }}>
            🙏  PRAYER
          </ThemedText>
          <ThemedText style={{ fontSize: 16, lineHeight: 27, fontFamily: Serif.italic, fontWeight: 400 }}>{devotional.prayer}</ThemedText>
        </View>
      )}

      {devotional.author_name && (
        <ThemedText type="small" themeColor="textSecondary">
          — {devotional.author_name}
        </ThemedText>
      )}

      <Reflections devotional={devotional} />
    </View>
  );
}

function Reflections({ devotional }: { devotional: Devotional }) {
  const theme = useTheme();
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const name = profile?.full_name || 'You';
  const server = useReflections(devotional.id);
  const pending = usePendingReflections(userId, devotional.id, name);
  const add = useAddReflection(userId);
  const actions = useReflectionActions(devotional.id, userId);
  const canModerate = profile?.role === 'admin' || profile?.role === 'chapter_admin';

  const [text, setText] = useState('');
  const [isPrivate, setPrivate] = useState(false);
  const [busy, setBusy] = useState(false);

  const all = [...(server.data ?? []), ...pending.filter((p) => !server.data?.some((s) => s.id === p.id))];
  const mine = all.filter((r) => r.is_mine);
  const others = all.filter((r) => !r.is_mine);

  async function submit() {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    await add(devotional.id, body, isPrivate);
    setText('');
    setBusy(false);
  }

  function menu(r: Reflection) {
    const options: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [];
    if (r.is_mine && !r.pending) {
      options.push({ text: 'Delete', style: 'destructive', onPress: () => actions.remove.mutate(r) });
    }
    if (!r.is_mine) {
      options.push({
        text: 'Report',
        onPress: () =>
          chooseReportReason((reason) =>
            actions.report.mutate(
              { r, reason },
              { onSuccess: () => Alert.alert('Thanks. A chapter leader will review it.') },
            ),
          ),
      });
    }
    if (canModerate && !r.is_mine) {
      options.push({
        text: r.hidden ? 'Unhide' : 'Hide from chapter',
        style: 'destructive',
        onPress: () => actions.moderate.mutate({ r, hide: !r.hidden }),
      });
    }
    if (!options.length) return;
    Alert.alert('Reflection', undefined, [...options, { text: 'Cancel', style: 'cancel' }]);
  }

  return (
    <View style={{ gap: 12, marginTop: 8 }}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        YOUR REFLECTION
      </ThemedText>
      <Field
        placeholder="What stood out to you today?"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={4000}
        style={{ minHeight: 96, textAlignVertical: 'top' }}
      />
      <View style={styles.toggleRow}>
        <View style={{ flex: 1 }}>
          <ThemedText type="small">Keep private</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12, lineHeight: 16 }}>
            {isPrivate ? 'Only you will see this.' : 'Shared with your chapter.'}
          </ThemedText>
        </View>
        <Switch value={isPrivate} onValueChange={setPrivate} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
      </View>
      <Button title="Save reflection" onPress={submit} busy={busy} />

      {mine.map((r) => (
        <ReflectionCard key={r.id} r={r} onMenu={() => menu(r)} onAmen={() => actions.amen.mutate(r)} />
      ))}

      <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: 12 }}>
        FROM YOUR CHAPTER
      </ThemedText>
      {others.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          {server.isError && !server.data ? 'Connect to see what others shared.' : 'No reflections yet. Be the first!'}
        </ThemedText>
      ) : (
        others.map((r) => (
          <ReflectionCard key={r.id} r={r} onMenu={() => menu(r)} onAmen={() => actions.amen.mutate(r)} />
        ))
      )}
      <View style={{ height: 1, backgroundColor: theme.backgroundSelected, marginTop: 8 }} />
    </View>
  );
}

function ReflectionCard({ r, onMenu, onAmen }: { r: Reflection; onMenu: () => void; onAmen: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onLongPress={onMenu}
      style={[styles.card, { backgroundColor: theme.backgroundElement, opacity: r.hidden ? 0.5 : 1 }]}>
      <View style={styles.cardHeader}>
        <ThemedText type="smallBold" style={{ flex: 1 }}>
          {r.is_mine ? 'You' : r.author_name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
          {r.pending ? 'Waiting to sync' : r.is_private ? '🔒 Private' : r.hidden ? 'Hidden' : ''}
        </ThemedText>
      </View>
      <ThemedText>{r.body}</ThemedText>
      {!r.is_private && !r.pending && (
        <View style={styles.cardFooter}>
          <Pressable onPress={onAmen} hitSlop={8} style={styles.amen}>
            <ThemedText type="small" style={{ color: r.amened_by_me ? theme.accent : theme.textSecondary, fontWeight: r.amened_by_me ? 700 : 500 }}>
              🙏 Amen{r.amen_count ? ` · ${r.amen_count}` : ''}
            </ThemedText>
          </Pressable>
          <Pressable onPress={onMenu} hitSlop={8}>
            <ThemedText type="small" themeColor="textSecondary">
              •••
            </ThemedText>
          </Pressable>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scripture: {
    flexDirection: 'row',
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#31005B',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  scriptureStripe: { width: 8 },
  quoteMark: { color: Brand.lilac, fontSize: 56, lineHeight: 56, height: 34, fontFamily: Serif.bold },
  scriptureText: { color: '#FFFFFF', fontSize: 19, lineHeight: 31, fontFamily: Serif.italic },
  prayer: { borderRadius: 16, padding: 18, gap: 8 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { borderRadius: 12, padding: 14, gap: 6 },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  amen: { paddingVertical: 2 },
});
