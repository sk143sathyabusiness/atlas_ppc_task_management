-- Record every password change: who, which account, when. Admins and master
-- admins get an in-app notification; the audit trail keeps the details.
create or replace function public.log_password_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_email text;
begin
  if old.encrypted_password is not distinct from new.encrypted_password then
    return new;
  end if;

  select email into v_actor_email from public.profiles where id = v_actor;

  insert into public.admin_audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (
    v_actor,
    v_actor_email,
    'password_changed',
    'auth_user',
    new.id,
    jsonb_build_object(
      'account', new.email,
      'changed_by', coalesce(v_actor_email, 'administrator')
    )
  );

  insert into public.notifications (user_id, type, title, body, dispatch)
  select
    p.id,
    'security',
    'Password changed',
    coalesce(new.email, 'A user') || ' changed their password'
      || case when v_actor is null then ' (by an administrator)' else '' end,
    '{"in_app": "delivered"}'::jsonb
  from public.profiles p
  where p.role in ('admin', 'master_admin')
    and p.id is distinct from v_actor;

  return new;
end;
$$;

drop trigger if exists trg_log_password_change on auth.users;
create trigger trg_log_password_change
  after update of encrypted_password on auth.users
  for each row execute function public.log_password_change();
