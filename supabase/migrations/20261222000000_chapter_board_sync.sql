-- Keep a chapter's forum board name in step when a super admin renames the chapter.
create function public.sync_chapter_board() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.forum_boards
     set name = new.campus || ' Chapter',
         description = 'Members-only board for ' || new.name || '.'
   where chapter_id = new.id and kind = 'chapter';
  return new;
end $$;
revoke execute on function public.sync_chapter_board() from public, anon, authenticated;

create trigger chapters_board_sync after update of name, campus on public.chapters
for each row when (old.name is distinct from new.name or old.campus is distinct from new.campus)
execute function public.sync_chapter_board();
