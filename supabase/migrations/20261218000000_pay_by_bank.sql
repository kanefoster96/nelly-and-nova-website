-- Pay by bank for one-off 1-1s, and GoCardless webhook retries (18 Dec 2026).
-- Additive and safe to run more than once.
--
-- 1. Pay by bank. A one-off 1-1 (kind one_to_one, no placement) is paid
--    with GoCardless Instant Bank Pay: a billing request with a
--    payment_request (GBP, Faster Payments), opened in GoCardless's hosted
--    page. The website (app/api/sessions/pay-by-bank) does the GoCardless
--    calls; the database keeps one billing request per booking at a time:
--      nn_pay_by_bank_claim     owner or trainer, locks the booking and
--                               says reuse the open request or start a new
--                               attempt (never two at once)
--      nn_gc_pay_link_save      relay secret: saves the request id made for
--                               that attempt
--      nn_pay_by_bank_release   trainers: ends an attempt that never got a
--                               request (cancelling one that did goes
--                               through GoCardless first)
--      nn_gc_bank_payment       relay secret: GoCardless's news (request
--                               fulfilled, cancelled or failed; the payment
--                               pending, paid or failed) for a booking this
--                               site made a request for. Anything else is
--                               ignored.
--    A trainer's Direct Debit Charge refuses while a request is open or
--    paid (app/api/sessions/charge checks pay_by_bank_status), and a new
--    request is refused while a Direct Debit payment is on its way.
--
-- 2. Webhook retries. An event used to be marked seen before it was
--    handled, so a resend after a failure was skipped. Now an event is
--    claimed (processing), marked done only after it was handled, and
--    marked failed otherwise, so GoCardless's resend handles it again. A
--    processing claim older than 10 minutes (a crash) can be claimed again.
--    nn_gc_event_first_time stays for older deployments.
--
-- 3. nn_gc_payment_event (Direct Debit payments) leaves bank payments to
--    nn_gc_bank_payment, and nn_one_to_one_book's chat message says the 1-1
--    is paid by bank, not by Direct Debit.

-- ---------------------------------------------------------------------------
-- 1. Bookings: the billing request and how it was paid
-- ---------------------------------------------------------------------------

alter table public.bookings add column if not exists gc_billing_request_id text;
alter table public.bookings add column if not exists pay_link_created_at timestamptz;
alter table public.bookings add column if not exists pay_link_attempt integer not null default 0;
alter table public.bookings add column if not exists pay_by_bank_status text not null default 'none';
alter table public.bookings add column if not exists payment_method text;

alter table public.bookings drop constraint if exists bookings_pay_by_bank_status_check;
alter table public.bookings add constraint bookings_pay_by_bank_status_check
  check (pay_by_bank_status in ('none','open','fulfilled','cancelled','failed'));
alter table public.bookings drop constraint if exists bookings_payment_method_check;
alter table public.bookings add constraint bookings_payment_method_check
  check (payment_method is null or payment_method in ('direct_debit','pay_by_bank'));

create unique index if not exists bookings_gc_billing_request_idx
  on public.bookings (gc_billing_request_id) where gc_billing_request_id is not null;

comment on column public.bookings.gc_billing_request_id is 'Pay by bank: the GoCardless billing request (BRQ...) for the current attempt.';
comment on column public.bookings.pay_by_bank_status is 'Pay by bank: none, open (link made, not paid), fulfilled (payment made), cancelled, failed.';
comment on column public.bookings.payment_method is 'How the GoCardless payment in gc_payment_id was taken: direct_debit or pay_by_bank.';

-- ---------------------------------------------------------------------------
-- nn_pay_by_bank_claim: the owner (or a trainer) asks to pay a one-off 1-1.
-- Locks the booking, so two taps or two devices can never start two
-- attempts. Returns:
--   { state: 'paid' | 'pending' | 'waived' }  nothing to do
--   { state: 'open', attempt, billingRequestId, amountPence, ... }
--     billingRequestId null: make one with Idempotency-Key
--     nn-pbb-<booking>-<attempt> (a second caller for the same attempt
--     gets the same key, so GoCardless makes only one).
-- p_replace: the open request GoCardless says is cancelled or failed;
-- starts a new attempt instead of reusing it.
-- The amount is the booking's (set when it was booked), else the price.
-- ---------------------------------------------------------------------------
create or replace function public.nn_pay_by_bank_claim(p_booking_id uuid, p_replace text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  b public.bookings;
  v_amount integer;
  v_member boolean;
  v_dog text;
  v_owner text;
  v_email text;
begin
  if v_uid is null then raise exception 'Please sign in again.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if b.id is null or (b.account_id is distinct from v_uid and not public.nn_is_admin()) then
    raise exception 'That session isn''t on your account.';
  end if;
  if b.kind is distinct from 'one_to_one' or b.placement_id is not null then
    raise exception 'Only one-off 1-1 sessions are paid by bank.';
  end if;
  if b.cancelled_at is not null then raise exception 'That session was cancelled.'; end if;
  if b.account_id is null then raise exception 'That session isn''t linked to an account.'; end if;
  if b.payment_status = 'paid' then return jsonb_build_object('state', 'paid'); end if;
  if b.payment_status = 'waived' then return jsonb_build_object('state', 'waived'); end if;
  -- A payment on its way: a Direct Debit Charge, or a bank payment already made.
  if b.payment_status = 'pending' or b.pay_by_bank_status = 'fulfilled' then return jsonb_build_object('state', 'pending'); end if;

  v_amount := b.amount_pence;
  if v_amount is null or v_amount <= 0 then
    v_member := coalesce(public.nn_has_membership(b.account_id, 'one_to_one'), false);
    v_amount := public.nn_session_price('one_to_one', v_member);
  end if;
  if v_amount < 100 or v_amount > 100000 then raise exception 'That amount doesn''t look right. Please message us.'; end if;

  if b.pay_by_bank_status = 'open' and (p_replace is null or b.gc_billing_request_id is distinct from p_replace) then
    -- Reuse the open request (or the attempt another tap is still making).
    update public.bookings set amount_pence = v_amount where id = b.id and amount_pence is distinct from v_amount;
  else
    -- A new attempt: first time, or the last one was cancelled or failed.
    update public.bookings
       set pay_link_attempt = pay_link_attempt + 1,
           pay_by_bank_status = 'open',
           gc_billing_request_id = null,
           pay_link_created_at = now(),
           amount_pence = v_amount
     where id = b.id
     returning * into b;
  end if;
  select * into b from public.bookings where id = p_booking_id;

  select name into v_dog from public.dogs where id = b.dog_id;
  select nullif(btrim(owner_name), ''), nullif(btrim(email), '') into v_owner, v_email from public.profiles where id = b.account_id;
  return jsonb_build_object(
    'state', 'open',
    'attempt', b.pay_link_attempt,
    'billingRequestId', b.gc_billing_request_id,
    'amountPence', v_amount,
    'onDate', b.on_date,
    'dogName', v_dog,
    'ownerName', v_owner,
    'email', v_email);
end;
$$;

revoke execute on function public.nn_pay_by_bank_claim(uuid, text) from public, anon;
grant execute on function public.nn_pay_by_bank_claim(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- nn_pay_by_bank_release (trainers): ends an open attempt that never got a
-- billing request saved (the website couldn't reach GoCardless). One with
-- a request is cancelled at GoCardless first, through the website.
-- ---------------------------------------------------------------------------
create or replace function public.nn_pay_by_bank_release(p_booking_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_count int;
begin
  if not public.nn_is_admin() then raise exception 'Trainers only.'; end if;
  update public.bookings set pay_by_bank_status = 'cancelled'
   where id = p_booking_id and pay_by_bank_status = 'open' and gc_billing_request_id is null;
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

revoke execute on function public.nn_pay_by_bank_release(uuid) from public, anon;
grant execute on function public.nn_pay_by_bank_release(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- nn_gc_pay_link_save (relay secret, the website only): the request
-- GoCardless made for this attempt. Only while that attempt is still the
-- open one; returns the request id now saved (null: the attempt moved on,
-- e.g. a trainer cancelled the link meanwhile).
-- ---------------------------------------------------------------------------
create or replace function public.nn_gc_pay_link_save(p_secret text, p_booking_id uuid, p_attempt integer, p_billing_request_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_secret text; v_br text;
begin
  select value into v_secret from private.settings where key = 'gocardless_relay_secret';
  if v_secret is null or p_secret is distinct from v_secret then raise exception 'Not allowed.'; end if;
  if p_billing_request_id is null or p_billing_request_id !~ '^BRQ[0-9A-Z]{4,40}$' then raise exception 'Bad billing request.'; end if;
  update public.bookings
     set gc_billing_request_id = p_billing_request_id
   where id = p_booking_id and pay_link_attempt = p_attempt and pay_by_bank_status = 'open' and gc_billing_request_id is null;
  select gc_billing_request_id into v_br from public.bookings
   where id = p_booking_id and pay_link_attempt = p_attempt and pay_by_bank_status = 'open';
  return v_br;
end;
$$;

revoke execute on function public.nn_gc_pay_link_save(text, uuid, integer, text) from public;
grant execute on function public.nn_gc_pay_link_save(text, uuid, integer, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- nn_gc_bank_payment (relay secret: the webhook, the done page, the
-- website's refresh). Finds the booking by the billing request id, else by
-- a bank payment already saved on it, else (a payment event carrying our
-- booking_id metadata) the booking whose request is still open. Anything
-- else: { kind: 'ignored' }.
--   p_request_state  fulfilled | cancelled | failed (the billing request)
--   p_payment_state  pending | paid | failed (the payment, mapped from
--                    GoCardless's status by the website)
-- A paid booking never goes back to pending, and a failed bank payment
-- stays failed (a retry is a new attempt). Trainers are told when a 1-1 is
-- paid, the owner when their payment fails, once (only when the status
-- changes). Returns the notification ids, to push.
-- ---------------------------------------------------------------------------
create or replace function public.nn_gc_bank_payment(
  p_secret text,
  p_billing_request_id text,
  p_payment_id text,
  p_booking_id uuid,
  p_request_state text,
  p_payment_state text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  b public.bookings;
  v_same boolean;
  v_new text;
  v_pbb text;
  v_dog text;
  v_owner text;
  v_notices uuid[] := '{}';
  v_id uuid;
begin
  select value into v_secret from private.settings where key = 'gocardless_relay_secret';
  if v_secret is null or p_secret is distinct from v_secret then raise exception 'Not allowed.'; end if;
  if p_billing_request_id is not null and p_billing_request_id !~ '^BRQ[0-9A-Z]{4,40}$' then return jsonb_build_object('kind', 'ignored'); end if;
  if p_payment_id is not null and p_payment_id !~ '^PM[0-9A-Z]{4,30}$' then return jsonb_build_object('kind', 'ignored'); end if;
  if p_request_state is not null and p_request_state not in ('fulfilled','cancelled','failed') then return jsonb_build_object('kind', 'ignored'); end if;
  if p_payment_state is not null and p_payment_state not in ('pending','paid','failed') then return jsonb_build_object('kind', 'ignored'); end if;
  if p_request_state is null and p_payment_state is null then return jsonb_build_object('kind', 'ignored'); end if;

  if p_billing_request_id is not null then
    select * into b from public.bookings where gc_billing_request_id = p_billing_request_id for update;
  end if;
  if b.id is null and p_payment_id is not null then
    select * into b from public.bookings where gc_payment_id = p_payment_id and payment_method = 'pay_by_bank' for update;
  end if;
  if b.id is null and p_payment_id is not null and p_booking_id is not null and p_billing_request_id is null then
    select * into b from public.bookings
     where id = p_booking_id and kind = 'one_to_one' and gc_billing_request_id is not null and pay_by_bank_status = 'open'
     for update;
  end if;
  if b.id is null then return jsonb_build_object('kind', 'ignored'); end if;

  -- The request ended without a payment: the owner can start again.
  if p_request_state in ('cancelled','failed') and p_payment_id is null then
    if b.pay_by_bank_status = 'open' and b.gc_billing_request_id = p_billing_request_id then
      update public.bookings set pay_by_bank_status = p_request_state where id = b.id;
    end if;
    return jsonb_build_object('kind', 'booking', 'bookingId', b.id, 'paymentStatus', b.payment_status, 'notices', '[]'::jsonb);
  end if;
  if p_request_state is not null and p_request_state <> 'fulfilled' then
    return jsonb_build_object('kind', 'booking', 'bookingId', b.id, 'paymentStatus', b.payment_status, 'notices', '[]'::jsonb);
  end if;

  -- Fulfilled, or news about the bank payment.
  v_same := b.payment_method = 'pay_by_bank' and (p_payment_id is null or b.gc_payment_id is not distinct from p_payment_id);
  v_new := coalesce(p_payment_state, 'pending');
  if v_same then
    if b.payment_status = 'paid' and v_new = 'pending' then v_new := 'paid'; end if;
    if b.payment_status = 'failed' and b.pay_by_bank_status = 'failed' then v_new := 'failed'; end if;
  end if;
  v_pbb := case when v_new = 'failed' then 'failed' else 'fulfilled' end;

  update public.bookings
     set gc_payment_id = coalesce(p_payment_id, gc_payment_id),
         payment_method = 'pay_by_bank',
         pay_by_bank_status = v_pbb,
         payment_status = v_new,
         charged_at = case when v_same then coalesce(charged_at, now()) else now() end
   where id = b.id;

  if v_new is distinct from b.payment_status then
    select name into v_dog from public.dogs where id = b.dog_id;
    select coalesce(nullif(btrim(owner_name), ''), 'An owner') into v_owner from public.profiles where id = b.account_id;
    if v_new = 'paid' then
      v_notices := public.nn_notice_trainers(
        left('💷 1-1 paid: ' || coalesce(v_dog, 'a dog'), 120),
        v_owner || ' paid ' || public.nn_pounds(coalesce(b.amount_pence, 0)) || ' by bank for '
          || coalesce(v_dog, 'their dog') || '''s 1-1 on ' || public.nn_long_date(b.on_date) || '.'
          || case when b.cancelled_at is not null then ' The session has since been cancelled.' else '' end,
        '/day/' || b.on_date::text);
    elsif v_new = 'failed' then
      v_id := public.nn_notice(b.account_id,
        '💳 Your bank payment didn''t go through',
        'The payment for ' || coalesce(v_dog, 'your dog') || '''s 1-1 on ' || public.nn_long_date(b.on_date)
          || ' didn''t go through. You can try again from your Schedule in the app, or message us.',
        '/schedule');
      if v_id is not null then v_notices := v_notices || v_id; end if;
    end if;
  end if;

  return jsonb_build_object('kind', 'booking', 'bookingId', b.id, 'paymentStatus', v_new, 'notices', to_jsonb(v_notices));
end;
$$;

revoke execute on function public.nn_gc_bank_payment(text, text, text, uuid, text, text) from public;
grant execute on function public.nn_gc_bank_payment(text, text, text, uuid, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Webhook events: claimed, then done or failed
-- ---------------------------------------------------------------------------

alter table private.gocardless_events add column if not exists status text not null default 'done';
alter table private.gocardless_events add column if not exists claimed_at timestamptz;
alter table private.gocardless_events add column if not exists done_at timestamptz;
alter table private.gocardless_events add column if not exists attempts integer not null default 1;
alter table private.gocardless_events add column if not exists last_error text;
alter table private.gocardless_events drop constraint if exists gocardless_events_status_check;
alter table private.gocardless_events add constraint gocardless_events_status_check
  check (status in ('processing','done','failed'));

-- 'claimed': handle it now. 'done': handled before, skip it. 'busy':
-- another delivery is handling it right now (the caller answers 5xx, so
-- GoCardless sends it again later).
create or replace function public.nn_gc_event_claim(p_secret text, p_event_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_secret text; v_count int; v_status text;
begin
  select value into v_secret from private.settings where key = 'gocardless_relay_secret';
  if v_secret is null or p_secret is distinct from v_secret then raise exception 'Not allowed.'; end if;
  if p_event_id is null or length(p_event_id) not between 2 and 100 then raise exception 'Bad event.'; end if;
  insert into private.gocardless_events as e (id, status, claimed_at, attempts)
  values (p_event_id, 'processing', now(), 1)
  on conflict (id) do update
     set status = 'processing', claimed_at = now(), attempts = e.attempts + 1, last_error = null
   where e.status = 'failed'
      or (e.status = 'processing' and (e.claimed_at is null or e.claimed_at < now() - interval '10 minutes'));
  get diagnostics v_count = row_count;
  if v_count > 0 then return 'claimed'; end if;
  select status into v_status from private.gocardless_events where id = p_event_id;
  return case when v_status = 'done' then 'done' else 'busy' end;
end;
$$;

-- After handling: done (never handled again) or failed (the next resend handles it).
create or replace function public.nn_gc_event_finish(p_secret text, p_event_id text, p_ok boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_secret text;
begin
  select value into v_secret from private.settings where key = 'gocardless_relay_secret';
  if v_secret is null or p_secret is distinct from v_secret then raise exception 'Not allowed.'; end if;
  update private.gocardless_events
     set status = case when p_ok then 'done' else 'failed' end,
         done_at = case when p_ok then now() else done_at end,
         last_error = case when p_ok then null else left(p_error, 500) end
   where id = p_event_id and status = 'processing';
end;
$$;

revoke execute on function public.nn_gc_event_claim(text, text) from public;
revoke execute on function public.nn_gc_event_finish(text, text, boolean, text) from public;
grant execute on function public.nn_gc_event_claim(text, text) to anon, authenticated;
grant execute on function public.nn_gc_event_finish(text, text, boolean, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3a. nn_gc_payment_event: the live definition (20261104050000_dog_profile.sql),
-- with bank payments left to nn_gc_bank_payment.
-- ---------------------------------------------------------------------------
create or replace function public.nn_gc_payment_event(p_secret text, p_payment_id text, p_mandate_id text, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_status text;
  v_booking public.bookings;
  v_account uuid;
  v_owner text;
  v_dog text;
  v_notices uuid[] := '{}';
begin
  select value into v_secret from private.settings where key = 'gocardless_relay_secret';
  if v_secret is null or p_secret is distinct from v_secret then raise exception 'Not allowed.'; end if;
  if p_payment_id is null or p_payment_id !~ '^PM[0-9A-Z]{4,30}$' then return jsonb_build_object('kind', 'ignored'); end if;
  v_status := case when p_action in ('confirmed','paid_out') then 'paid'
                   when p_action in ('failed','cancelled','charged_back') then 'failed' end;
  if v_status is null then return jsonb_build_object('kind', 'ignored'); end if;

  select * into v_booking from public.bookings
   where gc_payment_id = p_payment_id and payment_method is distinct from 'pay_by_bank';
  if v_booking.id is not null then
    update public.bookings set payment_status = v_status where id = v_booking.id and payment_status is distinct from v_status;
    if v_status = 'failed' then
      select coalesce(nullif(btrim(owner_name), ''), 'an owner') into v_owner from public.profiles where id = v_booking.account_id;
      select name into v_dog from public.dogs where id = v_booking.dog_id;
      v_notices := public.nn_notice_trainers('💳 Payment failed for ' || v_owner,
        'The Direct Debit for ' || coalesce(v_dog, 'their dog') || '''s session on ' || public.nn_long_date(v_booking.on_date) || ' didn''t go through.',
        '/requests');
    end if;
    return jsonb_build_object('kind', 'booking', 'notices', to_jsonb(v_notices));
  end if;

  if v_status = 'failed' and p_action in ('failed','charged_back') and p_mandate_id is not null then
    select account_id into v_account from public.payment_mandates where mandate_id = p_mandate_id limit 1;
    if v_account is not null then
      insert into public.payment_failures (account_id, mandate_id, gc_payment_id, action)
        values (v_account, p_mandate_id, p_payment_id, p_action) on conflict do nothing;
      if found then
        select coalesce(nullif(btrim(owner_name), ''), 'an owner') into v_owner from public.profiles where id = v_account;
        v_notices := public.nn_notice_trainers('💳 Payment failed for ' || v_owner,
          'Their membership Direct Debit (' || p_payment_id || ') ' || case when p_action = 'charged_back' then 'was charged back.' else 'failed.' end,
          '/requests');
      end if;
      return jsonb_build_object('kind', 'membership', 'notices', to_jsonb(v_notices));
    end if;
  end if;
  return jsonb_build_object('kind', 'ignored');
end;
$$;

revoke execute on function public.nn_gc_payment_event(text, text, text, text) from public;
grant execute on function public.nn_gc_payment_event(text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3b. nn_one_to_one_book: the live definition, with the owner's chat
-- message saying how a one-off 1-1 is paid now (by bank, in the app).
-- ---------------------------------------------------------------------------
create or replace function public.nn_one_to_one_book(p_dog_id uuid, p_date date, p_time time without time zone, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dog public.dogs;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_member boolean;
  v_price integer;
  v_id uuid;
  v_owner text;
  v_notices uuid[];
  v_when text;
begin
  select * into v_dog from public.dogs where id = p_dog_id;
  if v_dog.id is null or (v_dog.account_id is distinct from auth.uid() and not public.nn_is_admin()) then
    raise exception 'That dog isn''t on your account.';
  end if;
  if p_date is null or p_date <= public.nn_today() or public.nn_training_day(p_date) is null then
    raise exception '1-1s run Monday to Thursday. Pick a day after today.';
  end if;
  if p_time is null or not (p_time = any (public.nn_one_to_one_times())) then raise exception 'Pick 12 to 1pm or 1 to 2pm.'; end if;
  if v_note is not null and length(v_note) > 1000 then raise exception 'Keep the note under 1,000 characters.'; end if;
  perform pg_advisory_xact_lock(hashtext('nn-1-1-' || p_date::text || '-' || p_time::text));
  if public.nn_slot_taken(p_date, p_time) then raise exception 'Sorry, that slot has just gone. Please pick another.'; end if;
  v_member := public.nn_has_membership(v_dog.account_id, 'one_to_one');
  v_price := public.nn_session_price('one_to_one', v_member);
  insert into public.bookings (kind, on_date, start_time, duration_min, account_id, dog_id, notes, created_by, payment_status, amount_pence)
  values ('one_to_one', p_date, p_time, 60, v_dog.account_id, v_dog.id, coalesce(v_note, 'Booked in the app'), auth.uid(), 'unpaid', v_price)
  returning id into v_id;
  v_when := public.nn_long_date(p_date) || ' at ' || public.nn_clock(p_time);
  select coalesce(nullif(btrim(owner_name), ''), 'An owner') into v_owner from public.profiles where id = v_dog.account_id;
  v_notices := public.nn_notice_trainers(
    left('📅 New 1-1: ' || v_dog.name, 120),
    v_owner || ' booked a 1-1 for ' || v_dog.name || ' on ' || v_when || ' (' || public.nn_pounds(v_price)
      || case when v_member then ', member price' else '' end || ').' || coalesce(' "' || v_note || '"', ''),
    '/day/' || p_date::text);
  perform public.nn_request_chat(v_dog.account_id,
    'Booked a 1-1 for ' || v_dog.name || ' on ' || v_when || '. ' || public.nn_pounds(v_price)
      || case when v_member then ' (member price)' else '' end || ', paid by bank in the app.' || coalesce(' Note: ' || v_note, ''));
  return jsonb_build_object('id', v_id, 'amountPence', v_price, 'member', v_member, 'notices', to_jsonb(v_notices));
end;
$$;
