-- Granular permissions: catalog, per-user grants, has_permission helper and
-- RLS policies that consult it. Roles stay the baseline; grants add on top.

-- ============ catalog ============
create table if not exists public.permissions (
  code text primary key,
  label text not null,
  group_name text not null,
  description text not null default '',
  default_roles public.user_role[] not null default '{}'
);

insert into public.permissions (code, label, group_name, description, default_roles) values
  ('tasks.create',      'Create task',        'Tasks',    'Create tasks and assign them to a department HOD',        '{ppc,admin,master_admin}'),
  ('tasks.edit',        'Edit task',          'Tasks',    'Edit task details, including reassigning the department', '{ppc,admin,master_admin}'),
  ('tasks.status',      'Change task status', 'Tasks',    'Cancel a task or change its status',                       '{ppc,admin,master_admin}'),
  ('tasks.delete',      'Delete task',        'Tasks',    'Permanently delete a task and its history',                '{ppc,admin,master_admin}'),
  ('progress.report',   'Report progress',    'Tasks',    'Report completed units on a task',                         '{ppc,admin,master_admin,management,hod,member}'),
  ('mentions.create',   'Mention people',     'Tasks',    'Mention people on a task',                                 '{ppc,admin,master_admin,management,hod,member}'),
  ('users.invite',      'Invite users',       'People',   'Invite new users by email',                                '{ppc,admin,master_admin}'),
  ('users.approve',     'Approve accounts',   'People',   'Approve, suspend or move users between departments',       '{admin,master_admin}'),
  ('users.role',        'Change roles',       'People',   'Change a user''s role',                                    '{admin,master_admin}'),
  ('users.remove',      'Remove users',       'People',   'Permanently delete a user',                                '{master_admin}'),
  ('departments.manage','Manage departments', 'Planning', 'Create, edit and delete departments',                      '{ppc,admin,master_admin}'),
  ('calendar.manage',   'Manage calendar',    'Planning', 'Mark working days and holidays',                           '{ppc,admin,master_admin}'),
  ('escalation.manage', 'Manage escalation',  'Planning', 'Create and edit escalation rules',                         '{ppc,admin,master_admin}'),
  ('logs.view',         'View logs',          'System',   'See notification dispatch and audit logs',                 '{ppc,admin,master_admin}'),
  ('permissions.manage','Manage rights',      'System',   'Grant and revoke rights for other users',                  '{master_admin,admin,ppc,management}'),
  ('admin.access',      'Admin area',         'System',   'Open the Admin area',                                      '{master_admin,admin,ppc,management}')
on conflict (code) do update
set label = excluded.label,
    group_name = excluded.group_name,
    description = excluded.description,
    default_roles = excluded.default_roles;

-- ============ grants ============
create table if not exists public.user_permissions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  permission text not null references public.permissions (code) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, permission)
);

create index if not exists user_permissions_user_idx on public.user_permissions (user_id);

alter table public.permissions enable row level security;
alter table public.user_permissions enable row level security;

-- ============ helper ============
create or replace function public.has_permission(perm text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
      and (
        p.role = 'master_admin'
        or p.role = any (coalesce((select default_roles from public.permissions where code = perm), '{}'::public.user_role[]))
        or exists (select 1 from public.user_permissions up where up.user_id = p.id and up.permission = perm)
      )
  );
$$;
grant execute on function public.has_permission(text) to authenticated;

-- ============ policies on the new tables ============
drop policy if exists "permissions_select_all" on public.permissions;
create policy "permissions_select_all" on public.permissions for select to authenticated using (true);

drop policy if exists "user_permissions_select" on public.user_permissions;
create policy "user_permissions_select" on public.user_permissions for select to authenticated
  using (user_id = auth.uid() or public.has_permission('permissions.manage'));

-- The two most sensitive rights may only be granted by a master admin.
drop policy if exists "user_permissions_insert" on public.user_permissions;
create policy "user_permissions_insert" on public.user_permissions for insert to authenticated
  with check (
    public.has_permission('permissions.manage')
    and (permission not in ('users.remove', 'permissions.manage') or public.is_master_admin())
  );

drop policy if exists "user_permissions_delete" on public.user_permissions;
create policy "user_permissions_delete" on public.user_permissions for delete to authenticated
  using (
    public.has_permission('permissions.manage')
    and (permission not in ('users.remove', 'permissions.manage') or public.is_master_admin())
  );

grant select on public.permissions to authenticated;
grant select, insert, delete on public.user_permissions to authenticated;

-- ============ rewrite existing policies to use permissions ============
-- tasks
drop policy if exists "tasks_insert" on public.tasks;
create policy "tasks_insert" on public.tasks for insert to authenticated
  with check (public.has_permission('tasks.create') and created_by = auth.uid());

drop policy if exists "tasks_update" on public.tasks;
create policy "tasks_update" on public.tasks for update to authenticated
  using (public.has_permission('tasks.edit') or public.has_permission('tasks.status'))
  with check (public.has_permission('tasks.edit') or public.has_permission('tasks.status'));

drop policy if exists "tasks_delete" on public.tasks;
create policy "tasks_delete" on public.tasks for delete to authenticated
  using (public.has_permission('tasks.delete'));

-- Column-level split for tasks: status-only holders may not change details.
create or replace function public.enforce_task_update_permissions()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if public.has_permission('tasks.edit') then return new; end if;
  if new.title is distinct from old.title
     or new.style_ref is distinct from old.style_ref
     or new.quantity is distinct from old.quantity
     or new.department_id is distinct from old.department_id
     or new.priority is distinct from old.priority
     or new.planned_start is distinct from old.planned_start
     or new.planned_end is distinct from old.planned_end then
    raise exception 'permission denied: tasks.edit is required to change task details';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_task_update on public.tasks;
create trigger trg_enforce_task_update
  before update on public.tasks
  for each row execute function public.enforce_task_update_permissions();

-- progress
drop policy if exists "progress_insert" on public.task_progress;
create policy "progress_insert" on public.task_progress for insert to authenticated
  with check (public.has_permission('progress.report') and reported_by = auth.uid());

-- mentions
drop policy if exists "mentions_insert" on public.task_mentions;
create policy "mentions_insert" on public.task_mentions for insert to authenticated
  with check (public.has_permission('mentions.create') and mentioned_by = auth.uid());

-- profiles: approve/move vs role, and removal
drop policy if exists "profiles_write" on public.profiles;
create policy "profiles_update" on public.profiles for update to authenticated
  using (public.has_permission('users.approve') or public.has_permission('users.role'))
  with check (public.has_permission('users.approve') or public.has_permission('users.role'));

create policy "profiles_delete" on public.profiles for delete to authenticated
  using (public.has_permission('users.remove'));

create or replace function public.enforce_profile_update_permissions()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if new.role is distinct from old.role and not public.has_permission('users.role') then
    raise exception 'permission denied: users.role is required to change a role';
  end if;
  if (new.status is distinct from old.status or new.department_id is distinct from old.department_id)
     and not public.has_permission('users.approve') then
    raise exception 'permission denied: users.approve is required to change status or department';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_profile_update on public.profiles;
create trigger trg_enforce_profile_update
  before update on public.profiles
  for each row execute function public.enforce_profile_update_permissions();

-- departments / calendar / escalation rules
drop policy if exists "departments_write" on public.departments;
create policy "departments_write" on public.departments for all to authenticated
  using (public.has_permission('departments.manage'))
  with check (public.has_permission('departments.manage'));

drop policy if exists "calendar_write" on public.working_calendar;
create policy "calendar_write" on public.working_calendar for all to authenticated
  using (public.has_permission('calendar.manage'))
  with check (public.has_permission('calendar.manage'));

drop policy if exists "rules_write" on public.escalation_rules;
create policy "rules_write" on public.escalation_rules for all to authenticated
  using (public.has_permission('escalation.manage'))
  with check (public.has_permission('escalation.manage'));

-- logs
drop policy if exists "notifications_select_admin" on public.notifications;
create policy "notifications_select_admin" on public.notifications for select to authenticated
  using (public.has_permission('logs.view'));

drop policy if exists "audit_select_admin" on public.admin_audit_log;
create policy "audit_select_admin" on public.admin_audit_log for select to authenticated
  using (public.has_permission('logs.view'));

-- Record grants/revocations in the audit trail.
create or replace function public.audit_user_permission()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
begin
  select email into v_email from public.profiles where id = v_actor;
  insert into public.admin_audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (
    v_actor, v_email,
    case when tg_op = 'INSERT' then 'grant' else 'revoke' end,
    'user_permission',
    coalesce(new.user_id, old.user_id),
    jsonb_build_object('permission', coalesce(new.permission, old.permission), 'target_user', coalesce(new.user_id, old.user_id))
  );
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_user_permission on public.user_permissions;
create trigger trg_audit_user_permission
  after insert or delete on public.user_permissions
  for each row execute function public.audit_user_permission();
