-- Step 7: live events (v1 = schedule, RSVPs and external meeting links; in-app audio rooms later).

create type public.event_mode as enum ('online', 'in_person', 'hybrid');
create type public.rsvp_status as enum ('going', 'maybe', 'no');

create table public.events (
  id             uuid primary key default gen_random_uuid(),
  chapter_id     uuid references public.chapters (id) on delete cascade,   -- null = every chapter
  book_id        uuid references public.books (id) on delete set null,     -- e.g. a monthly book review
  title          text not null check (length(title) between 3 and 140),
  description    text check (length(description) <= 4000),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  mode           public.event_mode not null default 'online',
  meeting_url    text check (meeting_url is null or meeting_url ~* '^https://'),
  location       text check (length(location) <= 200),
  created_by     uuid references auth.users (id) on delete set null,
  cancelled_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (ends_at > starts_at),
  check (mode = 'in_person' or meeting_url is not null),
  check (mode = 'online' or location is not null)
);
create index events_starts_idx on public.events (starts_at);
create trigger events_touch before update on public.events
for each row execute function public.touch_updated_at();

create table public.event_rsvps (
  event_id    uuid not null references public.events (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  status      public.rsvp_status not null,
  updated_at  timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- Who can see / manage ---------------------------------------------------
create function public.can_view_event(p_chapter uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_chapter is null or p_chapter = public.current_chapter_id() or public.current_role() = 'admin'
$$;

alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;

create policy "view events" on public.events
  for select to authenticated using (public.can_view_event(chapter_id));
-- Same authoring rule as devotionals: admins anywhere, chapter admins for their own chapter.
create policy "leaders create events" on public.events
  for insert to authenticated with check (public.can_author_devotional(chapter_id));
create policy "leaders update events" on public.events
  for update to authenticated
  using (public.can_author_devotional(chapter_id)) with check (public.can_author_devotional(chapter_id));
create policy "leaders delete events" on public.events
  for delete to authenticated using (public.can_author_devotional(chapter_id));

create policy "view rsvps" on public.event_rsvps
  for select to authenticated using (exists (select 1 from public.events e where e.id = event_id));
create policy "own rsvp" on public.event_rsvps
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.events e where e.id = event_id and e.cancelled_at is null and e.ends_at > now()));
create policy "change own rsvp" on public.event_rsvps
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "remove own rsvp" on public.event_rsvps
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.events to authenticated;
grant select, insert, update, delete on public.event_rsvps to authenticated;

-- Listing with counts and the caller's RSVP --------------------------------
create function public.list_events(p_upcoming boolean default true) returns table (
  id uuid, chapter_id uuid, book_id uuid, title text, description text,
  starts_at timestamptz, ends_at timestamptz, mode public.event_mode,
  meeting_url text, location text, cancelled boolean,
  going_count bigint, maybe_count bigint, my_status public.rsvp_status
)
language sql stable security invoker set search_path = '' as $$
  select e.id, e.chapter_id, e.book_id, e.title, e.description, e.starts_at, e.ends_at, e.mode,
         e.meeting_url, e.location, e.cancelled_at is not null,
         count(r.*) filter (where r.status = 'going'),
         count(r.*) filter (where r.status = 'maybe'),
         max(r.status::text) filter (where r.user_id = auth.uid())::public.rsvp_status
  from public.events e
  left join public.event_rsvps r on r.event_id = e.id
  where case when p_upcoming then e.ends_at > now() else e.ends_at <= now() end
  group by e.id
  order by case when p_upcoming then e.starts_at end asc,
           case when not p_upcoming then e.starts_at end desc
  limit 100
$$;
revoke execute on function public.list_events(boolean) from public, anon;
grant execute on function public.list_events(boolean) to authenticated;
grant execute on function public.can_view_event(uuid) to authenticated;

-- Notifications (reuse the step 6 queue) -----------------------------------
create function public.event_when(p_start timestamptz, p_tz text) returns text
language sql stable as $$
  select to_char(p_start at time zone p_tz, 'Dy DD Mon, HH12:MI AM')
$$;

-- New event: tell the chapter (or everyone, for global events).
create function public.enqueue_new_event_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notification_queue (user_id, title, body, data, dedupe_key)
  select pr.id,
         '📅 New event: ' || public.short(new.title, 60),
         public.event_when(new.starts_at, pr.timezone)
           || case new.mode when 'online' then ' · Online' when 'hybrid' then ' · Online & ' || coalesce(new.location, '')
                            else ' · ' || coalesce(new.location, '') end,
         jsonb_build_object('url', '/event/' || new.id),
         'event-new:' || new.id || ':' || pr.id
  from public.profiles pr
  where (new.chapter_id is null or pr.chapter_id = new.chapter_id)
    and pr.id is distinct from new.created_by
    and public.wants(pr.id, 'events')
    and new.starts_at > now()
  on conflict (dedupe_key) do nothing;
  return new;
end $$;
create trigger events_new_push after insert on public.events
for each row execute function public.enqueue_new_event_push();

-- Cancellations: tell people who said going/maybe.
create function public.enqueue_cancel_event_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.cancelled_at is not null and old.cancelled_at is null then
    insert into public.notification_queue (user_id, title, body, data, dedupe_key)
    select r.user_id, '❌ Event cancelled', new.title, jsonb_build_object('url', '/event/' || new.id),
           'event-cancel:' || new.id || ':' || r.user_id
    from public.event_rsvps r
    where r.event_id = new.id and r.status in ('going', 'maybe')
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end $$;
create trigger events_cancel_push after update on public.events
for each row execute function public.enqueue_cancel_event_push();

-- One hour before: remind people who said going/maybe. Runs every 5 minutes.
create function public.enqueue_event_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.notification_queue (user_id, title, body, data, dedupe_key)
  select r.user_id,
         '⏰ Starting in 1 hour: ' || public.short(e.title, 60),
         case when e.meeting_url is not null then 'Tap to open the event and join.' else coalesce(e.location, '') end,
         jsonb_build_object('url', '/event/' || e.id),
         'event-remind:' || e.id || ':' || r.user_id
  from public.events e
  join public.event_rsvps r on r.event_id = e.id and r.status in ('going', 'maybe')
  where e.cancelled_at is null
    and e.starts_at between now() + interval '55 minutes' and now() + interval '65 minutes'
    and public.wants(r.user_id, 'events')
  on conflict (dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.enqueue_event_reminders() from public, anon, authenticated;
select cron.schedule('enqueue-event-reminders', '*/5 * * * *', $$select public.enqueue_event_reminders()$$);

-- New pref key defaults to on for everyone.
update public.profiles set notification_prefs = notification_prefs || '{"events": true}'::jsonb
where not notification_prefs ? 'events';
alter table public.profiles alter column notification_prefs
  set default '{"devotional": true, "replies": true, "chapter": true, "events": true}'::jsonb;
