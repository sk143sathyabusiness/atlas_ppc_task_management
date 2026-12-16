-- Extend the role hierarchy. Kept in its own migration: new enum values
-- cannot be used in the same transaction that adds them.
alter type public.user_role add value if not exists 'master_admin';
alter type public.user_role add value if not exists 'admin';
alter type public.user_role add value if not exists 'hod';
