-- Online Training welcome email
-- ----------------------------
-- When a trainer starts someone's Online Training (nn_membership_start_online),
-- the welcome email goes out from the website's twice daily jobs
-- (app/api/cron/register-reminders and app/api/cron/evening, through
-- lib/online/welcome.ts). Each membership is claimed once, atomically, so two
-- runs at the same moment can't send it twice; a send that fails is released
-- and tried again on the next run. Only memberships started in the last 7 days
-- are sent, so turning email on later never welcomes someone weeks late.

alter table public.placements add column if not exists welcome_emailed_at timestamptz;

-- Memberships that already exist have been welcomed in the app; don't email them now.
update public.placements set welcome_emailed_at = coalesce(created_at, now())
where service = 'online' and welcome_emailed_at is null;

create or replace function public.nn_online_welcome_claim(p_limit integer default 50)
returns table (placement_id uuid, email text, owner_name text, dog_name text)
language sql security definer set search_path = public as $$
  with picked as (
    select p.id
    from public.placements p
    where p.service = 'online'
      and p.welcome_emailed_at is null
      and p.account_id is not null
      and p.created_at >= now() - interval '7 days'
      and (p.end_on is null or p.end_on >= public.nn_today())
    order by p.created_at
    limit greatest(1, least(coalesce(p_limit, 50), 200))
    for update skip locked
  ), claimed as (
    update public.placements p set welcome_emailed_at = now()
    from picked where p.id = picked.id
    returning p.id, p.account_id, p.dog_id
  )
  select c.id, pr.email, pr.owner_name, d.name
  from claimed c
  join public.profiles pr on pr.id = c.account_id
  left join public.dogs d on d.id = c.dog_id;
$$;

-- A send that failed: try again on the next run.
create or replace function public.nn_online_welcome_release(p_placement_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.placements set welcome_emailed_at = null
  where id = p_placement_id and service = 'online';
$$;

revoke execute on function public.nn_online_welcome_claim(integer) from public, anon, authenticated;
revoke execute on function public.nn_online_welcome_release(uuid) from public, anon, authenticated;
grant execute on function public.nn_online_welcome_claim(integer) to service_role;
grant execute on function public.nn_online_welcome_release(uuid) to service_role;
