import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from 'react';

import * as Notifications from 'expo-notifications';

import { removeAllDownloads } from '@/lib/library';
import { unregisterPush } from '@/lib/notifications';
import { queryClient } from '@/lib/query';
import { getStoredSession, supabase, type Profile } from '@/lib/supabase';

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Permanently delete the account on the server, then wipe this device. Throws with a readable message. */
  deleteAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

const profileKey = (userId: string) => `profile:v1:${userId}`;
async function readCachedProfile(userId: string): Promise<Profile | null> {
  try {
    const raw = await AsyncStorage.getItem(profileKey(userId));
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, avatar_url, chapter_id, role, timezone, notification_prefs')
      .eq('id', userId)
      .single();
    if (error || !data) {
      // Offline or failed: keep the copy saved on the device so the app still knows the chapter.
      console.log('Profile load deferred:', error?.message);
      const cached = await readCachedProfile(userId);
      if (cached) setProfile(cached);
      else setProfile(null);
      return;
    }
    AsyncStorage.setItem(profileKey(userId), JSON.stringify(data)).catch(() => {});
    // Streak days are computed in the user's timezone; keep it in step with the device.
    const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (data && deviceTz && data.timezone !== deviceTz) {
      supabase.from('profiles').update({ timezone: deviceTz }).eq('id', userId).then(() => {});
    }
    setProfile(data);
  }, []);

  useEffect(() => {
    let settled = false;
    const finish = async (next: Session | null) => {
      if (settled) return;
      settled = true;
      setSession(next);
      const cached = next ? await readCachedProfile(next.user.id) : null;
      if (cached) {
        // Open immediately from the saved profile, then refresh it from the server.
        setProfile(cached);
        setLoading(false);
        loadProfile(next!.user.id);
      } else {
        await loadProfile(next?.user.id); // first sign-in on this device: wait for the server
        setLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => finish(data.session));
    // Offline with an expired token, getSession() keeps retrying the refresh. Don't leave the
    // member on a blank screen: after 3s, open with the session saved on the device.
    const offlineFallback = setTimeout(async () => {
      if (!settled) finish(await getStoredSession());
    }, 3000);

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      // Defer the query: awaiting Supabase calls inside this callback can deadlock.
      setTimeout(() => loadProfile(next?.user.id), 0);
    });
    return () => {
      clearTimeout(offlineFallback);
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const value: AuthState = {
    session,
    profile,
    loading,
    refreshProfile: () => loadProfile(session?.user.id),
    signOut: async () => {
      await unregisterPush().catch(() => {}); // while still signed in, so RLS lets us delete it
      await supabase.auth.signOut();
      queryClient.clear(); // don't show the previous user's catalog to the next one
    },
    deleteAccount: async () => {
      const { error } = await supabase.functions.invoke('delete-account', { body: {} });
      if (error) {
        let code: string | undefined;
        try {
          code = (await (error as { context?: Response }).context?.json())?.error;
        } catch {}
        if (code === 'last_admin')
          throw new Error('You are the only super admin. Make someone else a super admin before deleting your account.');
        throw new Error('Couldn’t delete your account. Check your connection and try again.');
      }
      // The account is gone on the server; now clear everything this device kept.
      await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
      try {
        removeAllDownloads();
      } catch {}
      await AsyncStorage.clear().catch(() => {});
      queryClient.clear();
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
