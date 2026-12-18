-- Clearer People rights split: add / approve / role / department / remove.
-- HOD gains "Add people" (capped to own department + member in invite-user).
-- Progress notifications now name the person who reported.

insert into public.permissions (code, label, group_name, description, default_roles) values
  ('users.add',        'Add people',          'People', 'Add a person by email (invite)',                   '{master_admin,admin,ppc,hod}'),
  ('users.approve',    'Approve accounts',    'People', 'Approve, reject or suspend accounts',              '{master_admin,admin,management}'),
  ('users.role',       'Change roles',        'People', 'Change a person''s role',                          '{master_admin,admin}'),
  ('users.department', 'Assign departments',  'People', 'Assign or move a person between departments',      '{master_admin,admin,ppc}'),
  ('users.remove',     'Remove people',       'People', 'Permanently delete a person',                      '{master_admin}')
on conflict (code) do update
set label = excluded.label,
    group_name = excluded.group_name,
    description = excluded.description,
    default_roles = excluded.default_roles;

-- Carry existing grants over from users.invite, then retire it.
update public.user_permissions set permission = 'users.add' where permission = 'users.invite';
delete from public.permissions where code = 'users.invite';

-- Department changes now have their own right, separate from approval.
create or replace function public.enforce_profile_update_permissions()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if new.role is distinct from old.role and not public.has_permission('users.role') then
    raise exception 'permission denied: users.role is required to change a role';
  end if;
  if new.status is distinct from old.status and not public.has_permission('users.approve') then
    raise exception 'permission denied: users.approve is required to change status';
  end if;
  if new.department_id is distinct from old.department_id and not public.has_permission('users.department') then
    raise exception 'permission denied: users.department is required to change department';
  end if;
  return new;
end;
$$;

drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update to authenticated
  using (
    public.has_permission('users.approve')
    or public.has_permission('users.role')
    or public.has_permission('users.department')
  )
  with check (
    public.has_permission('users.approve')
    or public.has_permission('users.role')
    or public.has_permission('users.department')
  );

-- Progress reported -> notify the task creator, naming the reporter.
create or replace function public.notify_progress_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, task_id, title, body, dispatch)
  select
    t.created_by,
    'progress_update',
    new.task_id,
    'Progress reported',
    t.title || ': +' || new.delta_units || ' units by ' || coalesce(rp.full_name, rp.email, 'someone')
      || ' (' || t.done || '/' || t.quantity || ')',
    '{"in_app": "delivered"}'::jsonb
  from public.tasks t
  join public.profiles rp on rp.id = new.reported_by
  where t.id = new.task_id;
  return new;
end;
$$;
