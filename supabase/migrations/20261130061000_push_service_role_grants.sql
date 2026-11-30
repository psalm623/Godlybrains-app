-- The push-dispatch Edge Function runs as service_role; this project doesn't auto-grant it,
-- and the earlier "revoke from public" removed its inherited execute rights.
grant execute on function public.claim_pending_pushes(int) to service_role;
grant select, update on public.notification_queue to service_role;
grant select, delete on public.push_tokens to service_role;
