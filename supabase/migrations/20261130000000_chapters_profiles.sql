-- Step 1: campus chapters, user profiles, roles.

create type public.user_role as enum ('member', 'chapter_admin', 'admin');

create table public.chapters (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  campus      text not null,
  city        text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (name, campus)
);

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text,
  avatar_url    text,
  chapter_id    uuid references public.chapters (id) on delete set null,
  role          public.user_role not null default 'member',
  push_token    text,
  timezone      text not null default 'Africa/Lagos',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index profiles_chapter_id_idx on public.profiles (chapter_id);

-- Keep updated_at fresh.
create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();

-- Auto-create a profile when someone signs up.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Helpers used by RLS policies (security definer avoids recursive RLS on profiles).
create function public.current_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.current_chapter_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select chapter_id from public.profiles where id = auth.uid()
$$;

-- Users may not change their own role. Only admins can (or the service role).
create function public.guard_profile_role() returns trigger
language plpgsql as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and public.current_role() <> 'admin' then
    raise exception 'Only admins can change roles';
  end if;
  return new;
end $$;

create trigger profiles_guard_role before update on public.profiles
for each row execute function public.guard_profile_role();

-- RLS ---------------------------------------------------------------
alter table public.chapters enable row level security;
alter table public.profiles enable row level security;

create policy "chapters readable by signed-in users"
  on public.chapters for select to authenticated using (true);

create policy "admins manage chapters"
  on public.chapters for all to authenticated
  using (public.current_role() = 'admin')
  with check (public.current_role() = 'admin');

create policy "read own profile, chapter-mates, or as admin"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or chapter_id = public.current_chapter_id()
    or public.current_role() = 'admin'
  );

create policy "update own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "admins update any profile"
  on public.profiles for update to authenticated
  using (public.current_role() = 'admin');
