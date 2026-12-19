-- Account deletion (required by Google Play and the App Store).
-- Deleting the auth user cascades to the profile and everything the person owns.
-- Columns that only record which moderator acted must not block that, so they become null.
alter table public.reflections     drop constraint reflections_hidden_by_fkey,
  add constraint reflections_hidden_by_fkey foreign key (hidden_by) references auth.users (id) on delete set null;
alter table public.content_reports drop constraint content_reports_resolved_by_fkey,
  add constraint content_reports_resolved_by_fkey foreign key (resolved_by) references auth.users (id) on delete set null;
alter table public.forum_threads   drop constraint forum_threads_hidden_by_fkey,
  add constraint forum_threads_hidden_by_fkey foreign key (hidden_by) references auth.users (id) on delete set null;
alter table public.forum_posts     drop constraint forum_posts_hidden_by_fkey,
  add constraint forum_posts_hidden_by_fkey foreign key (hidden_by) references auth.users (id) on delete set null;
