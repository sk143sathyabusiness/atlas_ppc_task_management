-- HOD-first task assignment, complete dispatch records, admin-wide notification
-- read access, and an admin audit trail.

-- ============ 1) New task -> department HOD alone; if no HOD, all members ============
create or replace function public.notify_task_assigned()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  dept_name text;
  hod_count int;
begin
  select name into dept_name from public.departments where id = new.department_id;

  select count(*) into hod_count
  from public.profiles
  where department_id = new.department_id and role = 'hod';

  insert into public.notifications (user_id, type, task_id, title, body, dispatch)
  select
    p.id,
    'assigned',
    new.id,
    'New task assigned',
    new.title || ' → ' || coalesce(dept_name, 'department'),
    '{"in_app": "delivered"}'::jsonb
  from public.profiles p
  where p.department_id = new.department_id
    and (hod_count = 0 or p.role = 'hod');
  return new;
end;
$$;

-- Mention / progress notifications also record the in-app channel.
create or replace function public.notify_mention()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, task_id, title, body, dispatch)
  select
    new.mentioned_user_id,
    'mention',
    new.task_id,
    'You were mentioned',
    t.title || ' – by ' || coalesce(p.full_name, p.email),
    '{"in_app": "delivered"}'::jsonb
  from public.tasks t
  join public.profiles p on p.id = new.mentioned_by
  where t.id = new.task_id;
  return new;
end;
$$;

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
    t.title || ': +' || new.delta_units || ' units (' || t.done || '/' || t.quantity || ')',
    '{"in_app": "delivered"}'::jsonb
  from public.tasks t
  where t.id = new.task_id;
  return new;
end;
$$;

-- Backfill the in-app channel on existing notification rows.
update public.notifications
set dispatch = dispatch || '{"in_app": "delivered"}'::jsonb
where not (dispatch ? 'in_app');

-- ============ 2) Admins and PPC can read every notification (Logs page) ============
drop policy if exists "notifications_select_admin" on public.notifications;
create policy "notifications_select_admin" on public.notifications for select to authenticated
  using (public.is_ppc());

-- ============ 3) Admin audit trail ============
create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_email text,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);

alter table public.admin_audit_log enable row level security;

drop policy if exists "audit_select_admin" on public.admin_audit_log;
create policy "audit_select_admin" on public.admin_audit_log for select to authenticated
  using (public.is_ppc());

-- Only security-definer triggers write here; no client insert policy.
grant select on public.admin_audit_log to authenticated;

create or replace function public.record_admin_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_details jsonb;
  v_entity_id uuid;
begin
  -- Ignore routine progress rollups on tasks; keep meaningful edits.
  if tg_table_name = 'tasks' and tg_op = 'UPDATE' then
    if old.status = new.status and old.done = new.done and old.title = new.title
       and old.quantity = new.quantity and old.department_id = new.department_id then
      return new;
    end if;
  end if;

  select email into v_email from public.profiles where id = v_actor;

  if tg_op = 'DELETE' then
    v_entity_id := old.id;
    v_details := jsonb_build_object('old', to_jsonb(old));
  elsif tg_op = 'INSERT' then
    v_entity_id := new.id;
    v_details := jsonb_build_object('new', to_jsonb(new));
  else
    v_entity_id := new.id;
    v_details := jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new));
  end if;

  insert into public.admin_audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (v_actor, v_email, lower(tg_op), tg_table_name, v_entity_id, v_details);

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_departments on public.departments;
create trigger trg_audit_departments
  after insert or update or delete on public.departments
  for each row execute function public.record_admin_audit();

drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles
  after insert or update or delete on public.profiles
  for each row execute function public.record_admin_audit();

drop trigger if exists trg_audit_tasks on public.tasks;
create trigger trg_audit_tasks
  after insert or update or delete on public.tasks
  for each row execute function public.record_admin_audit();
