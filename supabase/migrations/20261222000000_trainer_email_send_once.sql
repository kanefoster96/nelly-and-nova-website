-- Trainer emails: send once
-- -------------------------
-- The "Chase" payment button and Start onboarding / Re-send link email a
-- customer. A double tap (or two devices at once) must never send twice, so
-- each send first claims a key here. The claim is one atomic statement: the
-- first caller gets true, anyone else inside the window gets false and sends
-- nothing. A deliberate re-send after the window is allowed. A send that
-- fails is released so the trainer can try again straight away.

create table if not exists public.email_send_locks (
  key text primary key,
  claimed_at timestamptz not null default now()
);
-- No policies: only the security definer functions below touch it.
alter table public.email_send_locks enable row level security;

create or replace function public.nn_email_claim(p_key text, p_window_seconds integer default 600)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_ok boolean;
begin
  if not public.nn_is_admin() then raise exception 'Trainers only.'; end if;
  if p_key is null or length(p_key) = 0 or length(p_key) > 300 then raise exception 'Invalid key.'; end if;
  insert into public.email_send_locks as l (key, claimed_at) values (p_key, now())
  on conflict (key) do update set claimed_at = now()
    where l.claimed_at < now() - make_interval(secs => greatest(1, least(coalesce(p_window_seconds, 600), 86400)))
  returning true into v_ok;
  -- Tidy old keys now and then; they only matter inside their window.
  if random() < 0.02 then
    delete from public.email_send_locks where claimed_at < now() - interval '2 days';
  end if;
  return coalesce(v_ok, false);
end $$;

create or replace function public.nn_email_release(p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.nn_is_admin() then raise exception 'Trainers only.'; end if;
  delete from public.email_send_locks where key = p_key;
end $$;

revoke execute on function public.nn_email_claim(text, integer) from public, anon;
revoke execute on function public.nn_email_release(text) from public, anon;
grant execute on function public.nn_email_claim(text, integer) to authenticated, service_role;
grant execute on function public.nn_email_release(text) to authenticated, service_role;

-- Online Training welcome (in app notice and chat): "24/7 chat with our
-- trainers" instead of the 12 hour reply promise, which stays in the Terms.
create or replace function public.nn_membership_start_online(p_dog_id uuid, p_start_on date default null, p_goals text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_dog public.dogs;
  v_place uuid;
  v_goals text[];
  v_start date := coalesce(p_start_on, public.nn_today());
  v_body text;
  v_notice uuid;
begin
  if not public.nn_is_admin() then raise exception 'Trainers only.'; end if;
  select * into v_dog from public.dogs where id = p_dog_id;
  if v_dog.id is null or v_dog.account_id is null then raise exception 'That dog isn''t on an owner''s account.'; end if;
  if exists (select 1 from public.placements where dog_id = v_dog.id and service = 'online' and (end_on is null or end_on >= public.nn_today())) then
    raise exception '% is already on Online Training.', v_dog.name;
  end if;
  select coalesce(array_agg(left(g, 200) order by o), '{}') into v_goals
  from unnest(coalesce(p_goals, '{}')) with ordinality as x(raw, o), lateral (select btrim(raw) as g) y
  where g <> '';
  if cardinality(v_goals) > 20 then raise exception 'Keep it to 20 goals.'; end if;

  insert into public.placements (service, day, cadence, start_on, account_id, dog_id, goals, created_by)
  values ('online', null, 'weekly', v_start, v_dog.account_id, v_dog.id, v_goals, auth.uid())
  returning id into v_place;

  v_body := 'Each week your homework for ' || v_dog.name || ' will be in the Homework tab, and on Sunday evenings we''ll ask how the week went. '
    || 'You also have 24/7 chat with our trainers, right here in the app.';
  v_notice := public.nn_notice(v_dog.account_id, '🎉 Welcome to Online Training!', v_body, '/homework');
  perform public.nn_chat_post(v_dog.account_id, 'Welcome to Online Training! ' || v_body, 'membership',
    jsonb_build_object('placement_id', v_place, 'service', 'online', 'dog', v_dog.name, 'dog_id', v_dog.id,
                       'start_on', v_start, 'schedule', 'Homework every week, from ' || public.nn_short_date(v_start),
                       'price_pence', 2500, 'goals', to_jsonb(v_goals)));
  return jsonb_build_object('placementId', v_place, 'notices', to_jsonb(array[v_notice]));
end; $$;
