-- Log password changes from the app with the real actor. The auth.users
-- trigger cannot see who made the change (auth.uid() is null inside GoTrue),
-- so the Account page calls record_password_change() after updating.
drop trigger if exists trg_log_password_change on auth.users;
drop function if exists public.log_password_change();

create or replace function public.record_password_change()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
begin
  if v_actor is null then
    raise exception 'not signed in';
  end if;

  select email into v_email from public.profiles where id = v_actor;

  insert into public.admin_audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (
    v_actor,
    v_email,
    'password_changed',
    'auth_user',
    v_actor,
    jsonb_build_object('account', v_email, 'changed_by', v_email)
  );

  insert into public.notifications (user_id, type, title, body, dispatch)
  select
    p.id,
    'security',
    'Password changed',
    coalesce(v_email, 'A user') || ' changed their password',
    '{"in_app": "delivered"}'::jsonb
  from public.profiles p
  where p.role in ('admin', 'master_admin')
    and p.id is distinct from v_actor;
end;
$$;

grant execute on function public.record_password_change() to authenticated;
