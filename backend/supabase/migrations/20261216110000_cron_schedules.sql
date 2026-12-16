-- Scheduled jobs calling Edge Functions.
-- The service-role key lives in Vault (vault.secrets name = 'service_role_key'),
-- never in this file. Times are UTC: 03:00 UTC = 08:30 Asia/Kolkata.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Morning digest, workdays at 08:30 IST
select cron.schedule(
  'atlas-morning-digest',
  '0 3 * * 1-5',
  $$
  select net.http_post(
    url := 'https://cbilofenjsciqtxxmhhx.supabase.co/functions/v1/morning-digest',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Hourly reminders until complete
select cron.schedule(
  'atlas-reminder-cron',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://cbilofenjsciqtxxmhhx.supabase.co/functions/v1/reminder-cron',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Hourly escalation, offset 15 minutes after reminders
select cron.schedule(
  'atlas-escalation-cron',
  '15 * * * *',
  $$
  select net.http_post(
    url := 'https://cbilofenjsciqtxxmhhx.supabase.co/functions/v1/escalation-cron',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);
