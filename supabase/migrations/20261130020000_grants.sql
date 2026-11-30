-- Newer Supabase projects don't auto-grant table privileges to API roles.
-- Grant signed-in users table access; RLS policies still decide which rows they can touch.
-- anon gets nothing: every feature requires sign-in.

grant usage on schema public to authenticated;

grant select on public.chapters to authenticated;
grant insert, update, delete on public.chapters to authenticated;          -- RLS: admins only

grant select, update on public.profiles to authenticated;                 -- inserts come from the signup trigger

grant select, insert, update, delete on public.books to authenticated;     -- RLS: admins write
grant select, insert, update, delete on public.book_chapter_access to authenticated;
grant select, insert, update, delete on public.reading_progress to authenticated;
grant select, insert, update, delete on public.bookmarks to authenticated;

grant execute on function public.sync_reading_progress(uuid, int, int, timestamptz) to authenticated;
grant execute on function public.sync_bookmark(uuid, uuid, int, text, timestamptz, timestamptz) to authenticated;
grant execute on function public.current_role() to authenticated;
grant execute on function public.current_chapter_id() to authenticated;
grant execute on function public.can_read_book(public.books) to authenticated;

-- Keep these off the public API surface.
revoke execute on function public.sync_reading_progress(uuid, int, int, timestamptz) from anon, public;
revoke execute on function public.sync_bookmark(uuid, uuid, int, text, timestamptz, timestamptz) from anon, public;
