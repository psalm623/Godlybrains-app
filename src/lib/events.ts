import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

export type RsvpStatus = 'going' | 'maybe' | 'no';

export type EventItem = {
  id: string;
  chapter_id: string | null;
  book_id: string | null;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  mode: 'online' | 'in_person' | 'hybrid';
  meeting_url: string | null;
  location: string | null;
  cancelled: boolean;
  going_count: number;
  maybe_count: number;
  my_status: RsvpStatus | null;
  audio_room: boolean;
  created_by: string | null;
};

export function useEvents(upcoming = true) {
  return useQuery({
    queryKey: ['events', upcoming ? 'upcoming' : 'past'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_events', { p_upcoming: upcoming });
      if (error) throw error;
      return data as EventItem[];
    },
  });
}

export function useEvent(id: string) {
  const upcoming = useEvents(true);
  const past = useEvents(false);
  return {
    data: upcoming.data?.find((e) => e.id === id) ?? past.data?.find((e) => e.id === id),
    isPending: upcoming.isPending && past.isPending,
    refetch: () => Promise.all([upcoming.refetch(), past.refetch()]),
  };
}

export function useRsvp(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ event, status }: { event: EventItem; status: RsvpStatus | null }) => {
      const { error } = status
        ? await supabase
            .from('event_rsvps')
            .upsert({ event_id: event.id, user_id: userId, status, updated_at: new Date().toISOString() })
        : await supabase.from('event_rsvps').delete().match({ event_id: event.id, user_id: userId });
      if (error) throw error;
    },
    // Optimistic: update counts and my status immediately.
    onMutate: ({ event, status }) => {
      qc.setQueryData<EventItem[]>(['events', 'upcoming'], (old) =>
        old?.map((e) => {
          if (e.id !== event.id) return e;
          const delta = (s: RsvpStatus) => (status === s ? 1 : 0) - (e.my_status === s ? 1 : 0);
          return { ...e, my_status: status, going_count: e.going_count + delta('going'), maybe_count: e.maybe_count + delta('maybe') };
        }),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['events'] }),
  });
}

/** Can people join right now? Opens 15 minutes before start until the end. */
export function isJoinable(e: EventItem, now = Date.now()) {
  return (!!e.meeting_url || e.audio_room) && !e.cancelled && now >= Date.parse(e.starts_at) - 15 * 60_000 && now <= Date.parse(e.ends_at);
}

export function hasEnded(e: EventItem, now = Date.now()) {
  return now > Date.parse(e.ends_at);
}

export function isLive(e: EventItem, now = Date.now()) {
  return !e.cancelled && now >= Date.parse(e.starts_at) && now <= Date.parse(e.ends_at);
}

export function formatEventTime(e: Pick<EventItem, 'starts_at' | 'ends_at'>) {
  const s = new Date(e.starts_at);
  const end = new Date(e.ends_at);
  const day = s.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const t = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${t(s)} – ${t(end)}`;
}

/** Friendly name for the meeting service, from its URL. */
export function meetingService(url: string | null) {
  if (!url) return null;
  if (/meet\.google\./i.test(url)) return 'Google Meet';
  if (/zoom\.us/i.test(url)) return 'Zoom';
  if (/youtu\.?be/i.test(url)) return 'YouTube Live';
  if (/teams\.microsoft/i.test(url)) return 'Teams';
  return 'Online meeting';
}
