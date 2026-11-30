-- Step 3: reading sessions, daily totals, streaks with freezes, badges, chapter leaderboard.
-- All scoring happens here, never on the device.

-- A day "counts" toward the streak once the reader has this much active reading.
create function public.qualifying_seconds() returns int language sql immutable as $$ select 300 $$; -- 5 minutes

create table public.reading_sessions (
  id           uuid primary key,              -- generated on device; idempotent sync
  user_id      uuid not null references auth.users (id) on delete cascade,
  book_id      uuid not null references public.books (id) on delete cascade,
  started_at   timestamptz not null,
  ended_at     timestamptz not null,
  active_seconds int not null,
  pages_read   int not null,                  -- new pages reached in this session
  day          date not null,                 -- local date in the user's timezone
  created_at   timestamptz not null default now(),
  check (ended_at >= started_at),
  check (active_seconds between 0 and 14400),
  check (pages_read between 0 and 2000)
);

create index reading_sessions_user_day_idx on public.reading_sessions (user_id, day);
create index reading_sessions_user_book_idx on public.reading_sessions (user_id, book_id);

create table public.daily_reading (
  user_id   uuid not null references auth.users (id) on delete cascade,
  day       date not null,
  seconds   int not null default 0,
  pages     int not null default 0,
  primary key (user_id, day)
);

create table public.user_stats (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  current_streak   int not null default 0,
  longest_streak   int not null default 0,
  freezes          int not null default 0,     -- available streak freezes (max 2)
  last_read_day    date,
  total_seconds    bigint not null default 0,
  total_pages      bigint not null default 0,
  books_finished   int not null default 0,
  updated_at       timestamptz not null default now()
);

create table public.badges (
  code         text primary key,
  name         text not null,
  description  text not null,
  icon         text not null,                  -- emoji for now
  sort         int not null
);

create table public.user_badges (
  user_id     uuid not null references auth.users (id) on delete cascade,
  badge_code  text not null references public.badges (code) on delete cascade,
  awarded_at  timestamptz not null default now(),
  primary key (user_id, badge_code)
);

insert into public.badges (code, name, description, icon, sort) values
  ('first_session', 'First Steps',     'Finish your first reading session',     '📖', 10),
  ('streak_3',      'Kindled',         'Read 3 days in a row',                  '🔥', 20),
  ('streak_7',      'Faithful Week',   'Read 7 days in a row',                  '🕯️', 30),
  ('streak_30',     'Steadfast',       'Read 30 days in a row',                 '⛰️', 40),
  ('pages_100',     'Page Turner',     'Read 100 pages',                        '📄', 50),
  ('pages_1000',    'Deep Reader',     'Read 1,000 pages',                      '📚', 60),
  ('book_1',        'Finisher',        'Finish your first book',                '🏁', 70),
  ('book_5',        'Bookworm',        'Finish 5 books',                        '🐛', 80);

-- Today's date for a user, in their timezone.
create function public.user_today(p_user uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce(
           (select timezone from public.profiles where id = p_user), 'UTC'))::date
$$;

-- Recompute streak, freezes, totals and badges from history.
-- It's a pure function of the data, so late offline syncs give the right answer.
--
-- Streak rules: walking forward day by day, a qualifying day extends the streak.
-- Every 7 consecutive qualifying days earns a freeze (max 2). A missed day spends
-- a freeze if one is available; otherwise the streak resets. Today not having been
-- read yet never breaks the streak.
create function public.recompute_user_stats(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today    date := public.user_today(p_user);
  v_first    date;
  v_day      date;
  v_streak   int := 0;
  v_run      int := 0;      -- consecutive real reading days, for earning freezes
  v_longest  int := 0;
  v_freezes  int := 0;
  v_last     date;
  v_read     boolean;
  v_finished int;
begin
  select min(day), max(day) into v_first, v_last
  from public.daily_reading
  where user_id = p_user and seconds >= public.qualifying_seconds();

  if v_first is not null then
    v_day := v_first;
    while v_day <= v_today loop
      v_read := exists (
        select 1 from public.daily_reading
        where user_id = p_user and day = v_day and seconds >= public.qualifying_seconds());
      if v_read then
        v_streak := v_streak + 1;
        v_run := v_run + 1;
        if v_run % 7 = 0 then v_freezes := least(2, v_freezes + 1); end if;
      elsif v_day = v_today then
        null; -- still time to read today
      elsif v_freezes > 0 then
        v_freezes := v_freezes - 1;  -- freeze protects the streak but doesn't extend it
        v_run := 0;
      else
        v_streak := 0;
        v_run := 0;
      end if;
      v_longest := greatest(v_longest, v_streak);
      v_day := v_day + 1;
    end loop;
  end if;

  -- A book counts as finished only if the last page was reached AND sessions
  -- actually covered at least half of it, so jumping to the end doesn't count.
  select count(*) into v_finished
  from public.reading_progress rp
  where rp.user_id = p_user
    and rp.finished_at is not null
    and (select coalesce(sum(s.pages_read), 0) from public.reading_sessions s
         where s.user_id = p_user and s.book_id = rp.book_id) >= rp.total_pages * 0.5;

  insert into public.user_stats as us
    (user_id, current_streak, longest_streak, freezes, last_read_day,
     total_seconds, total_pages, books_finished, updated_at)
  select p_user, v_streak, v_longest, v_freezes, v_last,
         coalesce(sum(seconds), 0), coalesce(sum(pages), 0), v_finished, now()
  from public.daily_reading where user_id = p_user
  on conflict (user_id) do update set
    current_streak = excluded.current_streak,
    longest_streak = excluded.longest_streak,
    freezes        = excluded.freezes,
    last_read_day  = excluded.last_read_day,
    total_seconds  = excluded.total_seconds,
    total_pages    = excluded.total_pages,
    books_finished = excluded.books_finished,
    updated_at     = now();

  insert into public.user_badges (user_id, badge_code)
  select p_user, b.code
  from public.user_stats s, public.badges b
  where s.user_id = p_user
    and case b.code
          when 'first_session' then exists (select 1 from public.reading_sessions where user_id = p_user)
          when 'streak_3'   then s.longest_streak >= 3
          when 'streak_7'   then s.longest_streak >= 7
          when 'streak_30'  then s.longest_streak >= 30
          when 'pages_100'  then s.total_pages >= 100
          when 'pages_1000' then s.total_pages >= 1000
          when 'book_1'     then s.books_finished >= 1
          when 'book_5'     then s.books_finished >= 5
          else false
        end
  on conflict do nothing;
end $$;

-- Device -> server. Rejects implausible sessions instead of trusting the client.
create function public.sync_reading_session(
  p_id uuid, p_book_id uuid, p_started_at timestamptz, p_ended_at timestamptz,
  p_active_seconds int, p_pages_read int
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_tz   text;
  v_wall int;
  v_secs int;
  v_pages int;
  v_day  date;
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.reading_sessions where id = p_id) then return; end if; -- already synced

  -- Must be a book the user can actually see.
  if not exists (select 1 from public.books b where b.id = p_book_id and public.can_read_book(b)) then
    raise exception 'Unknown book';
  end if;

  -- Timestamps must be in the recent past (offline window of 14 days).
  if p_ended_at > now() + interval '5 minutes'
     or p_started_at < now() - interval '14 days'
     or p_ended_at < p_started_at then
    raise exception 'Implausible session time';
  end if;

  -- Active time can't exceed wall-clock time; pages can't outpace ~1 per 6 seconds.
  v_wall  := extract(epoch from (p_ended_at - p_started_at))::int;
  v_secs  := greatest(0, least(p_active_seconds, v_wall, 14400));
  v_pages := greatest(0, least(p_pages_read, v_secs / 6 + 1));

  select coalesce(timezone, 'UTC') into v_tz from public.profiles where id = v_user;
  v_day := (p_started_at at time zone v_tz)::date;

  insert into public.reading_sessions (id, user_id, book_id, started_at, ended_at, active_seconds, pages_read, day)
  values (p_id, v_user, p_book_id, p_started_at, p_ended_at, v_secs, v_pages, v_day);

  insert into public.daily_reading as d (user_id, day, seconds, pages)
  values (v_user, v_day, v_secs, v_pages)
  on conflict (user_id, day) do update
    set seconds = d.seconds + excluded.seconds,
        pages   = d.pages + excluded.pages;

  perform public.recompute_user_stats(v_user);
end $$;

-- Recomputes first so the streak is correct even after days of not reading.
create function public.get_my_stats() returns json
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date;
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  perform public.recompute_user_stats(v_user);
  v_today := public.user_today(v_user);
  return json_build_object(
    'today', v_today,
    'stats', (select row_to_json(s) from public.user_stats s where s.user_id = v_user),
    'week', (
      select json_agg(json_build_object('day', g.day, 'seconds', coalesce(d.seconds, 0), 'pages', coalesce(d.pages, 0)) order by g.day)
      from (select generate_series(v_today - 6, v_today, interval '1 day')::date as day) g
      left join public.daily_reading d on d.user_id = v_user and d.day = g.day
    ),
    'badges', (
      select json_agg(json_build_object(
        'code', b.code, 'name', b.name, 'description', b.description, 'icon', b.icon,
        'awarded_at', ub.awarded_at) order by b.sort)
      from public.badges b
      left join public.user_badges ub on ub.badge_code = b.code and ub.user_id = v_user
    ),
    'qualifying_seconds', public.qualifying_seconds()
  );
end $$;

-- Top readers in the caller's chapter over the last 7 days.
create function public.chapter_leaderboard() returns table (
  user_id uuid, full_name text, week_seconds bigint, current_streak int, is_me boolean
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name,
         coalesce(sum(d.seconds), 0) as week_seconds,
         coalesce(max(s.current_streak), 0) as current_streak,
         p.id = auth.uid()
  from public.profiles p
  left join public.daily_reading d
    on d.user_id = p.id and d.day > public.user_today(p.id) - 7
  left join public.user_stats s on s.user_id = p.id
  where p.chapter_id = public.current_chapter_id()
  group by p.id, p.full_name
  having coalesce(sum(d.seconds), 0) > 0 or p.id = auth.uid()
  order by week_seconds desc
  limit 20
$$;

-- RLS: users read their own rows; all writes go through the functions above.
alter table public.reading_sessions enable row level security;
alter table public.daily_reading enable row level security;
alter table public.user_stats enable row level security;
alter table public.badges enable row level security;
alter table public.user_badges enable row level security;

create policy "own sessions" on public.reading_sessions for select to authenticated using (user_id = auth.uid());
create policy "own daily" on public.daily_reading for select to authenticated using (user_id = auth.uid());
create policy "own stats" on public.user_stats for select to authenticated using (user_id = auth.uid());
create policy "badges readable" on public.badges for select to authenticated using (true);
create policy "own badges" on public.user_badges for select to authenticated using (user_id = auth.uid());

grant select on public.reading_sessions, public.daily_reading, public.user_stats,
                public.badges, public.user_badges to authenticated;

revoke execute on function public.recompute_user_stats(uuid) from public, anon, authenticated;
revoke execute on function public.user_today(uuid) from public, anon, authenticated;
revoke execute on function public.sync_reading_session(uuid, uuid, timestamptz, timestamptz, int, int) from public, anon;
revoke execute on function public.get_my_stats() from public, anon;
revoke execute on function public.chapter_leaderboard() from public, anon;
grant execute on function public.sync_reading_session(uuid, uuid, timestamptz, timestamptz, int, int) to authenticated;
grant execute on function public.get_my_stats() to authenticated;
grant execute on function public.chapter_leaderboard() to authenticated;

-- Sessions now drive "finished" too: recompute when progress marks a book finished.
create function public.on_progress_finished() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.finished_at is not null and (tg_op = 'INSERT' or old.finished_at is null) then
    perform public.recompute_user_stats(new.user_id);
  end if;
  return new;
end $$;

create trigger reading_progress_finished after insert or update on public.reading_progress
for each row execute function public.on_progress_finished();
