-- Role tightening: only the super admin ('admin') manages books, devotionals and
-- the resource centre. Chapter admins manage events for their own chapter and see
-- / coordinate only their own chapter's members.

-- Events keep the chapter-scoped rule under a clearer name.
create function public.can_manage_event(p_chapter uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'admin'
      or (public.current_role() = 'chapter_admin' and p_chapter is not null
          and p_chapter = public.current_chapter_id())
$$;
grant execute on function public.can_manage_event(uuid) to authenticated;

drop policy "leaders create events" on public.events;
drop policy "leaders update events" on public.events;
drop policy "leaders delete events" on public.events;
create policy "leaders create events" on public.events
  for insert to authenticated with check (public.can_manage_event(chapter_id));
create policy "leaders update events" on public.events
  for update to authenticated
  using (public.can_manage_event(chapter_id)) with check (public.can_manage_event(chapter_id));
create policy "leaders delete events" on public.events
  for delete to authenticated using (public.can_manage_event(chapter_id));

-- Devotionals: super admin only.
create or replace function public.can_author_devotional(p_chapter uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'admin'
$$;

create or replace function public.devotional_visible(d public.devotionals) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'admin'
      or ((d.chapter_id is null or d.chapter_id = public.current_chapter_id())
          and d.publish_date <= public.user_today(auth.uid()) + 3)
$$;

-- Chapter roster for leaders (RLS on profiles already limits chapter admins to their chapter).
create function public.list_members(p_chapter uuid default null) returns table (
  id uuid, full_name text, role public.user_role, chapter_id uuid, chapter_campus text,
  email text, joined_at timestamptz, current_streak int, last_read_day date
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.user_role := public.current_role();
  v_chapter uuid := case when v_role = 'admin' then p_chapter else public.current_chapter_id() end;
begin
  if v_role not in ('admin', 'chapter_admin') then raise exception 'Not allowed'; end if;
  return query
    select p.id, p.full_name, p.role, p.chapter_id, c.campus, u.email::text, p.created_at,
           coalesce(s.current_streak, 0), s.last_read_day
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.chapters c on c.id = p.chapter_id
    left join public.user_stats s on s.user_id = p.id
    where v_chapter is null or p.chapter_id = v_chapter
    order by p.full_name nulls last
    limit 1000;
end $$;
revoke all on function public.list_members(uuid) from public, anon;
grant execute on function public.list_members(uuid) to authenticated;

-- Godly Brains Resource Centre: books for sale (ordered via the bookhub website).
create table public.resource_books (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (length(title) between 1 and 200),
  author       text,
  description  text,
  price        text,                 -- free text, e.g. "₦3,500"
  cover_path   text,                 -- in the public 'covers' bucket
  order_url    text check (order_url is null or order_url ~* '^https://'),
  sort_order   int not null default 0,
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger resource_books_touch before update on public.resource_books
for each row execute function public.touch_updated_at();

alter table public.resource_books enable row level security;
create policy "read resource books" on public.resource_books
  for select to authenticated using (is_published or public.current_role() = 'admin');
create policy "admins manage resource books" on public.resource_books
  for all to authenticated
  using (public.current_role() = 'admin') with check (public.current_role() = 'admin');
grant select, insert, update, delete on public.resource_books to authenticated;
grant all on public.resource_books to service_role;
