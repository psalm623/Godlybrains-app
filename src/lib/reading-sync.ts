/**
 * Local-first reading progress and bookmarks.
 *
 * Every change is written to AsyncStorage immediately and marked dirty.
 * flushReadingSync() pushes dirty rows through the sync_* RPCs, which keep
 * whichever version has the newest updated_at, so offline edits are safe.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

export type Progress = { bookId: string; page: number; totalPages: number; updatedAt: string };
export type Bookmark = {
  id: string;
  bookId: string;
  page: number;
  note: string | null;
  deletedAt: string | null;
  updatedAt: string;
};

export type Session = {
  id: string;
  bookId: string;
  startedAt: string;
  endedAt: string;
  activeSeconds: number;
  pagesRead: number;
};

type Store = {
  progress: Record<string, Progress & { dirty?: boolean }>;
  bookmarks: Record<string, Bookmark & { dirty?: boolean }>;
  pendingSessions?: Record<string, Session>; // finished sessions not yet accepted by the server
};

const key = (userId: string) => `reading:v1:${userId}`;
let cache: { userId: string; store: Store } | null = null;
const listeners = new Set<() => void>();

async function load(userId: string): Promise<Store> {
  if (cache?.userId === userId) return cache.store;
  const raw = await AsyncStorage.getItem(key(userId));
  const store: Store = raw ? JSON.parse(raw) : { progress: {}, bookmarks: {} };
  cache = { userId, store };
  return store;
}

async function save(userId: string, store: Store) {
  cache = { userId, store };
  await AsyncStorage.setItem(key(userId), JSON.stringify(store));
  listeners.forEach((l) => l());
}

export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

// ---- Writes ---------------------------------------------------------

export async function saveProgress(userId: string, bookId: string, page: number, totalPages: number) {
  const store = await load(userId);
  store.progress[bookId] = { bookId, page, totalPages, updatedAt: new Date().toISOString(), dirty: true };
  await save(userId, store);
}

export async function addBookmark(userId: string, bookId: string, page: number, note: string | null) {
  const store = await load(userId);
  const id = uuid();
  store.bookmarks[id] = { id, bookId, page, note, deletedAt: null, updatedAt: new Date().toISOString(), dirty: true };
  await save(userId, store);
}

export async function deleteBookmark(userId: string, id: string) {
  const store = await load(userId);
  const bm = store.bookmarks[id];
  if (!bm) return;
  const now = new Date().toISOString();
  store.bookmarks[id] = { ...bm, deletedAt: now, updatedAt: now, dirty: true };
  await save(userId, store);
}

/** Queue a finished reading session. Too-short sessions are dropped. */
export async function saveSession(userId: string, session: Session) {
  if (session.activeSeconds < 10) return;
  const store = await load(userId);
  store.pendingSessions = { ...store.pendingSessions, [session.id]: session };
  await save(userId, store);
}

// ---- Sync -----------------------------------------------------------

let flushing = false;
/** Called after a successful sync, e.g. to refresh server-computed stats. */
export const onSynced = new Set<() => void>();

/** Push local changes, then pull server rows that are newer than local ones. */
export async function flushReadingSync(userId: string) {
  if (flushing) return;
  flushing = true;
  try {
    const store = await load(userId);

    for (const p of Object.values(store.progress).filter((p) => p.dirty)) {
      const { error } = await supabase.rpc('sync_reading_progress', {
        p_book_id: p.bookId,
        p_page: p.page,
        p_total_pages: p.totalPages,
        p_updated_at: p.updatedAt,
      });
      if (error) throw error;
      delete store.progress[p.bookId].dirty;
    }

    for (const b of Object.values(store.bookmarks).filter((b) => b.dirty)) {
      const { error } = await supabase.rpc('sync_bookmark', {
        p_id: b.id,
        p_book_id: b.bookId,
        p_page: b.page,
        p_note: b.note,
        p_deleted_at: b.deletedAt,
        p_updated_at: b.updatedAt,
      });
      if (error) throw error;
      delete store.bookmarks[b.id].dirty;
    }

    for (const sess of Object.values(store.pendingSessions ?? {})) {
      const { error } = await supabase.rpc('sync_reading_session', {
        p_id: sess.id,
        p_book_id: sess.bookId,
        p_started_at: sess.startedAt,
        p_ended_at: sess.endedAt,
        p_active_seconds: sess.activeSeconds,
        p_pages_read: sess.pagesRead,
      });
      // Implausible/rejected sessions (P0001 = raised exception) are dropped, not retried forever.
      if (error && error.code !== 'P0001') throw error;
      delete store.pendingSessions![sess.id];
    }

    const [progressRes, bookmarksRes] = await Promise.all([
      supabase.from('reading_progress').select('book_id, page, total_pages, updated_at'),
      supabase.from('bookmarks').select('id, book_id, page, note, deleted_at, updated_at'),
    ]);
    if (progressRes.error) throw progressRes.error;
    if (bookmarksRes.error) throw bookmarksRes.error;

    for (const r of progressRes.data) {
      const local = store.progress[r.book_id];
      if (!local || (!local.dirty && local.updatedAt < r.updated_at)) {
        store.progress[r.book_id] = {
          bookId: r.book_id,
          page: r.page,
          totalPages: r.total_pages,
          updatedAt: r.updated_at,
        };
      }
    }
    for (const r of bookmarksRes.data) {
      const local = store.bookmarks[r.id];
      if (!local || (!local.dirty && local.updatedAt < r.updated_at)) {
        store.bookmarks[r.id] = {
          id: r.id,
          bookId: r.book_id,
          page: r.page,
          note: r.note,
          deletedAt: r.deleted_at,
          updatedAt: r.updated_at,
        };
      }
    }

    await save(userId, store);
    onSynced.forEach((l) => l());
  } catch (e) {
    // Offline or server error: dirty rows stay queued for the next attempt.
    console.log('Reading sync deferred:', e instanceof Error ? e.message : e);
  } finally {
    flushing = false;
  }
}

// ---- Hooks ----------------------------------------------------------

function useStore(userId: string | undefined) {
  const [store, setStore] = useState<Store | null>(null);
  const refresh = useCallback(() => {
    if (userId) load(userId).then((s) => setStore({ ...s }));
  }, [userId]);
  useEffect(() => {
    refresh();
    listeners.add(refresh);
    return () => {
      listeners.delete(refresh);
    };
  }, [refresh]);
  return store;
}

export function useProgress(userId: string | undefined, bookId?: string) {
  const store = useStore(userId);
  return {
    all: store?.progress ?? {},
    current: bookId ? store?.progress[bookId] : undefined,
  };
}

export function usePendingSessions(userId: string | undefined) {
  return Object.values(useStore(userId)?.pendingSessions ?? {});
}

export function useBookmarks(userId: string | undefined, bookId: string) {
  const store = useStore(userId);
  return Object.values(store?.bookmarks ?? {})
    .filter((b) => b.bookId === bookId && !b.deletedAt)
    .sort((a, b) => a.page - b.page);
}
