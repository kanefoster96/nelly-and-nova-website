-- The holiday reminders (lib/holidays/reminders.ts): who has a regular session
-- during a closure, and their first one in it. The evening job emails the
-- owners a week before, and the day before each dog's first missed session.
create or replace function public.nn_holiday_sessions(p_start date, p_end date)
returns table (account_id uuid, dog_id uuid, dog_name text, first_date date)
language sql stable security definer set search_path = public as $$
  select pl.account_id, pl.dog_id, d.name, min(x::date)
  from public.placements pl
  join public.dogs d on d.id = pl.dog_id
  cross join generate_series(p_start, p_end, interval '1 day') x
  where pl.account_id is not null
    and p_end >= p_start and p_end - p_start <= 60
    and public.nn_placement_on(pl.id, x::date)
  group by pl.account_id, pl.dog_id, d.name;
$$;
revoke execute on function public.nn_holiday_sessions(date, date) from public, anon, authenticated;
grant execute on function public.nn_holiday_sessions(date, date) to service_role;
