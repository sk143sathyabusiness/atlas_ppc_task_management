create table public.production_lines (
 id uuid primary key default gen_random_uuid(), identity_key text not null unique,
 data jsonb not null, version integer not null default 1,
 ordered integer not null check(ordered>0), released integer not null default 0 check(released between 0 and ordered),
 ex date, pp date, planner uuid not null references public.profiles,
 created_at timestamptz not null default now()
);
alter table public.tasks add column production_line_id uuid references public.production_lines;
create index tasks_production_line on public.tasks(production_line_id) where production_line_id is not null;
create table public.production_issues (
 trip text primary key check(length(trip)>0), total integer not null check(total>0),
 allocated integer not null default 0 check(allocated between 0 and total),
 issue_date date not null, mode text not null check(mode in ('manual','cumulative','latest','row'))
);
create table public.production_allocations (
 id uuid primary key default gen_random_uuid(), line_id uuid not null references public.production_lines,
 trip text not null references public.production_issues, quantity integer not null check(quantity>0),
 source_ref text, unique(line_id,source_ref), unique(line_id,trip)
);
create table public.production_steps (
 task_id uuid primary key references public.tasks, line_id uuid not null references public.production_lines,
 allocation_id uuid not null references public.production_allocations, seq integer not null,
 stage text not null check(length(trim(stage))>0), location text, department uuid not null references public.departments,
 owner_id uuid not null references public.profiles, original_due date, confirmed_due date,
 received integer not null default 0, sent integer not null default 0 check(sent between 0 and received),
 unique(allocation_id,seq)
);
create index production_steps_line on public.production_steps(line_id);
create table public.production_events (
 request uuid primary key, line_id uuid not null references public.production_lines,
 actor uuid not null references public.profiles, task_id uuid references public.production_steps,
 op text not null, payload jsonb not null, created_at timestamptz not null default now()
);
create index production_events_line on public.production_events(line_id,created_at);
create table public.production_alerts (
 id uuid primary key default gen_random_uuid(), line_id uuid not null references public.production_lines,
 task_id uuid references public.production_steps, issue text not null, owner_id uuid not null references public.profiles,
 priority integer not null, reason text not null, due date, created_at timestamptz not null default now(),
 resolved_at timestamptz, acknowledged_at timestamptz
);
create unique index production_alert_open on public.production_alerts(line_id,issue) where resolved_at is null;
create table public.production_owners (
 department uuid not null references public.departments, factory text not null, location text not null,
 owner_id uuid not null references public.profiles, primary key(department,factory,location)
);
create function public.production_visible(lid uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select from profiles p where p.id=auth.uid() and p.status='approved' and (
   p.role in ('ppc','admin','master_admin','management') or
   exists(select from production_steps s where s.line_id=lid and (s.owner_id=p.id or (s.department=p.department_id and p.role='hod'))) or
   exists(select from production_alerts a where a.line_id=lid and a.owner_id=p.id and a.resolved_at is null)))
$$;
revoke execute on function public.production_visible(uuid) from public,anon;
grant execute on function public.production_visible(uuid) to authenticated;
do $$ declare tab text; begin
 foreach tab in array array['production_lines','production_issues','production_allocations','production_steps','production_events','production_alerts','production_owners'] loop
   execute format('alter table public.%I enable row level security',tab);
   execute format('revoke all on public.%I from public,anon,authenticated',tab);
   execute format('grant select on public.%I to authenticated',tab);
   if tab in ('production_steps','production_allocations','production_events','production_alerts') then
     execute format('create policy scoped_read on public.%I for select to authenticated using (public.production_visible(line_id))',tab);
   end if;
 end loop;
end $$;
create policy scoped_read on public.production_lines for select to authenticated using (public.production_visible(id));
create policy scoped_read on public.production_issues for select to authenticated using (exists(select from production_allocations a where a.trip=production_issues.trip));
create policy scoped_read on public.production_owners for select to authenticated using (is_approved() and is_ppc());
create policy production_scoped on public.tasks as restrictive for select to authenticated using (production_line_id is null or production_visible(production_line_id));
create policy production_scoped on public.task_progress as restrictive for select to authenticated using (exists(select from tasks t where t.id=task_id));
alter view public.v_task_summary set (security_invoker=true);

-- Both the old progress endpoint and the bulk revoke RPC must respect linked tasks.
create function public.production_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare linked boolean;
begin
 if tg_table_name='tasks' then
   linked:=case when tg_op='DELETE' then old.production_line_id is not null
            when tg_op='INSERT' then new.production_line_id is not null
            else old.production_line_id is not null or new.production_line_id is not null end;
 else
   linked:=exists(select from tasks where id in (old.task_id,new.task_id) and production_line_id is not null);
 end if;
 if linked and current_setting('atlas.production_write',true) is distinct from 'allowed' then
   raise insufficient_privilege using message='Use Production to update a trip task';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger production_guard before insert or update or delete on public.tasks for each row execute function public.production_guard();
create trigger production_guard before insert or update or delete on public.task_progress for each row execute function public.production_guard();

create function public.production_refresh(lid uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare
 l production_lines; s record; today date:=(now() at time zone 'Asia/Kolkata')::date;
 context_label text; active text[]:='{}'; prior production_alerts; dispatched integer;
begin
 select * into strict l from production_lines where id=lid for update;
 context_label:=concat_ws(' · ',l.data->>'po',l.data->>'designNo',l.data->>'design',l.data->>'article');
 select coalesce(sum(t.done),0) into dispatched from production_steps p join tasks t on t.id=p.task_id where p.line_id=lid and p.stage='Dispatch';
 for s in
   with steps as (
     select p.*, t.quantity-t.done as balance,a.trip,coalesce(p.confirmed_due,p.original_due) as deadline
     from production_steps p join tasks t on t.id=p.task_id join production_allocations a on a.id=p.allocation_id
     where p.line_id=lid and t.done<t.quantity
   )
   select 'deadline' as issue, null::uuid as task_id,l.planner as owner_id, l.ex as due,
     case when l.ex-today<=2 then 1 when l.ex-today<=5 then 2 else 3 end as priority,
     case when l.ex is null then 'Confirm ex-factory date' else format('Confirm departure · %s pcs outstanding',l.ordered-dispatched) end as reason
     where dispatched<l.ordered and (l.ex is null or l.ex<=today+5)
   union all select 'meeting',null,l.planner,null,3,'Confirm PP meeting date' where l.pp is null
   union all select 'warehouse',null,l.planner,(l.data->>'warehouseDue')::date,case when (l.data->>'warehouseDue')::date<today then 2 else 3 end,
     format('Confirm warehouse issue · %s pcs unreleased',l.ordered-l.released) where l.released<l.ordered
   union all select task_id::text,task_id,owner_id,deadline,
     case when confirmed_due>l.ex or (stage in ('Packing','Ready','Dispatch') and l.ex<=today+2) then 1
       when confirmed_due<today or (stage in ('Packing','Ready','Dispatch') and l.ex<=today+5) then 2 else 3 end,
     format('%s · %s · %s pcs · %s',trip,stage,balance,case when confirmed_due is null then 'Confirm commitment' when confirmed_due<today then 'Overdue' else 'Confirm balance' end)
     from steps where confirmed_due is null or confirmed_due<=today+1 or confirmed_due>l.ex or (stage in ('Packing','Ready','Dispatch') and l.ex<=today+5)
   union all select e.request::text,e.task_id,(e.payload->>'owner')::uuid,(e.payload->>'date')::date,
      case when (e.payload->>'date')::date<today or e.payload->>'blocked'='true' then 2 else 3 end,e.payload->>'note'
      from production_events e where e.line_id=lid and e.op='request' and not exists
       (select from production_events z where z.line_id=lid and z.op='resolve' and z.payload->>'reference'=e.request::text)
 loop
   active:=array_append(active,s.issue);
   select * into prior from production_alerts where line_id=lid and issue=s.issue and resolved_at is null;
   insert into production_alerts(line_id,task_id,issue,owner_id,priority,reason,due)
    values(lid,s.task_id,s.issue,s.owner_id,s.priority,s.reason,s.due)
    on conflict(line_id,issue) where resolved_at is null do update set priority=excluded.priority,owner_id=excluded.owner_id,
      reason=excluded.reason,due=excluded.due,acknowledged_at=case when excluded.priority<production_alerts.priority or production_alerts.owner_id<>excluded.owner_id then null else production_alerts.acknowledged_at end;
   if prior.id is null or prior.priority>s.priority or prior.owner_id<>s.owner_id then
     insert into notifications(user_id,task_id,type,title,body)
     select p.id,s.task_id,'escalation',format('P%s · %s',s.priority,context_label),
       concat_ws(' · ',s.reason,'Due '||s.due,'PP age '||(today-l.pp)||'d','Ex-factory '||l.ex)
     from profiles p where p.status='approved' and (p.id=s.owner_id or (p.id=l.planner and s.priority<=2)
       or (p.role='hod' and p.department_id=(select department_id from profiles where id=s.owner_id))
       or (p.role='management' and s.priority=1 and l.ex<today));
   end if;
 end loop;
 update production_alerts set resolved_at=now() where line_id=lid and resolved_at is null and not(issue=any(active));
end $$;
revoke execute on function public.production_refresh(uuid) from public,anon,authenticated;
do $$ begin
 if exists(select from pg_extension where extname='pg_cron') then
   perform cron.schedule('production-rollover','30 18 * * *','select public.production_refresh(id) from public.production_lines order by id');
 end if;
end $$;

create function public.production_apply(cmd jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare
 actor_id uuid:=auth.uid(); op_name text:=cmd->>'op'; req uuid:=(cmd->>'request')::uuid;
 lid uuid:=(cmd->>'line')::uuid; tid uuid:=(cmd->>'task')::uuid; q integer:=(cmd->>'qty')::integer;
 day date:=nullif(cmd->>'date','')::date; note text:=trim(cmd->>'note'); d jsonb:=cmd->'data';
 me profiles; l production_lines; prior production_events; st production_steps; job tasks; warehouse production_issues;
 trip_ref text:=upper(trim(cmd->>'trip')); allocation uuid; item jsonb; dept uuid; person uuid;
 factory text; loc text; proposed date; n int:=0; available integer; stages text[]; linked uuid; allow_plan boolean;
begin
 select * into me from profiles where id=actor_id and status='approved';
 if not found or req is null then raise insufficient_privilege; end if;
 allow_plan:=is_ppc() and has_permission('tasks.create');
 perform pg_advisory_xact_lock(hashtextextended(req::text,0));
 select * into prior from production_events where request=req;
 if found then
   if prior.actor<>actor_id or prior.payload<>cmd then raise exception 'Request reference already used'; end if;
   return prior.line_id;
 end if;
 if op_name in ('import','release','assign') and not allow_plan then raise insufficient_privilege; end if;
 if op_name='import' and lid is null then
   if nullif(trim(d->>'identity'),'') is null or nullif(trim(d->>'po'),'') is null or nullif(trim(d->>'buyer'),'') is null then raise exception 'Buyer, PO and article key required'; end if;
   insert into production_lines(identity_key,data,ordered,ex,pp,planner)
    values(d->>'identity',d,(d->>'ordered')::integer,(d->>'ex')::date,(d->>'pp')::date,actor_id) returning id into lid;
 else
   select * into strict l from production_lines where id=lid for update;
   if l.version is distinct from (cmd->>'version')::int then raise serialization_failure using message='Line changed. Refresh and review.'; end if;
   update production_lines set version=version+1 where id=lid;
   if tid is not null then
     select * into strict st from production_steps where task_id=tid and line_id=lid;
     select * into strict job from tasks where id=tid for update;
   end if;
   perform set_config('atlas.production_write','allowed',true);
   case
   when op_name='import' then
     if l.identity_key is distinct from d->>'identity' or nullif(note,'') is null then raise exception 'Review changes and provide a reason'; end if;
     if exists(select from unnest(array['po','buyer','designNo','design','article','product','size','colour','process']) k
         where upper(trim(l.data->>k)) is distinct from upper(trim(d->>k))) then raise check_violation using message='Different PO or article. Review the source identity.'; end if;
     update production_lines set data=d,ordered=(d->>'ordered')::integer,pp=(d->>'pp')::date,ex=(d->>'ex')::date where id=lid;
   when op_name='release' then
     if day is null or day>(now() at time zone 'Asia/Kolkata')::date or q is null or q<=0 or q+l.released>l.ordered then raise check_violation using message='Check issue date or remaining quantity'; end if;
     if cmd->>'mode'='manual' and nullif(note,'') is null then raise exception 'Record who confirmed the issue'; end if;
     if cmd->>'mode'<>'manual' and (l.data->>'issued' is null or q+case when cmd->>'mode'='cumulative' then l.released else 0 end > (l.data->>'issued')::numeric) then raise exception 'Issue exceeds BD'; end if;
     insert into production_issues(trip,total,issue_date,mode) values(trip_ref,(cmd->>'total')::int,day,cmd->>'mode') on conflict do nothing;
     select * into strict warehouse from production_issues where trip=trip_ref for update;
     if warehouse.total<>(cmd->>'total')::int or warehouse.issue_date<>day or warehouse.mode<>cmd->>'mode' then raise exception 'Trip reference conflicts with an earlier issue'; end if;
     update production_issues set allocated=allocated+q where trip=trip_ref;
     if cmd->>'mode' in ('latest','row') and nullif(trim(cmd->>'sourceRef'),'') is null then raise exception 'Provide the issue record reference'; end if;
     insert into production_allocations(line_id,trip,quantity,source_ref) values(lid,trip_ref,q,upper(trim(coalesce(nullif(cmd->>'sourceRef',''),trip_ref)))) returning id into allocation;
     update production_lines set released=released+q where id=lid;
     factory:=upper(trim(coalesce(l.data->>'factory','')));
     select array_agg(value->>'stage' order by ord) into stages from jsonb_array_elements(cmd->'route') with ordinality as r(value,ord);
     if stages is null or cardinality(stages)>30 or stages[1]<>'Cutting' or array_position(stages,'Sewing') is null
        or stages[cardinality(stages)-2:cardinality(stages)]<>array['Packing','Ready','Dispatch']
        or (select count(distinct x) from unnest(stages) x)<>cardinality(stages) then raise exception 'Invalid process sequence'; end if;
     for item in select value from jsonb_array_elements(cmd->'route') loop
       n:=n+1; dept:=(item->>'department')::uuid; person:=nullif(item->>'owner','')::uuid;
       loc:=upper(trim(coalesce(item->>'location','')));
       if not exists(select from departments where id=dept and is_assignable) then raise exception 'Select an assignable department for %',stages[n]; end if;
       if person is null then
         select o.owner_id into person from production_owners o join profiles p on p.id=o.owner_id
           where o.department=dept and o.factory=upper(trim(coalesce(l.data->>'factory',''))) and o.location=loc and p.status='approved' and p.department_id=dept;
         if person is null then select (array_agg(id))[1] into person from profiles where department_id=dept and status='approved' and role='hod' having count(*)=1; end if;
       end if;
       if not exists(select from profiles where id=person and department_id=dept and status='approved') then raise exception 'Assign an approved owner for %',stages[n]; end if;
       if item->>'remember'='true' then
         insert into production_owners values(dept,factory,loc,person) on conflict on constraint production_owners_pkey do update set owner_id=excluded.owner_id;
       end if;
       proposed:=(l.data->'due'->>stages[n])::date;
       insert into tasks(title,style_ref,quantity,department_id,created_by,priority,planned_end,production_line_id)
        values(concat_ws(' · ',l.data->>'po',l.data->>'designNo',l.data->>'design',l.data->>'article',trip_ref,stages[n]),l.data->>'po',q,dept,actor_id,coalesce((cmd->>'priority')::int,3),proposed,lid) returning id into linked;
       insert into production_steps(task_id,line_id,allocation_id,seq,stage,location,department,owner_id,original_due)
         values(linked,lid,allocation,n,stages[n],loc,dept,person,proposed);
       insert into notifications(user_id,task_id,type,title,body) select person,linked,'assigned',title,'Confirm your commitment' from tasks where id=linked;
     end loop;
   when op_name='assign' then
     person:=(cmd->>'owner')::uuid;
     if nullif(note,'') is null or not exists(select from profiles where id=person and status='approved' and department_id=st.department) then raise exception 'Select owner and reason'; end if;
     update production_steps set owner_id=person where task_id=tid;
   when op_name in ('receive','complete','send','commit','depart') then
     if tid is null or not coalesce(me.id=st.owner_id or (me.role='hod' and me.department_id=st.department),false) then raise insufficient_privilege; end if;
     if op_name='commit' then
       if day is null or job.done=job.quantity or (day<>coalesce(st.confirmed_due,st.original_due) and nullif(note,'') is null) then raise exception 'Supply a date and reason for revisions on open work'; end if;
       update production_steps set confirmed_due=day where task_id=tid;
     else
       if q is null or q<=0 then raise check_violation; end if;
       if op_name='receive' then
         if st.seq=1 then available:=job.quantity;
         else select sent into strict available from production_steps where allocation_id=st.allocation_id and seq=st.seq-1; end if;
         if st.received+q>available then raise check_violation using message='Exceeds handed-over quantity'; end if;
         update production_steps set received=received+q where task_id=tid;
       elsif op_name='depart' then
         if st.stage<>'Dispatch' or day is null or day>(now() at time zone 'Asia/Kolkata')::date or nullif(note,'') is null or job.done+q>job.quantity then
           raise check_violation using message='Check departure date, gate reference and outstanding quantity'; end if;
         if exists(select from production_events e where e.task_id=tid and e.op='depart' and upper(trim(e.payload->>'note'))=upper(note)) then raise exception 'Gate reference already recorded'; end if;
         insert into task_progress(task_id,delta_units,reported_by,note) values(tid,q,actor_id,note);
         if job.done+q=job.quantity then
           update tasks set completed_at=(greatest(day,(select max((e.payload->>'date')::date) from production_events e where e.task_id=tid and e.op='depart'))::timestamp at time zone 'Asia/Kolkata') where id=tid;
         end if;
       elsif op_name='complete' then
         if st.stage='Dispatch' then raise exception 'Record a dated departure'; end if;
         if job.done+q>st.received then raise check_violation using message='Confirm receipt before reporting'; end if;
         insert into task_progress(task_id,delta_units,reported_by,note) values(tid,q,actor_id,note);
       else
         if st.sent+q>job.done or st.stage='Dispatch' then raise check_violation using message='Exceeds completed quantity'; end if;
         update production_steps set sent=sent+q where task_id=tid;
         insert into notifications(user_id,task_id,type,title,body) select a.owner_id,a.task_id,'progress_update',t.title,format('Confirm receipt of %s pcs',q) from production_steps a join tasks t on t.id=a.task_id where a.allocation_id=st.allocation_id and a.seq=st.seq+1;
       end if;
     end if;
   when op_name in ('request','trim','resolve','ack') then
     if op_name='ack' then
       update production_alerts set acknowledged_at=now() where id=(cmd->>'reference')::uuid and line_id=lid and owner_id=actor_id and resolved_at is null;
       if not found then raise insufficient_privilege; end if;
     elsif op_name='resolve' then
       if nullif(note,'') is null or not exists(select from production_events where line_id=lid and op='request' and request=(cmd->>'reference')::uuid and (allow_plan or payload->>'owner'=actor_id::text)) then raise insufficient_privilege; end if;
     else
       if not coalesce(allow_plan or st.owner_id=actor_id or (me.role='hod' and me.department_id=st.department),false) then raise insufficient_privilege; end if;
       if nullif(note,'') is null then raise exception 'Describe the item'; end if;
       if op_name='request' and not exists(select from profiles where id=(cmd->>'owner')::uuid and status='approved') then raise exception 'Choose a responsible person'; end if;
       if op_name='trim' and (not allow_plan or coalesce((cmd->>'rate')::numeric,0)<=0 or (cmd->>'received')::numeric<0 or nullif(trim(cmd->>'reference'),'') is null) then raise exception 'Check consumption and Stores reference'; end if;
     end if;
   else raise exception 'Unknown production operation';
   end case;
   perform set_config('atlas.production_write','',true);
 end if;
 insert into production_events(request,line_id,actor,task_id,op,payload) values(req,lid,actor_id,tid,op_name,cmd);
 perform production_refresh(lid);
 return lid;
end $$;
revoke execute on function public.production_apply(jsonb) from public,anon;
grant execute on function public.production_apply(jsonb) to authenticated;
create function public.production_schema_version() returns integer language sql immutable as $$ select 20261225 $$;
grant execute on function public.production_schema_version() to anon,authenticated;
