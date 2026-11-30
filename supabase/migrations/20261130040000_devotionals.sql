-- Step 4: daily devotionals, member reflections, amens, and shared moderation (reports).

-- Can the current user moderate content written by p_author? (admins: all; chapter admins: their chapter)
create function public.can_moderate(p_author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'admin'
      or (public.current_role() = 'chapter_admin'
          and (select chapter_id from public.profiles where id = p_author) = public.current_chapter_id())
$$;

create table public.devotionals (
  id              uuid primary key default gen_random_uuid(),
  publish_date    date not null,
  chapter_id      uuid references public.chapters (id) on delete cascade,  -- null = everyone
  title           text not null check (length(title) between 1 and 200),
  scripture_ref   text not null check (length(scripture_ref) between 1 and 100),
  scripture_text  text,
  body            text not null check (length(body) between 1 and 20000),
  prayer          text,
  author_name     text,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique nulls not distinct (publish_date, chapter_id)
);

create index devotionals_date_idx on public.devotionals (publish_date desc);
create trigger devotionals_touch before update on public.devotionals
for each row execute function public.touch_updated_at();

create table public.reflections (
  id              uuid primary key,                        -- device-generated, idempotent sync
  devotional_id   uuid not null references public.devotionals (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  body            text not null check (length(body) between 1 and 4000),
  is_private      boolean not null default false,          -- private = journal entry, only the author sees it
  hidden_by       uuid references auth.users (id),         -- moderator hid it
  hidden_at       timestamptz,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index reflections_devotional_idx on public.reflections (devotional_id, created_at);
create trigger reflections_touch before update on public.reflections
for each row execute function public.touch_updated_at();

create table public.reflection_amens (
  reflection_id  uuid not null references public.reflections (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (reflection_id, user_id)
);

-- Generic reports table, reused by forums in step 5.
create type public.report_status as enum ('open', 'actioned', 'dismissed');
create table public.content_reports (
  id            uuid primary key default gen_random_uuid(),
  target_type   text not null check (target_type in ('reflection', 'post', 'thread')),
  target_id     uuid not null,
  reporter_id   uuid not null references auth.users (id) on delete cascade,
  reason        text not null check (length(reason) between 1 and 500),
  status        public.report_status not null default 'open',
  resolved_by   uuid references auth.users (id),
  resolved_at   timestamptz,
  created_at    timestamptz not null default now(),
  unique (target_type, target_id, reporter_id)
);

-- Visibility -------------------------------------------------------
-- Devotionals: global or your chapter, up to 3 days ahead (so the app can cache them for offline).
create function public.devotional_visible(d public.devotionals) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'admin'
      or (d.chapter_id = public.current_chapter_id() and public.current_role() = 'chapter_admin')
      or ((d.chapter_id is null or d.chapter_id = public.current_chapter_id())
          and d.publish_date <= public.user_today(auth.uid()) + 3)
$$;

create function public.can_author_devotional(p_chapter uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'admin'
      or (public.current_role() = 'chapter_admin' and p_chapter is not null
          and p_chapter = public.current_chapter_id())
$$;

alter table public.devotionals enable row level security;
alter table public.reflections enable row level security;
alter table public.reflection_amens enable row level security;
alter table public.content_reports enable row level security;

create policy "read visible devotionals" on public.devotionals
  for select to authenticated using (public.devotional_visible(devotionals));
create policy "authors write devotionals" on public.devotionals
  for insert to authenticated with check (public.can_author_devotional(chapter_id));
create policy "authors update devotionals" on public.devotionals
  for update to authenticated
  using (public.can_author_devotional(chapter_id)) with check (public.can_author_devotional(chapter_id));
create policy "authors delete devotionals" on public.devotionals
  for delete to authenticated using (public.can_author_devotional(chapter_id));

-- Reflections: own always; shared ones from your chapter unless hidden/deleted; moderators see hidden too.
create policy "read reflections" on public.reflections
  for select to authenticated using (
    user_id = auth.uid()
    or (deleted_at is null and not is_private and (
          (hidden_at is null and (select chapter_id from public.profiles p where p.id = user_id) = public.current_chapter_id())
          or public.can_moderate(user_id)))
  );

-- Members only create/edit their own; a moderator's hide goes through moderate_reflection().
create policy "write own reflections" on public.reflections
  for insert to authenticated with check (
    user_id = auth.uid()
    and hidden_at is null
    and exists (select 1 from public.devotionals d where d.id = devotional_id)  -- RLS: must be visible
  );
create policy "update own reflections" on public.reflections
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Authors can't un-hide their own hidden reflection.
create function public.guard_reflection_hide() returns trigger
language plpgsql as $$
begin
  if (new.hidden_at is distinct from old.hidden_at or new.hidden_by is distinct from old.hidden_by)
     and current_setting('app.moderating', true) is distinct from 'on' then
    raise exception 'Only moderators can change visibility';
  end if;
  return new;
end $$;
create trigger reflections_guard_hide before update on public.reflections
for each row execute function public.guard_reflection_hide();

create policy "read amens" on public.reflection_amens
  for select to authenticated using (exists (select 1 from public.reflections r where r.id = reflection_id));
create policy "add own amen" on public.reflection_amens
  for insert to authenticated with check (
    user_id = auth.uid() and exists (select 1 from public.reflections r where r.id = reflection_id));
create policy "remove own amen" on public.reflection_amens
  for delete to authenticated using (user_id = auth.uid());

create policy "file reports" on public.content_reports
  for insert to authenticated with check (reporter_id = auth.uid());
create policy "see own reports or moderate" on public.content_reports
  for select to authenticated using (
    reporter_id = auth.uid() or public.current_role() in ('admin', 'chapter_admin'));

-- RPCs ---------------------------------------------------------------
-- Reflections for one devotional with author name and amen counts (RLS applies: invoker).
create function public.list_reflections(p_devotional uuid) returns table (
  id uuid, user_id uuid, author_name text, body text, is_private boolean,
  hidden boolean, created_at timestamptz, amen_count bigint, amened_by_me boolean, is_mine boolean
)
language sql stable security invoker set search_path = '' as $$
  select r.id, r.user_id, coalesce(p.full_name, 'Reader'), r.body, r.is_private,
         r.hidden_at is not null, r.created_at,
         (select count(*) from public.reflection_amens a where a.reflection_id = r.id),
         exists (select 1 from public.reflection_amens a where a.reflection_id = r.id and a.user_id = auth.uid()),
         r.user_id = auth.uid()
  from public.reflections r
  left join public.profiles p on p.id = r.user_id
  where r.devotional_id = p_devotional and r.deleted_at is null
  order by r.created_at
$$;

-- Hide/unhide a reflection; also closes any open reports on it.
create function public.moderate_reflection(p_id uuid, p_hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_author uuid;
begin
  select user_id into v_author from public.reflections where id = p_id;
  if v_author is null or not public.can_moderate(v_author) then
    raise exception 'Not allowed';
  end if;
  perform set_config('app.moderating', 'on', true);
  update public.reflections
     set hidden_at = case when p_hide then now() end,
         hidden_by = case when p_hide then auth.uid() end
   where id = p_id;
  update public.content_reports
     set status = case when p_hide then 'actioned' else 'dismissed' end::public.report_status,
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = 'reflection' and target_id = p_id and status = 'open';
end $$;

-- Grants ------------------------------------------------------------
grant select, insert, update, delete on public.devotionals to authenticated;
grant select, insert, update on public.reflections to authenticated;
grant select, insert, delete on public.reflection_amens to authenticated;
grant select, insert on public.content_reports to authenticated;

revoke execute on function public.list_reflections(uuid) from public, anon;
revoke execute on function public.moderate_reflection(uuid, boolean) from public, anon;
grant execute on function public.list_reflections(uuid) to authenticated;
grant execute on function public.moderate_reflection(uuid, boolean) to authenticated;
grant execute on function public.can_moderate(uuid) to authenticated;
grant execute on function public.devotional_visible(public.devotionals) to authenticated;
grant execute on function public.can_author_devotional(uuid) to authenticated;
-- user_today is used inside devotional_visible (definer), no direct grant needed.
