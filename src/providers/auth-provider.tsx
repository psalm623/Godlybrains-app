import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from 'react';

import { unregisterPush } from '@/lib/notifications';
import { queryClient } from '@/lib/query';
import { supabase, type Profile } from '@/lib/supabase';

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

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
    if (error) console.warn('Failed to load profile', error.message);
    // Streak days are computed in the user's timezone; keep it in step with the device.
    const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (data && deviceTz && data.timezone !== deviceTz) {
      supabase.from('profiles').update({ timezone: deviceTz }).eq('id', userId).then(() => {});
    }
    setProfile(data ?? null);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      // Defer the query: awaiting Supabase calls inside this callback can deadlock.
      setTimeout(() => loadProfile(next?.user.id), 0);
    });
    return () => sub.subscription.unsubscribe();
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
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
