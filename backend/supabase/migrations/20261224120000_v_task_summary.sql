create or replace view public.v_task_summary as
select
  t.id,
  t.title,
  t.status,
  t.quantity,
  t.done,
  t.priority,
  t.created_at,
  round(extract(epoch from (now() - t.created_at)) / 86400.0)::int as aging_days,
  p.full_name as creator,
  (select pr.full_name
     from public.task_progress tp
     join public.profiles pr on pr.id = tp.reported_by
    where tp.task_id = t.id
    order by tp.created_at desc
    limit 1) as last_reporter,
  (select tp.note
     from public.task_progress tp
    where tp.task_id = t.id
    order by tp.created_at desc
    limit 1) as detail,
  case
    when t.status = 'completed' then 'completed'
    when t.planned_end is not null and t.planned_end < current_date then 'overdue'
    when t.done < t.quantity then 'behind_plan'
    else t.status::text
  end as highlight
from public.tasks t
join public.profiles p on p.id = t.created_by;

grant select on public.v_task_summary to authenticated;
grant select on public.v_task_summary to anon;
