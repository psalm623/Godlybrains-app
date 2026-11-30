import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env');
}

export const supabase = createClient(url, anonKey, {
  auth: {
    // AsyncStorage is unavailable during web server rendering.
    storage: Platform.OS === 'web' && typeof window === 'undefined' ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/**
 * The session saved on this device, read straight from storage without any network call.
 * Used so the app can open offline: getSession() waits for a token refresh when the access
 * token has expired, and that refresh can't finish without a connection.
 */
export async function getStoredSession(): Promise<Session | null> {
  try {
    const ref = new URL(url!).hostname.split('.')[0];
    const raw = await AsyncStorage.getItem(`sb-${ref}-auth-token`);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.user ? (parsed as Session) : null;
  } catch {
    return null;
  }
}

// Refresh tokens only while the app is in the foreground.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export type UserRole = 'member' | 'chapter_admin' | 'admin';

export type Chapter = {
  id: string;
  name: string;
  campus: string;
  city: string | null;
};

export type Profile = {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  chapter_id: string | null;
  role: UserRole;
  timezone?: string;
  notification_prefs?: { devotional: boolean; replies: boolean; chapter: boolean; events?: boolean };
};
