-- Revoke assigned tasks: a right (tasks.revoke) that belongs to admin,
-- master_admin and management by default, and can be granted to any member.
-- A revoked task is cancelled (kept in the archive), stamped with who/why,
-- notified to the department HOD/members, and written to the audit log.

-- ============ 1) right in the catalog ============
insert into public.permissions (code, label, group_name, description, default_roles) values
  ('tasks.revoke', 'Revoke assigned tasks', 'Tasks',
   'Take assigned tasks back from a department, one task or many at once. Revoked tasks become cancelled.',
   '{admin,master_admin,management}')
on conflict (code) do update
set label = excluded.label,
    group_name = excluded.group_name,
    description = excluded.description,
    default_roles = excluded.default_roles;

-- ============ 2) revoke stamps on tasks ============
alter table public.tasks add column if not exists revoked_at timestamptz;
alter table public.tasks add column if not exists revoked_by uuid references public.profiles (id) on delete set null;
alter table public.tasks add column if not exists revoke_reason text;

create index if not exists tasks_revoked_idx on public.tasks (revoked_at) where revoked_at is not null;

-- ============ 3) update permissions ============
-- tasks.revoke can cancel a task (it is a status change), so it opens the
-- task update policy; the trigger below still limits what may change.
drop policy if exists "tasks_update" on public.tasks;
create policy "tasks_update" on public.tasks for update to authenticated
  using (
    public.has_permission('tasks.edit')
    or public.has_permission('tasks.status')
    or public.has_permission('tasks.revoke')
  )
  with check (
    public.has_permission('tasks.edit')
    or public.has_permission('tasks.status')
    or public.has_permission('tasks.revoke')
  );

create or replace function public.enforce_task_update_permissions()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;

  -- Only a holder of tasks.revoke may set or clear the revoke stamps.
  if (new.revoked_at is distinct from old.revoked_at
      or new.revoked_by is distinct from old.revoked_by
      or new.revoke_reason is distinct from old.revoke_reason)
     and not public.has_permission('tasks.revoke') then
    raise exception 'permission denied: tasks.revoke is required to revoke a task';
  end if;

  -- A revoke-only update (stamp + status cancelled) needs no tasks.edit.
  if public.has_permission('tasks.revoke')
     and new.title is not distinct from old.title
     and new.style_ref is not distinct from old.style_ref
     and new.quantity is not distinct from old.quantity
     and new.department_id is not distinct from old.department_id
     and new.priority is not distinct from old.priority
     and new.planned_start is not distinct from old.planned_start
     and new.planned_end is not distinct from old.planned_end then
    return new;
  end if;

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

-- ============ 4) bulk revoke RPC ============
-- Takes an array of task ids and an optional reason. Open tasks are revoked;
-- tasks that are gone, already cancelled, or already completed are skipped
-- and reported back, so one bad id never blocks the rest of the batch.
create or replace function public.revoke_tasks(p_task_ids uuid[], p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_id uuid;
  v_task record;
  v_revoked int := 0;
  v_skipped int := 0;
  v_revoked_ids uuid[] := '{}';
  v_skipped_details jsonb := '[]'::jsonb;
  v_dept_name text;
  v_hod_count int;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_actor is null then
    raise exception 'permission denied: sign in required';
  end if;
  if not public.has_permission('tasks.revoke') then
    raise exception 'permission denied: tasks.revoke is required to revoke assigned tasks';
  end if;
  if p_task_ids is null or cardinality(p_task_ids) = 0 then
    raise exception 'no tasks selected';
  end if;

  select email into v_email from public.profiles where id = v_actor;

  foreach v_id in array p_task_ids loop
    select id, title, status, department_id
      into v_task
      from public.tasks
     where id = v_id
     for update;

    if not found then
      v_skipped := v_skipped + 1;
      v_skipped_details := v_skipped_details || jsonb_build_object('id', v_id, 'reason', 'not found');
      continue;
    end if;

    if v_task.status = 'cancelled' then
      v_skipped := v_skipped + 1;
      v_skipped_details := v_skipped_details || jsonb_build_object('id', v_id, 'title', v_task.title, 'reason', 'already cancelled');
      continue;
    end if;

    if v_task.status = 'completed' then
      v_skipped := v_skipped + 1;
      v_skipped_details := v_skipped_details || jsonb_build_object('id', v_id, 'title', v_task.title, 'reason', 'already completed');
      continue;
    end if;

    update public.tasks
       set status = 'cancelled',
           revoked_at = now(),
           revoked_by = v_actor,
           revoke_reason = v_reason
     where id = v_id;

    v_revoked := v_revoked + 1;
    v_revoked_ids := array_append(v_revoked_ids, v_id);

    select name into v_dept_name from public.departments where id = v_task.department_id;

    select count(*) into v_hod_count
      from public.profiles
     where department_id = v_task.department_id and role = 'hod';

    insert into public.notifications (user_id, type, task_id, title, body, dispatch)
    select
      p.id,
      'revoked',
      v_task.id,
      'Task assignment revoked',
      v_task.title || ' → ' || coalesce(v_dept_name, 'department')
        || case when v_reason is not null then ' · ' || v_reason else '' end,
      '{"in_app": "delivered"}'::jsonb
    from public.profiles p
    where p.department_id = v_task.department_id
      and (v_hod_count = 0 or p.role = 'hod');

    insert into public.admin_audit_log (actor_id, actor_email, action, entity, entity_id, details)
    values (
      v_actor,
      v_email,
      'revoke',
      'task',
      v_id,
      jsonb_build_object('title', v_task.title, 'department', v_dept_name, 'reason', v_reason)
    );
  end loop;

  return jsonb_build_object(
    'revoked', v_revoked,
    'skipped', v_skipped,
    'revoked_ids', to_jsonb(v_revoked_ids),
    'skipped_details', v_skipped_details
  );
end;
$$;

revoke all on function public.revoke_tasks(uuid[], text) from public;
grant execute on function public.revoke_tasks(uuid[], text) to authenticated;
