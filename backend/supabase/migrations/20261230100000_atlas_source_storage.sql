begin;

insert into storage.buckets (id, name, public, file_size_limit)
values ('atlas-source-snapshots', 'atlas-source-snapshots', false, 52428800)
on conflict (id) do nothing;

alter table public.atlas_source_snapshots
  add column if not exists storage_path text;

revoke all on public.atlas_source_snapshots from public, anon, authenticated;
grant select, insert, update, delete on public.atlas_source_snapshots to service_role;

commit;
