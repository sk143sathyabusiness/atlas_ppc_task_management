begin;

create table if not exists public.atlas_source_snapshots (
  user_id text not null check (btrim(user_id) <> ''),
  role text not null check (role in ('meeting', 'bom', 'master', 'plan')),
  source_kind text not null,
  location text not null,
  last_synced timestamptz,
  last_error text,
  data text,
  primary key (user_id, role)
);

alter table public.atlas_source_snapshots enable row level security;
revoke all on public.atlas_source_snapshots from public, anon, authenticated;
grant select, insert, update on public.atlas_source_snapshots to service_role;

commit;
