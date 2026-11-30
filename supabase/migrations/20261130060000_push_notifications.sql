-- Step 6: push notifications.
-- Events enqueue rows in notification_queue; the push-dispatch Edge Function (called by pg_cron
-- every minute) sends them through the Expo push service and prunes dead tokens.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- One row per device.
create table public.push_tokens (
  token       text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  platform    text not null check (platform in ('ios', 'android')),
  updated_at  timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.profiles
  add column notification_prefs jsonb not null
  default '{"devotional": true, "replies": true, "chapter": true}'::jsonb;

create table public.notification_queue (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null,
  body        text not null,
  data        jsonb not null default '{}'::jsonb,   -- e.g. {"url": "/thread/<id>"} for tap-to-open
  dedupe_key  text unique,                           -- stops duplicates (e.g. one devotional push per user per day)
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  attempts    int not null default 0,
  error       text
);
create index notification_queue_pending_idx on public.notification_queue (created_at) where sent_at is null;

-- RLS: users manage their own tokens; the queue is server-only.
alter table public.push_tokens enable row level security;
alter table public.notification_queue enable row level security;

create policy "own tokens" on public.push_tokens
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_tokens to authenticated;

create function public.wants(p_user uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (notification_prefs ->> p_kind)::boolean from public.profiles where id = p_user), true)
$$;

create function public.short(p text, n int default 120) returns text
language sql immutable as $$
  select case when length(p) > n then left(p, n - 1) || '…' else p end
$$;

-- Register this device's token (re-assigns it if another account used the phone before).
create function public.register_push_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, updated_at = now();
end $$;
revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- Replies: notify the thread author and earlier participants (not the replier).
create function public.enqueue_reply_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_title  text;
  v_author text;
begin
  if new.is_opening then return new; end if;
  select t.title into v_title from public.forum_threads t where t.id = new.thread_id;
  select coalesce(full_name, 'Someone') into v_author from public.profiles where id = new.author_id;

  insert into public.notification_queue (user_id, title, body, data)
  select distinct p.author_id,
         v_author || ' replied in "' || public.short(v_title, 50) || '"',
         public.short(new.body),
         jsonb_build_object('url', '/thread/' || new.thread_id)
  from public.forum_posts p
  where p.thread_id = new.thread_id
    and p.author_id <> new.author_id
    and p.deleted_at is null
    and public.wants(p.author_id, 'replies');
  return new;
end $$;
create trigger forum_posts_push after insert on public.forum_posts
for each row execute function public.enqueue_reply_push();

-- Chapter announcements: a leader's new thread on a chapter board notifies that chapter.
create function public.enqueue_chapter_thread_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_chapter uuid;
  v_role    public.user_role;
begin
  select b.chapter_id into v_chapter from public.forum_boards b where b.id = new.board_id and b.kind = 'chapter';
  select role into v_role from public.profiles where id = new.author_id;
  if v_chapter is null or v_role = 'member' then return new; end if;

  insert into public.notification_queue (user_id, title, body, data)
  select pr.id, '📣 Chapter announcement', public.short(new.title),
         jsonb_build_object('url', '/thread/' || new.id)
  from public.profiles pr
  where pr.chapter_id = v_chapter and pr.id <> new.author_id and public.wants(pr.id, 'chapter');
  return new;
end $$;
create trigger forum_threads_push after insert on public.forum_threads
for each row execute function public.enqueue_chapter_thread_push();

-- Morning devotional: run hourly; picks users whose local time is 07:xx and who have a device.
create function public.enqueue_devotional_pushes() returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.notification_queue (user_id, title, body, data, dedupe_key)
  select pr.id,
         '☀️ Word for today: ' || d.title,
         d.scripture_ref || coalesce(' — ' || public.short(d.scripture_text, 90), ''),
         jsonb_build_object('url', '/devotional/' || d.id),
         'devotional:' || pr.id || ':' || d.publish_date
  from public.profiles pr
  join lateral (
    -- chapter devotional wins over the global one for the same day
    select dv.* from public.devotionals dv
    where dv.publish_date = (now() at time zone pr.timezone)::date
      and (dv.chapter_id is null or dv.chapter_id = pr.chapter_id)
    order by dv.chapter_id nulls last
    limit 1
  ) d on true
  where extract(hour from now() at time zone pr.timezone) = 7
    and public.wants(pr.id, 'devotional')
    and exists (select 1 from public.push_tokens t where t.user_id = pr.id)
  on conflict (dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.enqueue_devotional_pushes() from public, anon, authenticated;

-- Hand pending messages to the dispatcher (service role only).
create function public.claim_pending_pushes(p_limit int default 500) returns table (
  id bigint, user_id uuid, title text, body text, data jsonb
)
language sql security definer set search_path = '' as $$
  update public.notification_queue q
     set attempts = attempts + 1
   where q.id in (
     select id from public.notification_queue
     where sent_at is null and attempts < 3 and created_at > now() - interval '1 day'
     order by created_at limit p_limit
     for update skip locked)
  returning q.id, q.user_id, q.title, q.body, q.data
$$;
revoke execute on function public.claim_pending_pushes(int) from public, anon, authenticated;

-- Housekeeping: keep a week of history.
create function public.prune_notifications() returns void
language sql security definer set search_path = '' as $$
  delete from public.notification_queue where created_at < now() - interval '7 days';
$$;
revoke execute on function public.prune_notifications() from public, anon, authenticated;

-- Schedules. The dispatcher URL and shared secret live in Vault (see push setup notes).
select cron.schedule('enqueue-devotional-pushes', '0 * * * *', $$select public.enqueue_devotional_pushes()$$);
select cron.schedule('prune-notifications', '30 3 * * *', $$select public.prune_notifications()$$);
select cron.schedule('push-dispatch', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')),
    body := '{}'::jsonb
  )
  where exists (select 1 from public.notification_queue where sent_at is null and attempts < 3)
    and exists (select 1 from vault.decrypted_secrets where name = 'push_dispatch_url')
$$);
