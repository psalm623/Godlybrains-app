import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import {
  applyReminder,
  DEFAULT_REMINDER,
  ensurePermission,
  getReminder,
  registerForPush,
  type ReminderSettings,
} from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

type Prefs = { devotional: boolean; replies: boolean; chapter: boolean; events: boolean };
const DEFAULT_PREFS: Prefs = { devotional: true, replies: true, chapter: true, events: true };

const pad = (n: number) => String(n).padStart(2, '0');
const label = (h: number, m: number) => `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;

export default function Settings() {
  const theme = useTheme();
  const { session, profile, refreshProfile } = useAuth();
  const [reminder, setReminder] = useState<ReminderSettings>(DEFAULT_REMINDER);
  const [prefs, setPrefs] = useState<Prefs>({ ...DEFAULT_PREFS, ...profile?.notification_prefs });
  const [permission, setPermission] = useState<boolean | null>(null);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  useEffect(() => {
    getReminder().then(setReminder);
    ensurePermission(false).then(setPermission);
  }, []);

  async function updateReminder(next: ReminderSettings) {
    setReminder(next);
    const ok = await applyReminder(next);
    if (!ok) {
      setPermission(false);
      Alert.alert('Notifications are off', 'Allow notifications for Godly Brains in your phone settings to get reminders.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: () => Linking.openSettings() },
      ]);
    }
  }

  function shiftTime(minutes: number) {
    const total = (reminder.hour * 60 + reminder.minute + minutes + 1440) % 1440;
    updateReminder({ ...reminder, hour: Math.floor(total / 60), minute: total % 60 });
  }

  async function togglePref(key: keyof Prefs, value: boolean) {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    const { error } = await supabase.from('profiles').update({ notification_prefs: next }).eq('id', session!.user.id);
    if (error) {
      setPrefs(prefs);
      Alert.alert('Could not save', 'Check your connection and try again.');
    } else refreshProfile();
  }

  async function enablePush() {
    const status = await registerForPush();
    setPermission(await ensurePermission(false));
    setPushStatus(
      status === 'ok'
        ? 'This phone will receive notifications. ✓'
        : status === 'denied'
          ? 'Notifications are blocked. Allow them in your phone settings.'
          : status === 'no-project'
            ? 'Server notifications aren’t set up for this build yet. Reminders still work.'
            : 'Couldn’t register this phone. Try again later.',
    );
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content}>
        {permission === false && (
          <Pressable onPress={() => Linking.openSettings()} style={[styles.banner, { backgroundColor: theme.primarySoft }]}>
            <ThemedText type="smallBold" style={{ color: theme.primary }}>
              Notifications are turned off
            </ThemedText>
            <ThemedText type="small">Tap to open your phone settings and allow them for Godly Brains.</ThemedText>
          </Pressable>
        )}

        <Section title="DAILY READING REMINDER">
          <Row title="Remind me to read" subtitle="A gentle nudge each day, even when you're offline.">
            <Switch
              value={reminder.enabled}
              onValueChange={(v) => updateReminder({ ...reminder, enabled: v })}
              trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF"
            />
          </Row>
          {reminder.enabled && (
            <View style={styles.timeRow}>
              <TimeButton text="−30m" onPress={() => shiftTime(-30)} />
              <ThemedText style={styles.time}>{label(reminder.hour, reminder.minute)}</ThemedText>
              <TimeButton text="+30m" onPress={() => shiftTime(30)} />
            </View>
          )}
        </Section>

        <Section title="NOTIFY ME ABOUT">
          <Row title="Today’s devotional" subtitle="Each morning at 7 AM.">
            <Switch value={prefs.devotional} onValueChange={(v) => togglePref('devotional', v)} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </Row>
          <Row title="Replies" subtitle="When someone replies in a thread you’ve posted in.">
            <Switch value={prefs.replies} onValueChange={(v) => togglePref('replies', v)} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </Row>
          <Row title="Events" subtitle="New events, and a reminder an hour before ones you’re going to.">
            <Switch value={prefs.events} onValueChange={(v) => togglePref('events', v)} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </Row>
          <Row title="Chapter announcements" subtitle="New threads from your chapter leaders.">
            <Switch value={prefs.chapter} onValueChange={(v) => togglePref('chapter', v)} trackColor={{ true: theme.primary, false: theme.backgroundSelected }} thumbColor="#FFFFFF" />
          </Row>
        </Section>

        <Button variant="outline" title="Re-check this phone" onPress={enablePush} />
        {pushStatus && (
          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {pushStatus}
          </ThemedText>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <ThemedText type="smallBold" themeColor="textSecondary" style={{ letterSpacing: 1 }}>
        {title}
      </ThemedText>
      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>{children}</View>
    </View>
  );
}

function Row({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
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

function TimeButton({ text, onPress }: { text: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={6} style={[styles.timeBtn, { borderColor: theme.primary }]}>
      <ThemedText type="smallBold" style={{ color: theme.primary }}>
        {text}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 22, paddingBottom: 64 },
  banner: { borderRadius: 16, padding: 16, gap: 4 },
  card: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, paddingVertical: 14 },
  time: { fontSize: 28, lineHeight: 34, fontWeight: 800, minWidth: 130, textAlign: 'center' },
  timeBtn: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
});
