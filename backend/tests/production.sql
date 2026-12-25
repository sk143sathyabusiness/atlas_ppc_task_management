-- Local PostgreSQL only. The fixture's auth.uid() reads atlas.test_user.
begin;
create function pg_temp.act(data jsonb) returns uuid language sql as $$
 select public.production_apply(data||jsonb_build_object('request',gen_random_uuid()))
$$;
do $$
declare
 p uuid:=gen_random_uuid(); h uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
 line uuid; t uuid; next_t uuid; route jsonb; release jsonb; i text; n int; failures text[]:='{}'; outsider uuid:=gen_random_uuid();
begin
 insert into public.departments(id,name,code) values(d,'Test floor','TEST');
 insert into auth.users(id,email) values(p,'ppc-test@atlas.com'),(h,'hod-test@atlas.com');
 update public.profiles set status='approved',role='ppc' where id=p;
 update public.profiles set status='approved',role='hod',department_id=d where id=h;
 insert into auth.users(id,email) values(outsider,'other-floor@atlas.com');
 update profiles set status='approved' where id=outsider;
 perform set_config('atlas.test_user',p::text,true);
 line:=pg_temp.act('{"op":"import","data":{"identity":"test","buyer":"1","po":"001","design":"Rose","designNo":"01","ordered":1000,"issued":700,"ex":"2026-12-26"}}');
 select jsonb_agg(jsonb_build_object('stage',stage,'department',d)) into route from unnest(array['Cutting','Sewing','Packing','Ready','Dispatch']) stage;
 release:=jsonb_build_object('request',gen_random_uuid(),'op','release','line',line,'version',1,'trip','T01','mode','cumulative','qty',700,'total',700,'date',current_date,'route',route);
 perform public.production_apply(release);
 perform public.production_apply(release);
 assert (select count(*) from production_steps where line_id=line)=5;
 select task_id into t from production_steps where line_id=line and seq=1;
 select task_id into next_t from production_steps where line_id=line and seq=2;
 begin perform pg_temp.act(release||'{"trip":"T02"}'); raise exception 'stale release accepted'; exception when serialization_failure then null; end;
 perform set_config('atlas.test_user',h::text,true);
 begin perform pg_temp.act('{"op":"import","data":{}}'); raise exception 'role bypass'; exception when insufficient_privilege then null; end;
 begin insert into task_progress(task_id,delta_units,reported_by) values(t,1,h); raise exception 'legacy bypass'; exception when insufficient_privilege then null; end;
 begin update tasks set status='cancelled' where id=t; raise exception 'legacy edit'; exception when insufficient_privilege then null; end;
 n:=2;
 foreach i in array array['receive','complete','send','receive'] loop
   perform pg_temp.act(jsonb_build_object('line',line,'version',n,'op',i,'task',case when n=5 then next_t else t end,'qty',case when n=5 then 50 else 100 end));
   n:=n+1;
 end loop;
 assert (select done from tasks where id=t)=100;
 begin perform pg_temp.act(jsonb_build_object('line',line,'version',n,'op','complete','task',next_t,'qty',51)); raise exception 'overrun'; exception when check_violation then null; end;
 perform pg_temp.act(jsonb_build_object('line',line,'version',n,'op','commit','task',next_t,'date',current_date-1));
 assert exists(select 1 from production_alerts where task_id=next_t and resolved_at is null);
 assert exists(select 1 from notifications where user_id=h);
 perform set_config('atlas.test_user',p::text,true);
 begin
   perform pg_temp.act(jsonb_build_object('line',line,'version',7,'op','import','note','reviewed','data',(select data from production_lines where id=line)||'{"designNo":"02"}'::jsonb));
   raise sqlstate 'ZZ001';
 exception when sqlstate 'ZZ001' then failures:=array_append(failures,'design overwrite'); when check_violation then null; end;
 begin
   perform pg_temp.act(release||'{"version":7,"trip":"T02","qty":100,"total":100,"mode":"latest","sourceRef":"ticket-7"}');
   perform pg_temp.act(release||'{"version":8,"trip":"T03","qty":100,"total":100,"mode":"row","sourceRef":"ticket-7"}');
   raise sqlstate 'ZZ001';
 exception when sqlstate 'ZZ001' then failures:=array_append(failures,'duplicate issue'); when unique_violation then null; end;
 perform set_config('atlas.test_user',outsider::text,true);
 set local role authenticated;
 if exists(select from production_lines where id=line) or exists(select from production_events where line_id=line) then failures:=array_append(failures,'unrelated account read'); end if;
 reset role;
 perform set_config('atlas.test_user',h::text,true);
 select task_id into t from production_steps where line_id=line and stage='Dispatch';
 begin
   perform pg_temp.act(jsonb_build_object('line',line,'version',7,'op','depart','task',t,'qty',500,'date',current_date-1,'note','Gate 41'));
   perform pg_temp.act(jsonb_build_object('line',line,'version',8,'op','depart','task',t,'qty',200,'date',current_date,'note','Gate 42'));
   assert (select done from tasks where id=t)=700;
   assert exists(select from production_alerts a join production_steps s using(task_id) where s.stage='Ready' and s.line_id=line and a.resolved_at is null);
 exception when others then failures:=array_append(failures,sqlerrm); end;
 assert cardinality(failures)=0, failures::text;
end $$;
rollback;
