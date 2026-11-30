-- Switch the moderation bypass flag off as soon as the moderator action finishes,
-- so later statements in the same transaction are guarded again.

create or replace function public.moderate_reflection(p_id uuid, p_hide boolean) returns void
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
  perform set_config('app.moderating', 'off', true);
end $$;

create or replace function public.moderate_forum(p_target text, p_id uuid, p_action text) returns void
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
  perform set_config('app.moderating', 'off', true);
end $$;
