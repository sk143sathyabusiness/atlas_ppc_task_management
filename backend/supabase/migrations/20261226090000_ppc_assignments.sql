create table if not exists public.ppc_staff (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id),
  name text not null,
  department text not null check (department in ('cutting','sewing','checking','trims','packing','warehouse')),
  factory text not null default '',
  location text not null default '',
  role text not null default 'employee',
  is_hod boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.ppc_assignments (
  id uuid primary key default gen_random_uuid(),
  article_id text not null,
  department text not null check (department in ('cutting','sewing','checking','trims','packing','warehouse')),
  factory text not null default '',
  location text not null default '',
  assignee_id uuid references public.ppc_staff(id),
  resolution_path text not null check (resolution_path in ('employee','hod_fallback','unresolved')),
  status text not null default 'draft' check (status in ('draft','released')),
  note text,
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(article_id, department)
);

create or replace function public.ppc_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists ppc_assignments_touch_updated_at on public.ppc_assignments;
create trigger ppc_assignments_touch_updated_at before update on public.ppc_assignments
for each row execute function public.ppc_touch_updated_at();

alter table public.ppc_staff enable row level security;
alter table public.ppc_assignments enable row level security;

drop policy if exists ppc_staff_read on public.ppc_staff;
create policy ppc_staff_read on public.ppc_staff for select to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='approved'));

drop policy if exists ppc_assignments_read on public.ppc_assignments;
create policy ppc_assignments_read on public.ppc_assignments for select to authenticated
using (
  exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='approved' and p.role in ('ppc','admin','master_admin','management'))
  or exists(select 1 from public.ppc_staff s where s.id=ppc_assignments.assignee_id and s.profile_id=auth.uid() and s.active=true)
);

create or replace function public.ppc_upsert_assignment(cmd jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor_id uuid := auth.uid();
  me profiles;
  aid text := trim(coalesce(cmd->>'article_id',''));
  dep text := lower(trim(coalesce(cmd->>'department','')));
  fac text := trim(coalesce(cmd->>'factory',''));
  loc text := trim(coalesce(cmd->>'location',''));
  note_text text := nullif(trim(coalesce(cmd->>'note','')), '');
  assignee uuid;
  path text := 'unresolved';
  existing ppc_assignments;
  out_id uuid;
begin
  select * into me from public.profiles where id=actor_id and status='approved';
  if not found or me.role not in ('ppc','admin','master_admin','management') then
    raise insufficient_privilege using message='PPC role required';
  end if;
  if aid = '' or dep not in ('cutting','sewing','checking','trims','packing','warehouse') then
    raise exception 'article_id and valid department required';
  end if;

  select * into existing from public.ppc_assignments where article_id=aid and department=dep for update;

  select s.id into assignee
  from public.ppc_staff s
  where s.active=true and lower(s.department)=dep and not s.is_hod and lower(trim(s.factory))=lower(fac) and lower(trim(s.location))=lower(loc)
  order by s.name, s.id
  limit 1;
  if assignee is not null then
    path := 'employee';
  else
    select s.id into assignee
    from public.ppc_staff s
    where s.active=true and lower(s.department)=dep and s.is_hod
    order by s.name, s.id
    limit 1;
    if assignee is not null then path := 'hod_fallback'; end if;
  end if;

  if existing.id is null then
    insert into public.ppc_assignments(article_id,department,factory,location,assignee_id,resolution_path,status,note,created_by,updated_by)
    values (aid,dep,fac,loc,assignee,path,'draft',note_text,actor_id,actor_id)
    returning id into out_id;
  else
    -- idempotent: keep released status/progress; refresh assignee/note/location
    update public.ppc_assignments
      set factory=fac, location=loc, assignee_id=assignee, resolution_path=path,
          note=coalesce(note_text, ppc_assignments.note),
          updated_by=actor_id
    where id=existing.id
    returning id into out_id;
  end if;
  return out_id;
end;
$$;

create or replace function public.ppc_release_assignment(p_id uuid) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor_id uuid := auth.uid();
  me profiles;
  out_id uuid;
begin
  select * into me from public.profiles where id=actor_id and status='approved';
  if not found or me.role not in ('ppc','admin','master_admin','management') then
    raise insufficient_privilege using message='PPC role required';
  end if;
  update public.ppc_assignments set status='released', updated_by=actor_id where id=p_id and status='draft' returning id into out_id;
  if out_id is null then
    select id into out_id from public.ppc_assignments where id=p_id;
  end if;
  return out_id;
end;
$$;

revoke execute on function public.ppc_upsert_assignment(jsonb) from public,anon;
grant execute on function public.ppc_upsert_assignment(jsonb) to authenticated;
revoke execute on function public.ppc_release_assignment(uuid) from public,anon;
grant execute on function public.ppc_release_assignment(uuid) to authenticated;
