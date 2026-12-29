-- PPC alert email delivery. Clients only enqueue disabled rows into
-- ppc_notifications (see 20261229090000_security_hardening.sql); the
-- service-role ppc-notify-cron worker claims due rows atomically, resolves
-- approved recipients, sends email through SMTP/Gmail and records the result.

alter table public.ppc_notifications
  add column if not exists attempts integer not null default 0,
  add column if not exists last_attempt_at timestamptz,
  add column if not exists sent_at timestamptz;

create index if not exists ppc_notifications_due_idx
  on public.ppc_notifications(status, created_at)
  where status in ('disabled', 'pending', 'failed');

-- Claim up to p_limit due rows: new alerts ('disabled'), failed alerts with
-- retry budget left, and stale 'pending' rows left behind by a dead worker.
-- Attempts are incremented at claim time so a crash cannot loop forever.
create or replace function public.ppc_claim_notifications(p_limit integer default 25)
returns setof public.ppc_notifications
language sql
security definer
set search_path = public, pg_temp
as $$
  with picked as (
    select n.id
    from public.ppc_notifications n
    where n.attempts < 3
      and (
        n.status in ('disabled', 'failed')
        or (n.status = 'pending' and n.last_attempt_at < now() - interval '15 minutes')
      )
    order by n.created_at, n.id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.ppc_notifications n
     set status = 'pending',
         attempts = n.attempts + 1,
         last_attempt_at = now(),
         error = null
    from picked
   where n.id = picked.id
  returning n.*;
$$;

revoke all on function public.ppc_claim_notifications(integer) from public, anon, authenticated;
grant execute on function public.ppc_claim_notifications(integer) to service_role;

-- Deliver queued PPC alerts every 15 minutes. Guarded so plain PostgreSQL
-- fixtures without pg_cron/vault still migrate cleanly.
do $schedule$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net')
     and to_regclass('vault.decrypted_secrets') is not null then
    perform cron.schedule(
      'atlas-ppc-notify-cron',
      '*/15 * * * *',
      $job$
      select net.http_post(
        url := 'https://cbilofenjsciqtxxmhhx.supabase.co/functions/v1/ppc-notify-cron',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb
      );
      $job$
    );
  end if;
end;
$schedule$;
