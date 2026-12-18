-- Only Atlas mail ids may create accounts. Applies to new auth users
-- (self sign-up, Google, admin API); existing accounts are untouched.
create or replace function public.enforce_atlas_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null and lower(new.email) not like '%@atlas.com' then
    raise exception 'Please use your Atlas mail id (@atlas.com) to create an account.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_atlas_email on auth.users;
create trigger trg_enforce_atlas_email
  before insert on auth.users
  for each row execute function public.enforce_atlas_email();
