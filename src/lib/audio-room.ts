import { supabase } from '@/lib/supabase';

export type RoomAccess = { url: string; token: string; room: string; isHost: boolean };

const MESSAGES: Record<string, string> = {
  not_configured: 'Audio rooms aren’t set up yet. Ask an admin to add the LiveKit keys.',
  not_open_yet: 'The room opens 15 minutes before the event starts.',
  ended: 'This event has ended.',
  cancelled: 'This event was cancelled.',
  not_found: 'This event doesn’t have an audio room.',
  unauthorized: 'Please sign in again.',
  forbidden: 'Only hosts can do that.',
};

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('livekit', { body });
  if (error) {
    // Edge function errors carry the JSON body in error.context.
    let code: string | undefined;
    try {
      code = (await (error as { context?: Response }).context?.json())?.error;
    } catch {}
    throw new Error((code && MESSAGES[code]) || 'Couldn’t reach the audio room. Check your connection.');
  }
  return data as T;
}

export const getRoomAccess = (eventId: string) => call<RoomAccess>({ action: 'token', event_id: eventId });

export const moderateParticipant = (eventId: string, identity: string, action: 'mute' | 'remove') =>
  call<{ ok: true }>({ action, event_id: eventId, identity });
