-- Allow Sunday to be overridden as a working day (e.g. government holiday production).
alter table public.working_calendar
drop constraint working_calendar_sunday_not_workday;
