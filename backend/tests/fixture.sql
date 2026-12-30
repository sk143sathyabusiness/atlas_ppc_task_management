-- Run only in an empty disposable database. Emulate the Supabase identity boundary.
\set ON_ERROR_STOP on
do $$ declare r text; begin
 foreach r in array array['anon','authenticated','service_role'] loop
   if not exists(select from pg_roles where rolname=r) then execute format('create role %I',r); end if;
 end loop;
end $$;
create schema auth;
create table auth.users(id uuid primary key,email text,encrypted_password text,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$select current_setting('atlas.test_user',true)::uuid$$;
grant usage on schema auth to authenticated;
create schema storage;
create table storage.buckets (
  id text primary key,
  name text not null unique,
  owner uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  public boolean default false,
  avif_autodetection boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner_id text,
  type text not null default 'STANDARD',
  versioning_status text not null default 'DISABLED',
  lifecycle_configuration jsonb,
  lifecycle_configuration_generation uuid
);
create publication supabase_realtime;
\ir ../supabase/migrations/20261216080000_init.sql
\ir ../supabase/migrations/20261216080100_seed_escalation_rules.sql
\ir ../supabase/migrations/20261216093000_notify_triggers.sql
\ir ../supabase/migrations/20261216120000_roles_enum.sql
\ir ../supabase/migrations/20261216120100_roles_and_approval.sql
\ir ../supabase/migrations/20261217090000_hod_assignment_and_logs.sql
\ir ../supabase/migrations/20261217120000_permissions.sql
\ir ../supabase/migrations/20261217130000_departments_assignable.sql
\ir ../supabase/migrations/20261217140000_people_rights_split.sql
\ir ../supabase/migrations/20261218090000_ppc_people_focus.sql
\ir ../supabase/migrations/20261218100000_users_add_description.sql
\ir ../supabase/migrations/20261218110000_atlas_email_only.sql
\ir ../supabase/migrations/20261218120000_notification_type_security.sql
\ir ../supabase/migrations/20261218120100_password_change_log.sql
\ir ../supabase/migrations/20261218120200_password_change_via_rpc.sql
\ir ../supabase/migrations/20261222100000_revoked_notification_type.sql
\ir ../supabase/migrations/20261222100100_bulk_revoke_tasks.sql
\ir ../supabase/migrations/20261224120000_v_task_summary.sql
\ir ../supabase/migrations/20261225090000_production.sql
\ir ../supabase/migrations/20261226090000_ppc_assignments.sql
\ir ../supabase/migrations/20261226093000_ppc_notifications.sql
\ir ../supabase/migrations/20261226100000_ppc_assignments_eta.sql
\ir ../supabase/migrations/20261226120000_ppc_month_week_report.sql
\ir ../supabase/migrations/20261229090000_security_hardening.sql
\ir ../supabase/migrations/20261230090000_ppc_notification_delivery.sql
\ir ../supabase/migrations/20261230095000_atlas_source_snapshots.sql
\ir ../supabase/migrations/20261230100000_atlas_source_storage.sql
\ir ../supabase/migrations/20261230110000_atlas_api_keepalive.sql
\ir ../supabase/migrations/20261230113000_cron_request_timeouts.sql
\ir production.sql
