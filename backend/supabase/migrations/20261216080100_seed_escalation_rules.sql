-- Default escalation rules
insert into public.escalation_rules (name, rule_type, delay_workdays, notify_role, notify_creator)
values
  ('Overdue task', 'overdue', 1, 'management', true),
  ('No progress 5 workdays', 'no_progress', 5, 'management', true),
  ('Behind plan rate', 'behind_plan', 2, 'management', true);
