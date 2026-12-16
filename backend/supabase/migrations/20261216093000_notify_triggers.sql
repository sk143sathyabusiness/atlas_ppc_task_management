-- In-app notifications from data changes: assigned, mention, progress update.

-- New task -> notify the department's members
create or replace function public.notify_task_assigned()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, task_id, title, body)
  select
    p.id,
    'assigned',
    new.id,
    'New task assigned',
    new.title || ' → ' || coalesce((select name from public.departments where id = new.department_id), 'department')
  from public.profiles p
  where p.department_id = new.department_id;
  return new;
end;
$$;

create trigger trg_task_assigned
  after insert on public.tasks
  for each row execute function public.notify_task_assigned();

-- Mention -> notify the mentioned user
create or replace function public.notify_mention()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, task_id, title, body)
  select
    new.mentioned_user_id,
    'mention',
    new.task_id,
    'You were mentioned',
    t.title || ' – by ' || coalesce(p.full_name, p.email)
  from public.tasks t
  join public.profiles p on p.id = new.mentioned_by
  where t.id = new.task_id;
  return new;
end;
$$;

create trigger trg_mention_notify
  after insert on public.task_mentions
  for each row execute function public.notify_mention();

-- Progress reported -> notify the task creator
create or replace function public.notify_progress_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, task_id, title, body)
  select
    t.created_by,
    'progress_update',
    new.task_id,
    'Progress reported',
    t.title || ': +' || new.delta_units || ' units (' || t.done || '/' || t.quantity || ')'
  from public.tasks t
  where t.id = new.task_id;
  return new;
end;
$$;

create trigger trg_progress_notify
  after insert on public.task_progress
  for each row execute function public.notify_progress_update();
