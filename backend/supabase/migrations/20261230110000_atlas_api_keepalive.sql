-- Render free web services spin down after 15 minutes without HTTP traffic,
-- which makes the next browser request fail with a CORS-less 502. Ping the
-- public health endpoint every 5 minutes so the API stays warm.

do $schedule$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule(
      'atlas-api-keepalive',
      '*/5 * * * *',
      $job$
      select net.http_get(
        url := 'https://trims-automation-api.onrender.com/api/health',
        timeout_milliseconds := 30000
      );
      $job$
    );
  end if;
end;
$schedule$;
