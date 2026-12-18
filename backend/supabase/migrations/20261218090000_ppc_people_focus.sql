-- PPC focuses on people: adding and organising users. Broader admin
-- capabilities stay with admins, management and explicit grants.
update public.permissions
set default_roles = array_remove(default_roles, 'ppc')
where code in (
  'admin.access',
  'departments.manage',
  'calendar.manage',
  'escalation.manage',
  'logs.view',
  'permissions.manage'
);
