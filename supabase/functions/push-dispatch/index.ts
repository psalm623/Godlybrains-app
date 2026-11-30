// Sends queued notifications through the Expo push service.
// Called every minute by pg_cron (see migration 20261130060000). Protected by a shared secret,
// so deploy with --no-verify-jwt. Uses the service role to read the queue and tokens.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100; // Expo accepts up to 100 messages per request

type Job = { id: number; user_id: string; title: string; body: string; data: Record<string, unknown> };
type Ticket = { status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } };

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) {
    return new Response('Forbidden', { status: 403 });
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: jobs, error } = await db.rpc('claim_pending_pushes', { p_limit: 500 });
  if (error) return new Response(error.message, { status: 500 });
  if (!jobs?.length) return Response.json({ sent: 0 });

  const userIds = [...new Set((jobs as Job[]).map((j) => j.user_id))];
  const { data: tokens } = await db.from('push_tokens').select('token, user_id').in('user_id', userIds);
  const byUser = new Map<string, string[]>();
  for (const t of tokens ?? []) byUser.set(t.user_id, [...(byUser.get(t.user_id) ?? []), t.token]);

  // One message per (job, device).
  const messages: { jobId: number; token: string; payload: Record<string, unknown> }[] = [];
  const noDevice: number[] = [];
  for (const j of jobs as Job[]) {
    const userTokens = byUser.get(j.user_id) ?? [];
    if (!userTokens.length) noDevice.push(j.id);
    for (const token of userTokens) {
      messages.push({
        jobId: j.id,
        token,
        payload: { to: token, title: j.title, body: j.body, data: j.data, sound: 'default', channelId: 'default' },
      });
    }
  }

  const failed = new Map<number, string>();
  const deadTokens: string[] = [];

  for (let i = 0; i < messages.length; i += CHUNK) {
    const batch = messages.slice(i, i + CHUNK);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(batch.map((m) => m.payload)),
      });
      const json = await res.json();
      const tickets: Ticket[] = json.data ?? [];
      batch.forEach((m, k) => {
        const t = tickets[k];
        if (!t || t.status === 'error') {
          if (t?.details?.error === 'DeviceNotRegistered') deadTokens.push(m.token);
          else failed.set(m.jobId, t?.message ?? `HTTP ${res.status}`);
        }
      });
    } catch (e) {
      batch.forEach((m) => failed.set(m.jobId, String(e))); // retried next minute (max 3 attempts)
    }
  }

  const now = new Date().toISOString();
  const okIds = (jobs as Job[]).map((j) => j.id).filter((id) => !failed.has(id) && !noDevice.includes(id));
  if (okIds.length) await db.from('notification_queue').update({ sent_at: now, error: null }).in('id', okIds);
  if (noDevice.length) await db.from('notification_queue').update({ sent_at: now, error: 'no device' }).in('id', noDevice);
  for (const [id, err] of failed) await db.from('notification_queue').update({ error: err }).eq('id', id);
  if (deadTokens.length) await db.from('push_tokens').delete().in('token', deadTokens);

  return Response.json({ sent: okIds.length, failed: failed.size, noDevice: noDevice.length, pruned: deadTokens.length });
});
