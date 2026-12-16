-- Core schema: enums, tables, triggers, RLS
-- Roles: ppc (writes assignments), management, member

-- ============ enums ============
create type public.user_role as enum ('ppc', 'management', 'member');
create type public.task_status as enum ('pending', 'in_progress', 'completed', 'cancelled');
create type public.notification_type as enum ('assigned', 'daily_digest', 'task_reminder', 'escalation', 'mention', 'progress_update');

-- ============ departments ============
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null unique,
  daily_capacity_units integer not null default 0 check (daily_capacity_units >= 0),
  created_at timestamptz not null default now()
);

-- ============ profiles ============
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  role public.user_role not null default 'member',
  department_id uuid references public.departments (id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.is_ppc()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'ppc'
  );
$$;

-- auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ working calendar ============
create table public.working_calendar (
  date date primary key,
  is_workday boolean not null default false,
  note text,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);

-- ============ tasks ============
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  style_ref text,
  quantity integer not null check (quantity > 0),
  done integer not null default 0 check (done >= 0),
  status public.task_status not null default 'pending',
  priority smallint not null default 3 check (priority between 1 and 5),
  department_id uuid not null references public.departments (id),
  planned_start date,
  planned_end date,
  created_by uuid not null references public.profiles (id),
  last_reminder_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint done_le_quantity check (done <= quantity)
);

create index tasks_department_idx on public.tasks (department_id);
create index tasks_status_idx on public.tasks (status);
create index tasks_planned_end_idx on public.tasks (planned_end);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger tasks_touch_updated_at
  before update on public.tasks
  for each row execute function public.touch_updated_at();

-- ============ progress (append-only) ============
create table public.task_progress (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  delta_units integer not null check (delta_units > 0),
  reported_by uuid not null references public.profiles (id),
  note text,
  created_at timestamptz not null default now()
);

create index task_progress_task_idx on public.task_progress (task_id, created_at);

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
      when least(done + new.delta_units, quantity) >= quantity then now()
      else completed_at
    end
  where id = new.task_id;
  return new;
end;
$$;

create trigger trg_task_progress_rollup
  after insert on public.task_progress
  for each row execute function public.rollup_progress();

-- ============ mentions ============
create table public.task_mentions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  mentioned_user_id uuid not null references public.profiles (id) on delete cascade,
  mentioned_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (task_id, mentioned_user_id)
);

-- ============ notifications ============
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  task_id uuid references public.tasks (id) on delete set null,
  title text not null,
  body text,
  read_at timestamptz,
  dispatch jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ============ daily popup ack ============
create table public.daily_popup_ack (
  user_id uuid not null references public.profiles (id) on delete cascade,
  ack_date date not null,
  acknowledged_at timestamptz not null default now(),
  primary key (user_id, ack_date)
);

-- ============ escalation rules ============
create table public.escalation_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  rule_type text not null check (rule_type in ('overdue', 'no_progress', 'behind_plan')),
  delay_workdays integer not null default 1 check (delay_workdays >= 0),
  notify_role public.user_role not null default 'management',
  notify_creator boolean not null default true,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============ RLS ============
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.working_calendar enable row level security;
alter table public.tasks enable row level security;
alter table public.task_progress enable row level security;
alter table public.task_mentions enable row level security;
alter table public.notifications enable row level security;
alter table public.daily_popup_ack enable row level security;
alter table public.escalation_rules enable row level security;

-- departments
create policy "departments_select" on public.departments for select to authenticated using (true);
create policy "departments_write" on public.departments for all to authenticated using (public.is_ppc()) with check (public.is_ppc());

-- profiles: everyone authenticated can read (names for mentions), only PPC writes
create policy "profiles_select" on public.profiles for select to authenticated using (true);
create policy "profiles_write" on public.profiles for all to authenticated using (public.is_ppc()) with check (public.is_ppc());

-- working calendar
create policy "calendar_select" on public.working_calendar for select to authenticated using (true);
create policy "calendar_write" on public.working_calendar for all to authenticated using (public.is_ppc()) with check (public.is_ppc());

-- tasks: read all, write PPC only
create policy "tasks_select" on public.tasks for select to authenticated using (true);
create policy "tasks_insert" on public.tasks for insert to authenticated with check (public.is_ppc() and created_by = auth.uid());
create policy "tasks_update" on public.tasks for update to authenticated using (public.is_ppc()) with check (public.is_ppc());
create policy "tasks_delete" on public.tasks for delete to authenticated using (public.is_ppc());

-- progress: read all, append as yourself
create policy "progress_select" on public.task_progress for select to authenticated using (true);
create policy "progress_insert" on public.task_progress for insert to authenticated with check (reported_by = auth.uid());

-- mentions
create policy "mentions_select" on public.task_mentions for select to authenticated using (true);
create policy "mentions_insert" on public.task_mentions for insert to authenticated with check (mentioned_by = auth.uid());

-- notifications: own rows only; inserts happen via service role (edge functions)
create policy "notifications_select_own" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notifications_update_own" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- popup acks: own rows
create policy "popup_ack_all_own" on public.daily_popup_ack for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- escalation rules
create policy "rules_select" on public.escalation_rules for select to authenticated using (true);
create policy "rules_write" on public.escalation_rules for all to authenticated using (public.is_ppc()) with check (public.is_ppc());

-- ============ grants ============
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_ppc() to authenticated;

-- ============ realtime ============
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.tasks;
alter publication supabase_realtime add table public.task_progress;
