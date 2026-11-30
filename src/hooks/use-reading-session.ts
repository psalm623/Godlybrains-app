import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { flushReadingSync, saveSession, uuid } from '@/lib/reading-sync';

// Time between interactions beyond this isn't counted (reader left open on the table).
const IDLE_CAP_MS = 3 * 60 * 1000;

type Live = {
  id: string;
  startedAt: Date;
  activeMs: number;
  lastActivity: number;
  pages: Set<number>;
};

/**
 * Records reading sessions for the open book.
 * A session ends when the reader closes or the app goes to the background;
 * returning to the foreground starts a new one. Active time only accrues
 * between interactions (page turns / taps), capped per gap.
 */
export function useReadingSession(userId: string | undefined, bookId: string, startPage: number) {
  const live = useRef<Live | null>(null);

  const begin = useCallback((page: number) => {
    live.current = {
      id: uuid(),
      startedAt: new Date(),
      activeMs: 0,
      lastActivity: Date.now(),
      pages: new Set([page]),
    };
  }, []);

  const touch = useCallback(() => {
    const s = live.current;
    if (!s) return;
    const now = Date.now();
    s.activeMs += Math.min(now - s.lastActivity, IDLE_CAP_MS);
    s.lastActivity = now;
  }, []);

  const end = useCallback(() => {
    const s = live.current;
    if (!s || !userId) return;
    touch();
    live.current = null;
    saveSession(userId, {
      id: s.id,
      bookId,
      startedAt: s.startedAt.toISOString(),
      endedAt: new Date().toISOString(),
      activeSeconds: Math.round(s.activeMs / 1000),
      pagesRead: s.pages.size - 1, // pages reached beyond the one we opened on
    }).then(() => flushReadingSync(userId));
  }, [userId, bookId, touch]);

  const lastPage = useRef(startPage);

  useEffect(() => {
    begin(lastPage.current);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (!live.current) begin(lastPage.current);
      } else {
        end();
      }
    });
    return () => {
      sub.remove();
      end();
    };
  }, [begin, end]);

  const onPage = useCallback(
    (page: number) => {
      lastPage.current = page;
      touch();
      live.current?.pages.add(page);
    },
    [touch],
  );

  return { onPage, onInteraction: touch };
}
