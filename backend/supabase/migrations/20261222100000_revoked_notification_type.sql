-- New notification type: a task assignment was revoked.
-- Kept in its own migration so the value can be used by the next migration.
alter type public.notification_type add value if not exists 'revoked';
