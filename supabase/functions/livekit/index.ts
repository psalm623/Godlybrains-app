// LiveKit audio rooms for events.
//   { action: 'token', event_id }                      -> { url, token, room, isHost }
//   { action: 'mute' | 'remove', event_id, identity }  -> host-only moderation
// Requires secrets LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET. The API secret never leaves the server.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { AccessToken, RoomServiceClient, TrackSource } from 'npm:livekit-server-sdk@2.13.1';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const OPEN_BEFORE_MS = 15 * 60_000; // room opens 15 min before start
const CLOSE_AFTER_MS = 30 * 60_000; // and stays open 30 min after the scheduled end

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const LK_URL = Deno.env.get('LIVEKIT_URL');
  const LK_KEY = Deno.env.get('LIVEKIT_API_KEY');
  const LK_SECRET = Deno.env.get('LIVEKIT_API_SECRET');
  if (!LK_URL || !LK_KEY || !LK_SECRET) return json({ error: 'not_configured' }, 503);

  // Act as the calling user so RLS decides which events they can see.
  const auth = req.headers.get('Authorization') ?? '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: userData } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  const user = userData?.user;
  if (!user) return json({ error: 'unauthorized' }, 401);

  const { action, event_id, identity } = await req.json().catch(() => ({}));
  if (!event_id) return json({ error: 'missing event_id' }, 400);

  const [{ data: event }, { data: profile }] = await Promise.all([
    db.from('events')
      .select('id, title, chapter_id, created_by, audio_room, cancelled_at, starts_at, ends_at')
      .eq('id', event_id).maybeSingle(),
    db.from('profiles').select('full_name, role, chapter_id').eq('id', user.id).single(),
  ]);
  if (!event || !event.audio_room) return json({ error: 'not_found' }, 404);

  const isHost =
    profile?.role === 'admin' ||
    event.created_by === user.id ||
    (profile?.role === 'chapter_admin' && (!event.chapter_id || event.chapter_id === profile.chapter_id));
  const room = `event-${event.id}`;

  if (action === 'token') {
    const now = Date.now();
    if (event.cancelled_at) return json({ error: 'cancelled' }, 409);
    if (now < Date.parse(event.starts_at) - OPEN_BEFORE_MS && !isHost) return json({ error: 'not_open_yet' }, 409);
    if (now > Date.parse(event.ends_at) + CLOSE_AFTER_MS) return json({ error: 'ended' }, 409);

    const at = new AccessToken(LK_KEY, LK_SECRET, {
      identity: user.id,
      name: profile?.full_name || 'Reader',
      metadata: JSON.stringify({ host: isHost, role: profile?.role ?? 'member' }),
      ttl: '3h',
    });
    at.addGrant({
      room,
      roomJoin: true,
      canSubscribe: true,
      canPublish: true,
      canPublishData: true,
      canUpdateOwnMetadata: true, // lets people raise / lower their hand
      canPublishSources: [TrackSource.MICROPHONE], // audio only
    });
    return json({ url: LK_URL, token: await at.toJwt(), room, isHost });
  }

  // Host diagnostics: who is in the room and what each person is publishing.
  if (action === 'inspect') {
    if (!isHost) return json({ error: 'forbidden' }, 403);
    const svc = new RoomServiceClient(LK_URL.replace(/^wss:/, 'https:'), LK_KEY, LK_SECRET);
    const people = await svc.listParticipants(room).catch(() => []);
    return json({
      room,
      participants: people.map((p) => ({
        name: p.name,
        state: p.state,
        joinedAt: Number(p.joinedAt),
        tracks: p.tracks.map((t) => ({ source: t.source, type: t.type, muted: t.muted })),
      })),
    });
  }

  if (action === 'mute' || action === 'remove') {
    if (!isHost) return json({ error: 'forbidden' }, 403);
    if (!identity) return json({ error: 'missing identity' }, 400);
    const svc = new RoomServiceClient(LK_URL.replace(/^wss:/, 'https:'), LK_KEY, LK_SECRET);
    if (action === 'remove') {
      await svc.removeParticipant(room, identity);
    } else {
      const p = await svc.getParticipant(room, identity);
      for (const t of p.tracks) {
        if (t.source === TrackSource.MICROPHONE && !t.muted) await svc.mutePublishedTrack(room, identity, t.sid, true);
      }
    }
    return json({ ok: true });
  }

  return json({ error: 'unknown action' }, 400);
});
