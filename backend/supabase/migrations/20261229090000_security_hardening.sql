-- Security hardening: least-privilege grants, tighter RLS, and guarded columns.

-- 1) Summary view: never exposed to anon; evaluate under the caller's RLS.
revoke all on public.v_task_summary from public, anon;
grant select on public.v_task_summary to authenticated;
alter view public.v_task_summary set (security_invoker = true);

-- 2) Profiles: approved members can see the team; pending/suspended users
--    only see themselves so they cannot enumerate accounts.
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_approved());

-- Deletion cannot remove yourself or a master admin unless you are one.
drop policy if exists "profiles_delete" on public.profiles;
create policy "profiles_delete" on public.profiles for delete to authenticated
  using (
    public.has_permission('users.remove')
    and id <> auth.uid()
    and (role <> 'master_admin' or public.is_master_admin())
  );

-- Guard profile columns beyond role/status/department and block role/status
-- escalation (an admin must not be able to grant admin or master admin).
create or replace function public.enforce_profile_update_permissions()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'permission denied: profile identity columns are read-only';
  end if;

  if new.role is distinct from old.role then
    if not public.has_permission('users.role') then
      raise exception 'permission denied: users.role is required to change a role';
    end if;
    if not public.is_admin() then
      raise exception 'permission denied: only an admin can change roles';
    end if;
    if not public.is_master_admin() and (
         old.role in ('admin', 'master_admin')
         or new.role in ('admin', 'master_admin')
       ) then
      raise exception 'permission denied: only a master admin can manage admin roles';
    end if;
  end if;

  if new.status is distinct from old.status then
    if not public.has_permission('users.approve') then
      raise exception 'permission denied: users.approve is required to change status';
    end if;
    if old.role in ('admin', 'master_admin') and not public.is_master_admin() then
      raise exception 'permission denied: only a master admin can change an admin account status';
    end if;
  end if;

  if new.department_id is distinct from old.department_id and not public.has_permission('users.department') then
    raise exception 'permission denied: users.department is required to change department';
  end if;

  if new.email is distinct from old.email then
    if not public.is_admin() then
      raise exception 'permission denied: only an admin can change a profile email';
    end if;
    if new.email is null or lower(new.email) not like '%@atlas.com' then
      raise exception 'Only @atlas.com mail ids are accepted.';
    end if;
  end if;

  if new.full_name is distinct from old.full_name
     and not (public.has_permission('users.approve') or auth.uid() = old.id) then
    raise exception 'permission denied: users.approve is required to change another person''s name';
  end if;

  return new;
end;
$$;

-- 3) Notifications: clients may only mark their own notifications read.
revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.enforce_notification_update_permissions()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if new.user_id is distinct from old.user_id
     or new.type is distinct from old.type
     or new.task_id is distinct from old.task_id
     or new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.dispatch is distinct from old.dispatch
     or new.created_at is distinct from old.created_at then
    raise exception 'permission denied: notifications are read-only except read_at';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_notification_update on public.notifications;
create trigger trg_enforce_notification_update
  before update on public.notifications
  for each row execute function public.enforce_notification_update_permissions();

-- 4) Progress reports: only approved reporters in the task's department (or
--    PPC/admin/management) may report on an open task.
drop policy if exists "progress_insert" on public.task_progress;
create policy "progress_insert" on public.task_progress for insert to authenticated
  with check (
    public.has_permission('progress.report')
    and reported_by = auth.uid()
    and exists (
      select 1
      from public.tasks t
      where t.id = task_id
        and t.status in ('pending'::public.task_status, 'in_progress'::public.task_status)
        and (
          public.is_ppc()
          or exists (
            select 1
            from public.profiles p
            where p.id = auth.uid()
              and p.status = 'approved'
              and (
                p.role = 'management'
                or (p.department_id is not null and p.department_id = t.department_id)
              )
          )
        )
    )
  );

-- Progress must never advance completed or cancelled tasks.
create or replace function public.rollup_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.tasks
  set
    done = least(done + new.delta_units, quantity),
    status = case
      when least(done + new.delta_units, quantity) >= quantity then 'completed'::public.task_status
      else 'in_progress'::public.task_status
    end,
    completed_at = case
      when least(done + new.delta_units, quantity) >= quantity then coalesce(completed_at, now())
      else completed_at
    end
  where id = new.task_id
    and status in ('pending'::public.task_status, 'in_progress'::public.task_status);

  if not found then
    raise exception 'cannot report progress on a completed or cancelled task';
  end if;
  return new;
end;
$$;

-- 5) PPC tables: explicit grants (only reads for staff/assignments, insert
--    only for disabled in-app notification logs, writes through RPCs).
revoke all on public.ppc_staff from public, anon, authenticated;
grant select on public.ppc_staff to authenticated;
drop policy if exists ppc_staff_read on public.ppc_staff;
create policy ppc_staff_read on public.ppc_staff for select to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.status = 'approved'
        and (p.role in ('ppc', 'admin', 'master_admin', 'management') or p.id = ppc_staff.profile_id)
    )
  );

revoke all on public.ppc_assignments from public, anon, authenticated;
grant select on public.ppc_assignments to authenticated;

revoke all on public.ppc_notifications from public, anon, authenticated;
grant select, insert on public.ppc_notifications to authenticated;
drop policy if exists ppc_notifications_insert on public.ppc_notifications;
create policy ppc_notifications_insert on public.ppc_notifications for insert to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.status = 'approved'
        and p.role in ('ppc', 'admin', 'master_admin', 'management')
    )
    and status = 'disabled'
    and recipient is null
  );

-- 6) Audit log is read-only for clients.
revoke all on public.admin_audit_log from public, anon, authenticated;
grant select on public.admin_audit_log to authenticated;

-- 7) More read policies that must not expose data to pending/unapproved
--    accounts (they hold a valid JWT but have not been approved yet).
drop policy if exists "mentions_select" on public.task_mentions;
create policy "mentions_select" on public.task_mentions for select to authenticated
  using (public.is_approved());

drop policy if exists "rules_select" on public.escalation_rules;
create policy "rules_select" on public.escalation_rules for select to authenticated
  using (public.is_approved());

drop policy if exists "permissions_select_all" on public.permissions;
create policy "permissions_select_all" on public.permissions for select to authenticated
  using (public.is_approved());
revoke insert, update, delete, truncate on public.permissions from authenticated;

-- 8) Progress notifications must see the rolled-up total. AFTER INSERT
--    triggers fire in name order, so run the notification after rollup.
drop trigger if exists trg_progress_notify on public.task_progress;
drop trigger if exists trg_zz_progress_notify on public.task_progress;
create trigger trg_zz_progress_notify
  after insert on public.task_progress
  for each row execute function public.notify_progress_update();

-- 9) Column-level least privilege for write paths that only need a subset.
revoke insert on public.profiles from authenticated;
revoke update, delete on public.task_progress from authenticated;
revoke update on public.task_mentions from authenticated;

-- 10) Global least-privilege hygiene: the anon role never needs table or
--     sequence access (it only polls production_schema_version in CI), PUBLIC
--     gets no table access, and client roles cannot execute functions by
--     default. Extension-owned functions are left untouched.
revoke all on all tables in schema public from public, anon;
revoke all on all sequences in schema public from public, anon;

do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and not exists (
        select 1 from pg_depend d
        where d.objid = p.oid and d.deptype = 'e'
      )
  loop
    execute format('revoke all on function %s from public, anon', fn);
  end loop;
end;
$$;

-- Internal helpers and trigger functions are never callable by clients, even
-- on projects whose default privileges granted EXECUTE to authenticated.
revoke execute on function
  public.audit_user_permission(),
  public.enforce_atlas_email(),
  public.enforce_notification_update_permissions(),
  public.enforce_profile_update_permissions(),
  public.enforce_task_update_permissions(),
  public.handle_new_user(),
  public.notify_mention(),
  public.notify_progress_update(),
  public.notify_task_assigned(),
  public.ppc_touch_updated_at(),
  public.production_guard(),
  public.production_refresh(uuid),
  public.record_admin_audit(),
  public.rollup_progress(),
  public.touch_updated_at()
from public, anon, authenticated;

-- Client-callable helpers and RPCs, granted explicitly so behavior does not
-- depend on project-level default function privileges.
grant execute on function
  public.has_permission(text),
  public.is_admin(),
  public.is_approved(),
  public.is_master_admin(),
  public.is_ppc(),
  public.ppc_month_week_report(text),
  public.ppc_release_assignment(uuid),
  public.ppc_upsert_assignment(jsonb),
  public.production_apply(jsonb),
  public.production_visible(uuid),
  public.production_schema_version(),
  public.record_password_change(),
  public.revoke_tasks(uuid[], text)
to authenticated;
grant execute on function public.production_schema_version() to anon;
