-- Adding a person no longer sends an invite email; accounts are created directly.
update public.permissions
set description = 'Add a person by email'
where code = 'users.add';
