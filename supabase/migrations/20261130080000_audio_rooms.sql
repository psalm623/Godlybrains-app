-- In-app audio rooms (LiveKit). An online event can use an audio room instead of an external link.

alter table public.events add column audio_room boolean not null default false;

-- Online/hybrid events need either a meeting link or the in-app audio room.
alter table public.events drop constraint events_check1;
alter table public.events add constraint events_online_needs_venue
  check (mode = 'in_person' or meeting_url is not null or audio_room);

-- list_events now returns audio_room (and who created the event, to mark hosts).
drop function public.list_events(boolean);
create function public.list_events(p_upcoming boolean default true) returns table (
  id uuid, chapter_id uuid, book_id uuid, title text, description text,
  starts_at timestamptz, ends_at timestamptz, mode public.event_mode,
  meeting_url text, location text, cancelled boolean,
  going_count bigint, maybe_count bigint, my_status public.rsvp_status,
  audio_room boolean, created_by uuid
)
language sql stable security invoker set search_path = '' as $$
  select e.id, e.chapter_id, e.book_id, e.title, e.description, e.starts_at, e.ends_at, e.mode,
         e.meeting_url, e.location, e.cancelled_at is not null,
         count(r.*) filter (where r.status = 'going'),
         count(r.*) filter (where r.status = 'maybe'),
         max(r.status::text) filter (where r.user_id = auth.uid())::public.rsvp_status,
         e.audio_room, e.created_by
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

-- Reminder text: point audio-room events at the app.
create or replace function public.enqueue_event_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.notification_queue (user_id, title, body, data, dedupe_key)
  select r.user_id,
         '⏰ Starting in 1 hour: ' || public.short(e.title, 60),
         case when e.audio_room then 'Join the audio room in the app.'
              when e.meeting_url is not null then 'Tap to open the event and join.'
              else coalesce(e.location, '') end,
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
