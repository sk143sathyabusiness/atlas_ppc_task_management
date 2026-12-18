-- New notification type for security events (password changes).
alter type public.notification_type add value if not exists 'security';
