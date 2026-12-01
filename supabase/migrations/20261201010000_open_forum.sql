-- A headline board where every member from every chapter can talk together.
insert into public.forum_boards (kind, name, description, sort)
select 'general', 'Godly Brains Open Forum',
       'One conversation for every chapter and every member: share, ask, encourage.', 0
where not exists (select 1 from public.forum_boards where kind = 'general' and name = 'Godly Brains Open Forum');
