import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { onSynced } from '@/lib/reading-sync';
import { supabase } from '@/lib/supabase';

export type MyStats = {
  today: string;
  qualifying_seconds: number;
  stats: {
    current_streak: number;
    longest_streak: number;
    freezes: number;
    last_read_day: string | null;
    total_seconds: number;
    total_pages: number;
    books_finished: number;
  } | null;
  week: { day: string; seconds: number; pages: number }[];
  badges: { code: string; name: string; description: string; icon: string; awarded_at: string | null }[];
};

export type LeaderRow = {
  user_id: string;
  full_name: string | null;
  week_seconds: number;
  current_streak: number;
  is_me: boolean;
};

/** Server-computed stats. Cached to disk, refreshed after every successful sync. */
export function useMyStats() {
  const qc = useQueryClient();
  useEffect(() => {
    const refresh = () => qc.invalidateQueries({ queryKey: ['my-stats'] });
    onSynced.add(refresh);
    return () => {
      onSynced.delete(refresh);
    };
  }, [qc]);

  return useQuery({
    queryKey: ['my-stats'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_stats');
      if (error) throw error;
      return data as MyStats;
    },
  });
}

export function useLeaderboard() {
  return useQuery({
    queryKey: ['leaderboard'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('chapter_leaderboard');
      if (error) throw error;
      return data as LeaderRow[];
    },
  });
}

export const formatMinutes = (seconds: number) => {
  const m = Math.round(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};
