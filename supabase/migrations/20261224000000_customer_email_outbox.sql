-- Customer confirmation emails, sent once each.
--
-- Every customer email that follows something happening (a request on /book,
-- a contact message, a dog registered, a 1-1 booked or paid by bank, a
-- cancellation, a trainer's answer to a request, the holiday reminders) is
-- written here first, under a key that names the event. The key is unique,
-- so a retried form, a double tap, a GoCardless resend or a second run of the
-- daily job finds the row already there and adds nothing.
--
-- The website sends what's waiting (lib/email/outbox.ts): straight after the
-- change (app/api/sessions/push, the webhook, the form routes) and again from
-- the daily jobs. A send that fails stays waiting and is tried again, up to
-- six times, until `not_after` (a day by default, or the session's date):
-- nothing goes out late once it no longer makes sense. The content is built
-- here from the database, never from what a caller sends.

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  kind text not null,
  account_id uuid references auth.users (id) on delete cascade,
  email text,
  payload jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  not_after timestamptz not null default now() + interval '24 hours',
  claimed_at timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz,
  last_error text,
  constraint email_outbox_kind_check check (kind in (
    'booking_received', 'contact_received', 'dog_registered', 'one_to_one_booked', 'bank_paid',
    'session_cancelled', 'request_decision', 'holiday_week', 'holiday_skip')),
  constraint email_outbox_to_check check (account_id is not null or email is not null)
);
create index if not exists email_outbox_waiting on public.email_outbox (created_at) where sent_at is null;
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;

-- Add one email. A key already used adds nothing and returns null.
create or replace function public.nn_email_enqueue(
  p_key text, p_kind text, p_account uuid, p_payload jsonb,
  p_email text default null, p_not_after timestamptz default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_key is null or p_kind is null or (p_account is null and nullif(btrim(coalesce(p_email, '')), '') is null) then
    return null;
  end if;
  insert into public.email_outbox (dedupe_key, kind, account_id, email, payload, created_by, not_after)
  values (left(p_key, 300), p_kind, p_account, nullif(btrim(coalesce(p_email, '')), ''), coalesce(p_payload, '{}'::jsonb),
          auth.uid(), coalesce(p_not_after, now() + interval '24 hours'))
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
exception when others then
  -- Never let an email stop the change it's about.
  raise warning 'nn_email_enqueue: %', sqlerrm;
  return null;
end; $$;
revoke execute on function public.nn_email_enqueue(text, text, uuid, jsonb, text, timestamptz) from public, anon, authenticated;
grant execute on function public.nn_email_enqueue(text, text, uuid, jsonb, text, timestamptz) to service_role;

-- Take up to p_limit waiting emails to send. p_ids: only these; p_user: only
-- ones this person caused or is getting. A taken row is left alone for five
-- minutes, so two senders never send the same one.
create or replace function public.nn_email_outbox_claim(p_limit integer default 20, p_ids uuid[] default null, p_user uuid default null)
returns table (id uuid, kind text, payload jsonb, email text, owner_name text, attempts integer)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with c as (
    select o.id from public.email_outbox o
    where o.sent_at is null and o.attempts < 6 and now() <= o.not_after
      and (o.claimed_at is null or o.claimed_at < now() - interval '5 minutes')
      and (p_ids is null or o.id = any (p_ids))
      and (p_user is null or o.created_by = p_user or o.account_id = p_user)
    order by o.created_at
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
    for update skip locked
  ), u as (
    update public.email_outbox o set claimed_at = now(), attempts = o.attempts + 1
    from c where o.id = c.id
    returning o.id, o.kind, o.payload, o.email, o.account_id, o.attempts
  )
  select u.id, u.kind, u.payload, coalesce(u.email, p.email), p.owner_name, u.attempts
  from u left join public.profiles p on p.id = u.account_id;
end; $$;
revoke execute on function public.nn_email_outbox_claim(integer, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.nn_email_outbox_claim(integer, uuid[], uuid) to service_role;

create or replace function public.nn_email_outbox_done(p_id uuid, p_ok boolean, p_error text default null)
returns void language sql security definer set search_path = public as $$
  update public.email_outbox
     set sent_at = case when p_ok then now() else sent_at end,
         claimed_at = case when p_ok then claimed_at else null end,
         last_error = case when p_ok then null else left(p_error, 500) end
   where id = p_id and sent_at is null;
$$;
revoke execute on function public.nn_email_outbox_done(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.nn_email_outbox_done(uuid, boolean, text) to service_role;

-- --- Dog registered: the consent & waiver is the last step. Once per dog. ---
create or replace function public.nn_email_on_waiver() returns trigger
language plpgsql security definer set search_path = public as $$
declare d public.dogs;
begin
  select * into d from public.dogs where id = new.dog_id;
  if d.id is null or d.account_id is null then return new; end if;
  perform public.nn_email_enqueue('dog-registered:' || d.id, 'dog_registered', d.account_id,
    jsonb_build_object('dog', d.name, 'dogId', d.id));
  return new;
end; $$;
drop trigger if exists nn_email_on_waiver on public.waivers;
create trigger nn_email_on_waiver after insert on public.waivers
  for each row execute function public.nn_email_on_waiver();

-- --- A trainer's answer to a request (or the owner picking an offered date). ---
create or replace function public.nn_email_on_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dog text;
begin
  if new.status not in ('confirmed', 'declined', 'offered') or new.status is not distinct from old.status then return new; end if;
  if new.account_id is null then return new; end if;
  select name into v_dog from public.dogs where id = new.dog_id;
  perform public.nn_email_enqueue('request:' || new.id || ':' || new.status, 'request_decision', new.account_id,
    jsonb_build_object(
      'decision', new.status, 'kind', new.kind, 'service', new.service, 'dog', v_dog,
      'fromDate', new.from_date, 'requestedDate', new.requested_date, 'requestedDay', new.requested_day,
      'cadence', new.cadence, 'partOfDay', new.part_of_day,
      'confirmedDate', new.confirmed_date, 'confirmedDay', new.confirmed_day,
      'offeredDates', to_jsonb(coalesce(new.offered_dates, '{}'::date[])), 'note', new.decision_note));
  return new;
end; $$;
drop trigger if exists nn_email_on_request on public.session_requests;
create trigger nn_email_on_request after update of status on public.session_requests
  for each row execute function public.nn_email_on_request();

-- --- A 1-1 booked straight away. Checked at the end of the transaction, so a
-- 1-1 made by accepting a request (which gets the request email) is left out. ---
create or replace function public.nn_email_on_one_to_one() returns trigger
language plpgsql security definer set search_path = public as $$
declare b public.bookings; v_dog text;
begin
  select * into b from public.bookings where id = new.id;
  if b.id is null or b.kind <> 'one_to_one' or b.cancelled_at is not null or b.account_id is null
     or b.placement_id is not null or b.membership_on is not null or b.on_date < public.nn_today() then
    return null;
  end if;
  if exists (select 1 from public.session_requests r where r.result_booking_id = b.id) then return null; end if;
  select name into v_dog from public.dogs where id = b.dog_id;
  perform public.nn_email_enqueue('one-to-one-booked:' || b.id, 'one_to_one_booked', b.account_id,
    jsonb_build_object('dog', v_dog, 'date', b.on_date, 'time', to_char(b.start_time, 'HH24:MI'),
      'durationMin', b.duration_min, 'amountPence', b.amount_pence, 'paymentStatus', b.payment_status),
    null, (b.on_date + 1)::timestamp at time zone 'Europe/London');
  return null;
end; $$;
drop trigger if exists nn_email_on_one_to_one on public.bookings;
create constraint trigger nn_email_on_one_to_one after insert on public.bookings
  deferrable initially deferred
  for each row execute function public.nn_email_on_one_to_one();

-- --- A 1-1 paid by bank: once, when GoCardless says it's paid. ---
create or replace function public.nn_email_on_bank_paid() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dog text;
begin
  if new.payment_status is distinct from 'paid' or old.payment_status is not distinct from 'paid'
     or new.payment_method is distinct from 'pay_by_bank' or new.account_id is null then
    return new;
  end if;
  select name into v_dog from public.dogs where id = new.dog_id;
  perform public.nn_email_enqueue('bank-paid:' || new.id, 'bank_paid', new.account_id,
    jsonb_build_object('dog', v_dog, 'date', new.on_date, 'time', to_char(new.start_time, 'HH24:MI'),
      'amountPence', new.amount_pence, 'kind', new.kind),
    null, now() + interval '3 days');
  return new;
end; $$;
drop trigger if exists nn_email_on_bank_paid on public.bookings;
create trigger nn_email_on_bank_paid after update of payment_status on public.bookings
  for each row execute function public.nn_email_on_bank_paid();

-- --- A cancellation (nn_session_cancel): one email for the whole cancellation. ---
do $outer$
declare
  d text;
  marker constant text := '  return jsonb_build_object(''cancelled'', v_n,';
  addition constant text := $add$  perform public.nn_email_enqueue(
    'session-cancel:' || v_dog.id || ':' || v_dates[1] || ':' || v_dates[v_n] || ':' || v_n, 'session_cancelled', v_dog.account_id,
    jsonb_build_object('dog', v_dog.name, 'dates', to_jsonb(v_dates), 'count', v_n, 'reason', v_reason,
      'byOwner', auth.uid() is not distinct from v_dog.account_id),
    null, (v_dates[1])::timestamp at time zone 'Europe/London');
$add$;
begin
  d := pg_get_functiondef('public.nn_session_cancel(uuid, date, date, text)'::regprocedure);
  if position('nn_email_enqueue' in d) > 0 then return; end if;
  if position(marker in d) = 0 then raise exception 'nn_session_cancel: return line not found'; end if;
  execute replace(d, marker, addition || marker);
end $outer$;
