-- Teams such as PPC group people but should never receive tasks.
alter table public.departments add column if not exists is_assignable boolean not null default true;

update public.departments set is_assignable = false where name = 'PPC';
