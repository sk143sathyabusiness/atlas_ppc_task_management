-- Month and week totals for saved production lines.
-- Week runs Monday to Sunday. A week sits in the month of its Monday.
-- Basis is the meeting date used: 'pp' (column A) or 'ex' (column F).

create or replace view public.v_ppc_month_week
with (security_invoker = true) as
with base as (
  select 'pp'::text as basis, pp as day, ordered, released
  from public.production_lines
  union all
  select 'ex'::text as basis, ex as day, ordered, released
  from public.production_lines
),
weeks as (
  select
    basis,
    date_trunc('week', day)::date as week_start,
    ordered,
    released
  from base
  where day is not null
)
select
  basis,
  to_char(week_start, 'YYYY-MM') as month,
  week_start,
  (week_start + 6) as week_end,
  count(*)::bigint as lines,
  coalesce(sum(ordered), 0)::bigint as ordered,
  coalesce(sum(released), 0)::bigint as released
from weeks
group by basis, month, week_start
union all
select
  basis,
  null::text as month,
  null::date as week_start,
  null::date as week_end,
  count(*)::bigint as lines,
  coalesce(sum(ordered), 0)::bigint as ordered,
  coalesce(sum(released), 0)::bigint as released
from base
where day is null
group by basis;

revoke all on public.v_ppc_month_week from public, anon;
grant select on public.v_ppc_month_week to authenticated;

create or replace function public.ppc_month_week_report(p_basis text default 'pp')
returns table (
  month text,
  week_start date,
  week_end date,
  lines bigint,
  ordered bigint,
  released bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_basis not in ('pp', 'ex') then
    raise exception 'Basis must be pp or ex';
  end if;
  if not exists (
    select from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
      and p.role in ('ppc', 'admin', 'master_admin', 'management')
  ) then
    raise insufficient_privilege;
  end if;
  return query
    select v.month, v.week_start, v.week_end, v.lines, v.ordered, v.released
    from public.v_ppc_month_week v
    where v.basis = p_basis
    order by v.week_start nulls last;
end $$;

revoke execute on function public.ppc_month_week_report(text) from public, anon;
grant execute on function public.ppc_month_week_report(text) to authenticated;
