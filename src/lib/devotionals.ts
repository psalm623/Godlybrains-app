import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { uuid } from '@/lib/reading-sync';
import { supabase } from '@/lib/supabase';

export type Devotional = {
  id: string;
  publish_date: string;
  chapter_id: string | null;
  title: string;
  scripture_ref: string;
  scripture_text: string | null;
  body: string;
  prayer: string | null;
  author_name: string | null;
};

export type Reflection = {
  id: string;
  user_id: string;
  author_name: string;
  body: string;
  is_private: boolean;
  hidden: boolean;
  created_at: string;
  amen_count: number;
  amened_by_me: boolean;
  is_mine: boolean;
  pending?: boolean; // written offline, not yet on the server
};

/** YYYY-MM-DD in the device's timezone. */
export function localDate(d = new Date()) {
  return d.toLocaleDateString('en-CA');
}

/** Local dates for today and the following n-1 days. */
export function upcomingDates(n: number, offset = 0) {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => localDate(new Date(now + (i + offset) * 864e5)));
}

const COLUMNS = 'id, publish_date, chapter_id, title, scripture_ref, scripture_text, body, prayer, author_name';

/**
 * The last 60 days plus up to 3 days ahead (the server only releases that far),
 * cached to disk so upcoming devotionals are readable offline.
 */
export function useDevotionals() {
  return useQuery({
    queryKey: ['devotionals'],
    queryFn: async () => {
      const since = localDate(new Date(Date.now() - 60 * 864e5));
      const { data, error } = await supabase
        .from('devotionals')
        .select(COLUMNS)
        .gte('publish_date', since)
        .order('publish_date', { ascending: false });
      if (error) throw error;
      return data as Devotional[];
    },
  });
}

/** One devotional per day; a chapter-specific one takes priority over the global one. */
export function pickByDate(list: Devotional[] | undefined) {
  const byDate = new Map<string, Devotional>();
  for (const d of list ?? []) {
    const existing = byDate.get(d.publish_date);
    if (!existing || (d.chapter_id && !existing.chapter_id)) byDate.set(d.publish_date, d);
  }
  return byDate;
}

/** Days up to today, newest first. Future ones stay hidden until their date. */
export function usePastDevotionals() {
  const q = useDevotionals();
  const today = localDate();
  const days = [...pickByDate(q.data).values()]
    .filter((d) => d.publish_date <= today)
    .sort((a, b) => b.publish_date.localeCompare(a.publish_date));
  return { ...q, days, today: days.find((d) => d.publish_date === today) };
}

// ---- Reflections ----------------------------------------------------

export function useReflections(devotionalId: string | undefined) {
  return useQuery({
    queryKey: ['reflections', devotionalId],
    enabled: !!devotionalId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_reflections', { p_devotional: devotionalId });
      if (error) throw error;
      return data as Reflection[];
    },
  });
}

// Offline queue: reflections are saved locally, then upserted (id is generated here, so retries are safe).
type PendingReflection = {
  id: string;
  devotionalId: string;
  body: string;
  isPrivate: boolean;
  createdAt: string;
};

const pendingKey = (userId: string) => `reflections:pending:v1:${userId}`;
const listeners = new Set<() => void>();

async function readPending(userId: string): Promise<Record<string, PendingReflection>> {
  const raw = await AsyncStorage.getItem(pendingKey(userId));
  return raw ? JSON.parse(raw) : {};
}
async function writePending(userId: string, map: Record<string, PendingReflection>) {
  await AsyncStorage.setItem(pendingKey(userId), JSON.stringify(map));
  listeners.forEach((l) => l());
}

let flushing = false;
export async function flushReflections(userId: string, onDone?: () => void) {
  if (flushing) return;
  flushing = true;
  try {
    const map = await readPending(userId);
    for (const p of Object.values(map)) {
      const { error } = await supabase.from('reflections').upsert({
        id: p.id,
        devotional_id: p.devotionalId,
        user_id: userId,
        body: p.body,
        is_private: p.isPrivate,
        created_at: p.createdAt,
      });
      if (error && error.code !== '23514' && error.code !== '42501') throw error; // network etc: retry later
      delete map[p.id]; // success, or permanently invalid (check/RLS failure)
    }
    await writePending(userId, map);
    onDone?.();
  } catch (e) {
    console.log('Reflection sync deferred:', e instanceof Error ? e.message : e);
  } finally {
    flushing = false;
  }
}

export function useAddReflection(userId: string | undefined) {
  const qc = useQueryClient();
  return useCallback(
    async (devotionalId: string, body: string, isPrivate: boolean) => {
      if (!userId) return;
      const map = await readPending(userId);
      const id = uuid();
      map[id] = { id, devotionalId, body, isPrivate, createdAt: new Date().toISOString() };
      await writePending(userId, map);
      await flushReflections(userId, () => qc.invalidateQueries({ queryKey: ['reflections', devotionalId] }));
    },
    [userId, qc],
  );
}

export function usePendingReflections(userId: string | undefined, devotionalId: string, authorName: string) {
  const [items, setItems] = useState<Reflection[]>([]);
  const refresh = useCallback(() => {
    if (!userId) return;
    readPending(userId).then((map) =>
      setItems(
        Object.values(map)
          .filter((p) => p.devotionalId === devotionalId)
          .map((p) => ({
            id: p.id,
            user_id: userId,
            author_name: authorName,
            body: p.body,
            is_private: p.isPrivate,
            hidden: false,
            created_at: p.createdAt,
            amen_count: 0,
            amened_by_me: false,
            is_mine: true,
            pending: true,
          })),
      ),
    );
  }, [userId, devotionalId, authorName]);
  useEffect(() => {
    refresh();
    listeners.add(refresh);
    return () => {
      listeners.delete(refresh);
    };
  }, [refresh]);
  return items;
}

/** Amen, delete, report, moderate: online actions with optimistic list updates. */
export function useReflectionActions(devotionalId: string, userId: string | undefined) {
  const qc = useQueryClient();
  const key = ['reflections', devotionalId];
  const patch = (fn: (r: Reflection) => Reflection | null) =>
    qc.setQueryData<Reflection[]>(key, (old) => old?.map(fn).filter((r): r is Reflection => r !== null));
  const settle = () => qc.invalidateQueries({ queryKey: key });

  const amen = useMutation({
    mutationFn: async (r: Reflection) => {
      const { error } = r.amened_by_me
        ? await supabase.from('reflection_amens').delete().eq('reflection_id', r.id).eq('user_id', userId!)
        : await supabase.from('reflection_amens').insert({ reflection_id: r.id, user_id: userId! });
      if (error) throw error;
    },
    onMutate: (r) =>
      patch((x) =>
        x.id === r.id
          ? { ...x, amened_by_me: !x.amened_by_me, amen_count: x.amen_count + (x.amened_by_me ? -1 : 1) }
          : x,
      ),
    onSettled: settle,
  });

  const remove = useMutation({
    mutationFn: async (r: Reflection) => {
      const { error } = await supabase.from('reflections').update({ deleted_at: new Date().toISOString() }).eq('id', r.id);
      if (error) throw error;
    },
    onMutate: (r) => patch((x) => (x.id === r.id ? null : x)),
    onSettled: settle,
  });

  const report = useMutation({
    mutationFn: async ({ r, reason }: { r: Reflection; reason: string }) => {
      const { error } = await supabase
        .from('content_reports')
        .insert({ target_type: 'reflection', target_id: r.id, reporter_id: userId!, reason });
      if (error && error.code !== '23505') throw error; // already reported = fine
    },
  });

  const moderate = useMutation({
    mutationFn: async ({ r, hide }: { r: Reflection; hide: boolean }) => {
      const { error } = await supabase.rpc('moderate_reflection', { p_id: r.id, p_hide: hide });
      if (error) throw error;
    },
    onMutate: ({ r, hide }) => patch((x) => (x.id === r.id ? { ...x, hidden: hide } : x)),
    onSettled: settle,
  });

  return { amen, remove, report, moderate };
}

/** Admin view: recent and all scheduled (future) devotionals the user can author. */
export function useAdminDevotionals() {
  return useQuery({
    queryKey: ['admin-devotionals'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('devotionals')
        .select('id, publish_date, chapter_id, title, scripture_ref, scripture_text, body, prayer, author_name')
        .gte('publish_date', localDate(new Date(Date.now() - 14 * 864e5)))
        .order('publish_date');
      if (error) throw error;
      return data as Devotional[];
    },
  });
}
