-- Step 5: discussion forums with chapter-only boards, book boards, reactions, realtime and moderation.

create type public.board_kind as enum ('general', 'chapter', 'book');

create table public.forum_boards (
  id           uuid primary key default gen_random_uuid(),
  kind         public.board_kind not null,
  name         text not null,
  description  text,
  chapter_id   uuid unique references public.chapters (id) on delete cascade,
  book_id      uuid unique references public.books (id) on delete cascade,
  sort         int not null default 100,
  created_at   timestamptz not null default now(),
  check ((kind = 'chapter') = (chapter_id is not null)),
  check ((kind = 'book') = (book_id is not null))
);

create table public.forum_threads (
  id            uuid primary key default gen_random_uuid(),
  board_id      uuid not null references public.forum_boards (id) on delete cascade,
  author_id     uuid not null references public.profiles (id) on delete cascade,
  title         text not null check (length(title) between 3 and 160),
  pinned        boolean not null default false,
  locked        boolean not null default false,
  post_count    int not null default 0,
  last_post_at  timestamptz not null default now(),
  hidden_at     timestamptz,
  hidden_by     uuid references auth.users (id),
  deleted_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index forum_threads_board_idx on public.forum_threads (board_id, pinned desc, last_post_at desc);

create table public.forum_posts (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.forum_threads (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  body        text not null check (length(body) between 1 and 8000),
  is_opening  boolean not null default false,
  hidden_at   timestamptz,
  hidden_by   uuid references auth.users (id),
  deleted_at  timestamptz,
  edited_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index forum_posts_thread_idx on public.forum_posts (thread_id, created_at);
create index forum_posts_author_recent_idx on public.forum_posts (author_id, created_at desc);

create table public.post_reactions (
  post_id     uuid not null references public.forum_posts (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  emoji       text not null check (emoji in ('🙏', '❤️', '🔥', '💡')),
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id, emoji)
);

-- Boards: starter general boards, one per chapter, one per book (kept in sync by triggers).
insert into public.forum_boards (kind, name, description, sort) values
  ('general', 'Introductions', 'Say hello to Godly Brain readers on every campus.', 10),
  ('general', 'Prayer Requests', 'Share what you''d like others to pray about.', 20),
  ('general', 'Book Suggestions', 'Recommend books for the library.', 30);

insert into public.forum_boards (kind, name, description, chapter_id, sort)
select 'chapter', c.campus || ' Chapter', 'Members-only board for ' || c.name || '.', c.id, 0
from public.chapters c;

insert into public.forum_boards (kind, name, description, book_id, sort)
select 'book', b.title, 'Discuss ' || b.title || ' by ' || b.author || '.', b.id, 200
from public.books b;

create function public.create_chapter_board() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.forum_boards (kind, name, description, chapter_id, sort)
  values ('chapter', new.campus || ' Chapter', 'Members-only board for ' || new.name || '.', new.id, 0)
  on conflict (chapter_id) do nothing;
  return new;
end $$;
create trigger chapters_board after insert on public.chapters
for each row execute function public.create_chapter_board();

create function public.create_book_board() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.forum_boards (kind, name, description, book_id, sort)
  values ('book', new.title, 'Discuss ' || new.title || ' by ' || new.author || '.', new.id, 200)
  on conflict (book_id) do nothing;
  return new;
end $$;
create trigger books_board after insert on public.books
for each row execute function public.create_book_board();

-- Visibility helpers --------------------------------------------------
create function public.can_view_board(p_board uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.forum_boards b
    where b.id = p_board and (
      public.current_role() = 'admin'
      or b.kind = 'general'
      or (b.kind = 'chapter' and b.chapter_id = public.current_chapter_id())
      or (b.kind = 'book' and exists (
            select 1 from public.books bk where bk.id = b.book_id and public.can_read_book(bk)))
    ))
$$;

-- Moderators: admins everywhere; chapter admins on their chapter's board and over their own members.
create function public.can_moderate_thread(p_thread uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'admin'
      or (public.current_role() = 'chapter_admin' and exists (
            select 1 from public.forum_threads t
            join public.forum_boards b on b.id = t.board_id
            where t.id = p_thread
              and (b.chapter_id = public.current_chapter_id() or public.can_moderate(t.author_id))))
$$;

create function public.can_view_thread(p_thread uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.forum_threads t
    where t.id = p_thread and t.deleted_at is null
      and public.can_view_board(t.board_id)
      and (t.hidden_at is null or t.author_id = auth.uid() or public.can_moderate_thread(t.id)))
$$;

-- RLS ---------------------------------------------------------------
alter table public.forum_boards enable row level security;
alter table public.forum_threads enable row level security;
alter table public.forum_posts enable row level security;
alter table public.post_reactions enable row level security;

create policy "view boards" on public.forum_boards
  for select to authenticated using (public.can_view_board(id));
create policy "admins manage boards" on public.forum_boards
  for all to authenticated
  using (public.current_role() = 'admin') with check (public.current_role() = 'admin');

create policy "view threads" on public.forum_threads
  for select to authenticated using (public.can_view_thread(id));

create policy "view posts" on public.forum_posts
  for select to authenticated using (
    public.can_view_thread(thread_id)
    and deleted_at is null
    and (hidden_at is null or author_id = auth.uid() or public.can_moderate_thread(thread_id)));

-- Replies: thread visible and not locked (moderators can still post in locked threads).
create policy "reply to threads" on public.forum_posts
  for insert to authenticated with check (
    author_id = auth.uid()
    and not is_opening
    and hidden_at is null and deleted_at is null
    and public.can_view_thread(thread_id)
    and (not (select locked from public.forum_threads where id = thread_id)
         or public.can_moderate_thread(thread_id)));

-- Authors edit or soft-delete their own posts. Moderation fields are guarded by a trigger.
create policy "edit own posts" on public.forum_posts
  for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());

create policy "view reactions" on public.post_reactions
  for select to authenticated using (exists (select 1 from public.forum_posts p where p.id = post_id));
create policy "add own reactions" on public.post_reactions
  for insert to authenticated with check (
    user_id = auth.uid() and exists (select 1 from public.forum_posts p where p.id = post_id));
create policy "remove own reactions" on public.post_reactions
  for delete to authenticated using (user_id = auth.uid());

-- Triggers ------------------------------------------------------------
-- Rate limit: at most 8 posts per minute per user.
create function public.forum_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.forum_posts
      where author_id = new.author_id and created_at > now() - interval '1 minute') >= 8 then
    raise exception 'You''re posting too fast. Please wait a minute.' using errcode = 'P0429';
  end if;
  return new;
end $$;
create trigger forum_posts_rate_limit before insert on public.forum_posts
for each row execute function public.forum_rate_limit();

-- Members can only change body / deleted_at on their own posts; everything else is moderator-only.
create function public.guard_post_update() returns trigger
language plpgsql as $$
begin
  if current_setting('app.moderating', true) is distinct from 'on' then
    if new.hidden_at is distinct from old.hidden_at or new.hidden_by is distinct from old.hidden_by
       or new.thread_id <> old.thread_id or new.is_opening <> old.is_opening
       or new.created_at <> old.created_at
       or (old.deleted_at is not null and new.deleted_at is null)   -- no un-deleting
       or (old.hidden_at is not null and new.body is distinct from old.body) then  -- no editing hidden posts
      raise exception 'Not allowed';
    end if;
    if new.body is distinct from old.body then new.edited_at := now(); end if;
  end if;
  return new;
end $$;
create trigger forum_posts_guard before update on public.forum_posts
for each row execute function public.guard_post_update();

-- Keep thread counters current.
create function public.bump_thread() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.forum_threads
     set post_count = post_count + 1, last_post_at = new.created_at
   where id = new.thread_id;
  return new;
end $$;
create trigger forum_posts_bump after insert on public.forum_posts
for each row execute function public.bump_thread();

-- Deleting the opening post deletes the thread.
create function public.cascade_opening_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_opening and new.deleted_at is not null and old.deleted_at is null then
    update public.forum_threads set deleted_at = new.deleted_at where id = new.thread_id;
  end if;
  return new;
end $$;
create trigger forum_posts_opening_delete after update on public.forum_posts
for each row execute function public.cascade_opening_delete();

-- RPCs ----------------------------------------------------------------
create function public.create_thread(p_board uuid, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_thread uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not public.can_view_board(p_board) then raise exception 'Board not found'; end if;
  insert into public.forum_threads (board_id, author_id, title)
  values (p_board, auth.uid(), trim(p_title)) returning id into v_thread;
  insert into public.forum_posts (thread_id, author_id, body, is_opening)
  values (v_thread, auth.uid(), trim(p_body), true);
  return v_thread;
end $$;

create function public.list_boards() returns table (
  id uuid, kind public.board_kind, name text, description text, book_id uuid,
  thread_count bigint, last_activity timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select b.id, b.kind, b.name, b.description, b.book_id,
         count(t.id), max(t.last_post_at)
  from public.forum_boards b
  left join public.forum_threads t on t.board_id = b.id
  group by b.id
  order by b.sort, max(t.last_post_at) desc nulls last, b.name
$$;

create function public.list_threads(p_board uuid) returns table (
  id uuid, title text, author_name text, pinned boolean, locked boolean, hidden boolean,
  reply_count int, last_post_at timestamptz, created_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select t.id, t.title, coalesce(p.full_name, 'Reader'), t.pinned, t.locked, t.hidden_at is not null,
         greatest(t.post_count - 1, 0), t.last_post_at, t.created_at
  from public.forum_threads t
  left join public.profiles p on p.id = t.author_id
  where t.board_id = p_board
  order by t.pinned desc, t.last_post_at desc
  limit 200
$$;

create function public.list_posts(p_thread uuid) returns table (
  id uuid, author_id uuid, author_name text, author_role public.user_role, body text,
  is_opening boolean, hidden boolean, edited boolean, created_at timestamptz,
  reactions json, is_mine boolean
)
language sql stable security invoker set search_path = '' as $$
  select po.id, po.author_id, coalesce(pr.full_name, 'Reader'), pr.role, po.body,
         po.is_opening, po.hidden_at is not null, po.edited_at is not null, po.created_at,
         coalesce((
           select json_agg(json_build_object('emoji', r.emoji, 'count', r.n, 'mine', r.mine))
           from (select emoji, count(*) n, bool_or(user_id = auth.uid()) mine
                 from public.post_reactions where post_id = po.id group by emoji) r
         ), '[]'::json),
         po.author_id = auth.uid()
  from public.forum_posts po
  left join public.profiles pr on pr.id = po.author_id
  where po.thread_id = p_thread
  order by po.created_at
$$;

-- One entry point for all moderator actions on threads and posts.
create function public.moderate_forum(p_target text, p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_thread uuid;
begin
  if p_target = 'post' then
    select thread_id into v_thread from public.forum_posts where id = p_id;
  elsif p_target = 'thread' then
    v_thread := p_id;
  else
    raise exception 'Bad target';
  end if;
  if v_thread is null or not public.can_moderate_thread(v_thread) then raise exception 'Not allowed'; end if;

  perform set_config('app.moderating', 'on', true);

  if p_target = 'thread' then
    update public.forum_threads set
      pinned    = case p_action when 'pin' then true when 'unpin' then false else pinned end,
      locked    = case p_action when 'lock' then true when 'unlock' then false else locked end,
      hidden_at = case p_action when 'hide' then now() when 'unhide' then null else hidden_at end,
      hidden_by = case p_action when 'hide' then auth.uid() when 'unhide' then null else hidden_by end,
      deleted_at = case p_action when 'delete' then now() else deleted_at end
    where id = p_id;
  else
    update public.forum_posts set
      hidden_at = case p_action when 'hide' then now() when 'unhide' then null else hidden_at end,
      hidden_by = case p_action when 'hide' then auth.uid() when 'unhide' then null else hidden_by end,
      deleted_at = case p_action when 'delete' then now() else deleted_at end
    where id = p_id;
  end if;

  if p_action in ('hide', 'delete', 'unhide') then
    update public.content_reports
       set status = case when p_action = 'unhide' then 'dismissed' else 'actioned' end::public.report_status,
           resolved_by = auth.uid(), resolved_at = now()
     where target_type = p_target and target_id = p_id and status = 'open';
  end if;
end $$;

-- Moderator report queue across reflections, threads and posts.
create function public.list_open_reports() returns table (
  target_type text, target_id uuid, thread_id uuid, devotional_id uuid,
  excerpt text, author_name text, report_count bigint, reasons text, first_reported timestamptz
)
language sql stable security definer set search_path = '' as $$
  with open_reports as (
    select r.target_type, r.target_id, count(*) n, string_agg(distinct r.reason, ' · ') reasons, min(r.created_at) first_at
    from public.content_reports r where r.status = 'open'
    group by r.target_type, r.target_id
  )
  select o.target_type, o.target_id, x.thread_id, x.devotional_id, left(x.body, 240), coalesce(p.full_name, 'Reader'),
         o.n, o.reasons, o.first_at
  from open_reports o
  cross join lateral (
    select po.thread_id, null::uuid devotional_id, po.body, po.author_id, public.can_moderate_thread(po.thread_id) ok
      from public.forum_posts po where o.target_type = 'post' and po.id = o.target_id
    union all
    select t.id, null, t.title, t.author_id, public.can_moderate_thread(t.id)
      from public.forum_threads t where o.target_type = 'thread' and t.id = o.target_id
    union all
    select null, rf.devotional_id, rf.body, rf.user_id, public.can_moderate(rf.user_id)
      from public.reflections rf where o.target_type = 'reflection' and rf.id = o.target_id
  ) x
  left join public.profiles p on p.id = x.author_id
  where x.ok
  order by o.n desc, o.first_at
$$;

create function public.dismiss_reports(p_target text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  v_ok := case p_target
    when 'post' then public.can_moderate_thread((select thread_id from public.forum_posts where id = p_id))
    when 'thread' then public.can_moderate_thread(p_id)
    when 'reflection' then public.can_moderate((select user_id from public.reflections where id = p_id))
    else false end;
  if not coalesce(v_ok, false) then raise exception 'Not allowed'; end if;
  update public.content_reports set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now()
   where target_type = p_target and target_id = p_id and status = 'open';
end $$;

-- Grants --------------------------------------------------------------
grant select on public.forum_boards to authenticated;
grant insert, update, delete on public.forum_boards to authenticated;   -- RLS: admins only
grant select on public.forum_threads to authenticated;                  -- writes via RPCs
grant select, insert, update on public.forum_posts to authenticated;
grant select, insert, delete on public.post_reactions to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'create_thread(uuid, text, text)', 'list_boards()', 'list_threads(uuid)', 'list_posts(uuid)',
    'moderate_forum(text, uuid, text)', 'list_open_reports()', 'dismiss_reports(text, uuid)',
    'can_view_board(uuid)', 'can_view_thread(uuid)', 'can_moderate_thread(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Realtime: stream new posts and reactions (RLS still applies to subscribers).
alter publication supabase_realtime add table public.forum_posts, public.post_reactions;
