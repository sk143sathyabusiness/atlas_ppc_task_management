-- Account approval + role hierarchy helpers + tightened RLS.
-- Hierarchy: master_admin > admin > ppc > management / hod / member.

create type public.profile_status as enum ('pending', 'approved', 'suspended');

alter table public.profiles add column status public.profile_status not null default 'pending';

-- Bootstrap: the first existing account becomes the master admin.
update public.profiles
set role = 'master_admin', status = 'approved'
where id = (select id from public.profiles order by created_at limit 1);

create or replace function public.is_approved()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved');
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role in ('master_admin', 'admin')
  );
$$;

create or replace function public.is_master_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'master_admin'
  );
$$;

-- Planning writes: PPC manager and admins.
create or replace function public.is_ppc()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('ppc', 'admin', 'master_admin')
  );
$$;

-- ---------- policy updates ----------
drop policy "profiles_write" on public.profiles;
create policy "profiles_write" on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy "tasks_select" on public.tasks;
create policy "tasks_select" on public.tasks for select to authenticated using (public.is_approved());

drop policy "tasks_insert" on public.tasks;
create policy "tasks_insert" on public.tasks for insert to authenticated
  with check (public.is_ppc() and created_by = auth.uid());

drop policy "tasks_update" on public.tasks;
create policy "tasks_update" on public.tasks for update to authenticated
  using (public.is_ppc()) with check (public.is_ppc());

drop policy "tasks_delete" on public.tasks;
create policy "tasks_delete" on public.tasks for delete to authenticated using (public.is_ppc());

drop policy "departments_select" on public.departments;
create policy "departments_select" on public.departments for select to authenticated using (public.is_approved());

drop policy "calendar_select" on public.working_calendar;
create policy "calendar_select" on public.working_calendar for select to authenticated using (public.is_approved());

drop policy "progress_select" on public.task_progress;
create policy "progress_select" on public.task_progress for select to authenticated using (public.is_approved());

drop policy "progress_insert" on public.task_progress;
create policy "progress_insert" on public.task_progress for insert to authenticated
  with check (public.is_approved() and reported_by = auth.uid());

grant execute on function public.is_approved() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_master_admin() to authenticated;
