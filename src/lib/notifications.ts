import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { Brand } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

// Show notifications as banners even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const REMINDER_KEY = 'reminder:v1';
const TOKEN_KEY = 'push-token:v1';
const REMINDER_ID = 'daily-reading-reminder';

export type ReminderSettings = { enabled: boolean; hour: number; minute: number };
export const DEFAULT_REMINDER: ReminderSettings = { enabled: true, hour: 20, minute: 0 };

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  // Android 13+ shows the permission prompt only after a channel exists.
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Godly Brains',
    // eslint-disable-next-line import/namespace -- re-exported enum the lint rule can't resolve
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: Brand.magenta,
    vibrationPattern: [0, 200, 120, 200],
  });
}

export async function ensurePermission(ask = true) {
  await ensureChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !ask) return current.granted;
  const res = await Notifications.requestPermissionsAsync();
  return res.granted;
}

export function pushProjectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Register this device for server pushes. Returns a status for the settings screen.
 * Needs a physical device (or emulator with Google Play), permission, and an EAS projectId.
 */
export async function registerForPush(): Promise<'ok' | 'denied' | 'no-project' | 'error'> {
  try {
    if (!(await ensurePermission())) return 'denied';
    const projectId = pushProjectId();
    if (!projectId) return 'no-project';
    if (!Device.isDevice && Platform.OS === 'ios') return 'error'; // iOS simulators can't receive pushes
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    if (error) throw error;
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return 'ok';
  } catch (e) {
    console.log('Push registration failed:', e instanceof Error ? e.message : e);
    return 'error';
  }
}

/** Remove this device's token so the next account on the phone doesn't get our pushes. */
export async function unregisterPush() {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token) {
    await supabase.from('push_tokens').delete().eq('token', token);
    await AsyncStorage.removeItem(TOKEN_KEY);
  }
}

// ---- Daily reading reminder (local, works offline) -------------------

export async function getReminder(): Promise<ReminderSettings> {
  const raw = await AsyncStorage.getItem(REMINDER_KEY);
  return raw ? { ...DEFAULT_REMINDER, ...JSON.parse(raw) } : DEFAULT_REMINDER;
}

const REMINDER_LINES = [
  'A few pages today keeps your streak alive. 📖',
  'Your book is waiting. Five minutes is all it takes. 🔥',
  'Take a quiet moment with today’s reading. 🙏',
];

export async function applyReminder(settings: ReminderSettings) {
  await AsyncStorage.setItem(REMINDER_KEY, JSON.stringify(settings));
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
  if (!settings.enabled) return true;
  if (!(await ensurePermission())) return false;
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: {
      title: 'Time to read',
      body: REMINDER_LINES[new Date().getDate() % REMINDER_LINES.length],
      data: { url: '/library' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: settings.hour,
      minute: settings.minute,
      channelId: 'default',
    },
  });
  return true;
}

/** First launch after sign-in: set up the default reminder and register for pushes. */
export async function setupNotifications() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  if (!scheduled.some((n) => n.identifier === REMINDER_ID)) {
    const settings = await getReminder();
    if (settings.enabled) await applyReminder(settings);
  }
  return registerForPush();
}

/** Open the screen a notification points at when it's tapped (including from a cold start). */
export function useNotificationRouting(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const open = (n: Notifications.Notification) => {
      const url = n.request.content.data?.url;
      if (typeof url === 'string') {
        router.push(url as never);
        Notifications.clearLastNotificationResponse();
      }
    };
    const last = Notifications.getLastNotificationResponse();
    if (last?.notification) open(last.notification);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    return () => sub.remove();
  }, [ready]);
}
