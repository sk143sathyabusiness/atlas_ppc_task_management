-- pg_net defaults to a 5 second timeout. Scheduled notification functions
-- send mail over SMTP and legitimately take longer, so the client timed out
-- and recorded null responses even when the Edge Function completed.
-- Keep the client timeout below the Edge Function wall-clock limit.

do $timeouts$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule(
      'atlas-morning-digest',
      '0 3 * * 1-5',
      $job$
      select net.http_post(
        url := 'https://cbilofenjsciqtxxmhhx.supabase.co/functions/v1/morning-digest',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
      );
      $job$
    );

    perform cron.schedule(
      'atlas-reminder-cron',
      '0 * * * *',
      $job$
      select net.http_post(
        url := 'https://cbilofenjsciqtxxmhhx.supabase.co/functions/v1/reminder-cron',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
      );
      $job$
    );

    perform cron.schedule(
      'atlas-escalation-cron',
      '15 * * * *',
      $job$
      select net.http_post(
        url := 'https://cbilofenjsciqtxxmhhx.supabase.co/functions/v1/escalation-cron',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
      );
      $job$
    );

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
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
      );
      $job$
    );
  end if;
end;
$timeouts$;
