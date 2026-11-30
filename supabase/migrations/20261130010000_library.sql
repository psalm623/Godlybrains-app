-- Step 2: e-library, per-chapter access, reading progress, bookmarks.

create type public.book_format as enum ('pdf', 'epub');
create type public.book_visibility as enum ('all', 'chapters');

create table public.books (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  author        text not null,
  description   text,
  format        public.book_format not null default 'pdf',
  file_path     text not null unique,     -- object path in the private "books" bucket
  cover_path    text,                     -- object path in the public "covers" bucket
  page_count    int,
  visibility    public.book_visibility not null default 'all',
  is_published  boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger books_touch before update on public.books
for each row execute function public.touch_updated_at();

-- When visibility = 'chapters', only these chapters can see the book.
create table public.book_chapter_access (
  book_id     uuid not null references public.books (id) on delete cascade,
  chapter_id  uuid not null references public.chapters (id) on delete cascade,
  primary key (book_id, chapter_id)
);

create function public.can_read_book(b public.books) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'admin'
      or (b.is_published and (
            b.visibility = 'all'
            or exists (
              select 1 from public.book_chapter_access a
              where a.book_id = b.id and a.chapter_id = public.current_chapter_id()
            )))
$$;

create table public.reading_progress (
  user_id      uuid not null references auth.users (id) on delete cascade,
  book_id      uuid not null references public.books (id) on delete cascade,
  page         int not null check (page >= 1),
  total_pages  int not null check (total_pages >= 1),
  percent      numeric(5,2) generated always as
                 (least(100, round(page * 100.0 / total_pages, 2))) stored,
  finished_at  timestamptz,
  updated_at   timestamptz not null,       -- set by the device, used for last-write-wins
  primary key (user_id, book_id)
);

create table public.bookmarks (
  id          uuid primary key,            -- generated on device so offline creates sync idempotently
  user_id     uuid not null references auth.users (id) on delete cascade,
  book_id     uuid not null references public.books (id) on delete cascade,
  page        int not null check (page >= 1),
  note        text,
  deleted_at  timestamptz,                 -- soft delete so removals sync across devices
  updated_at  timestamptz not null
);

create index bookmarks_user_book_idx on public.bookmarks (user_id, book_id);

-- Offline sync: only accept a row if it is newer than what the server has.
create function public.sync_reading_progress(
  p_book_id uuid, p_page int, p_total_pages int, p_updated_at timestamptz
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.reading_progress as rp (user_id, book_id, page, total_pages, updated_at, finished_at)
  values (auth.uid(), p_book_id, p_page, p_total_pages, p_updated_at,
          case when p_page >= p_total_pages then p_updated_at end)
  on conflict (user_id, book_id) do update
    set page = excluded.page,
        total_pages = excluded.total_pages,
        updated_at = excluded.updated_at,
        finished_at = coalesce(rp.finished_at, excluded.finished_at)
    where rp.updated_at < excluded.updated_at;
end $$;

create function public.sync_bookmark(
  p_id uuid, p_book_id uuid, p_page int, p_note text,
  p_deleted_at timestamptz, p_updated_at timestamptz
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.bookmarks as bm (id, user_id, book_id, page, note, deleted_at, updated_at)
  values (p_id, auth.uid(), p_book_id, p_page, p_note, p_deleted_at, p_updated_at)
  on conflict (id) do update
    set page = excluded.page,
        note = excluded.note,
        deleted_at = excluded.deleted_at,
        updated_at = excluded.updated_at
    where bm.updated_at < excluded.updated_at and bm.user_id = auth.uid();
end $$;

-- RLS ---------------------------------------------------------------
alter table public.books enable row level security;
alter table public.book_chapter_access enable row level security;
alter table public.reading_progress enable row level security;
alter table public.bookmarks enable row level security;

create policy "read visible books" on public.books
  for select to authenticated using (public.can_read_book(books));
create policy "admins manage books" on public.books
  for all to authenticated
  using (public.current_role() = 'admin') with check (public.current_role() = 'admin');

create policy "admins manage book access" on public.book_chapter_access
  for all to authenticated
  using (public.current_role() = 'admin') with check (public.current_role() = 'admin');

create policy "own progress" on public.reading_progress
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.books b where b.id = book_id)  -- RLS-filtered: must be readable
  );

create policy "own bookmarks" on public.bookmarks
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.books b where b.id = book_id)
  );

-- Storage -----------------------------------------------------------
insert into storage.buckets (id, name, public) values
  ('books', 'books', false),
  ('covers', 'covers', true)
on conflict (id) do nothing;

-- Signed URLs for a book file can only be created by users who can see the book.
create policy "download readable books" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'books'
    and exists (select 1 from public.books b where b.file_path = storage.objects.name)
  );

create policy "admins upload books and covers" on storage.objects
  for all to authenticated
  using (bucket_id in ('books', 'covers') and public.current_role() = 'admin')
  with check (bucket_id in ('books', 'covers') and public.current_role() = 'admin');
