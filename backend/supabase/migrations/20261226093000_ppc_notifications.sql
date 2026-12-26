create table if not exists public.ppc_notifications (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  kind text not null check (kind in ('task_released','ageing_breach','packing_short')),
  recipient text,
  subject text,
  body text,
  status text not null default 'disabled' check (status in ('pending','sent','disabled','failed')),
  error text,
  created_at timestamptz not null default now()
);

alter table public.ppc_notifications enable row level security;
drop policy if exists ppc_notifications_read on public.ppc_notifications;
create policy ppc_notifications_read on public.ppc_notifications for select to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='approved' and p.role in ('ppc','admin','master_admin','management')));
