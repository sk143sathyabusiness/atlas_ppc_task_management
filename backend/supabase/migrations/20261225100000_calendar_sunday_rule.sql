-- Sunday is always a non-working day; every other day is a working day by default.
-- Only explicitly marked special days (holidays) override this.
alter table public.working_calendar
add constraint working_calendar_sunday_not_workday
check (extract(dow from date) <> 0 or not is_workday);
