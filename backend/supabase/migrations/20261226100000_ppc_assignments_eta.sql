alter table public.ppc_assignments
  add column if not exists eta date;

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
  eta_date date := nullif(trim(coalesce(cmd->>'eta','')), '')::date;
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
    insert into public.ppc_assignments(article_id,department,factory,location,assignee_id,resolution_path,status,note,eta,created_by,updated_by)
    values (aid,dep,fac,loc,assignee,path,'draft',note_text,eta_date,actor_id,actor_id)
    returning id into out_id;
  else
    -- idempotent: keep released status/progress; refresh assignee/note/location/eta
    update public.ppc_assignments
      set factory=fac, location=loc, assignee_id=assignee, resolution_path=path,
          note=coalesce(note_text, ppc_assignments.note),
          eta=coalesce(eta_date, ppc_assignments.eta),
          updated_by=actor_id
    where id=existing.id
    returning id into out_id;
  end if;
  return out_id;
end;
$$;
