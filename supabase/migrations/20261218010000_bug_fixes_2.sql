-- Bug pass fixes (18 Dec 2026). Replaces three functions;
-- safe to run more than once. Not yet applied.
--
-- 1. nn_gc_bank_payment: news about an earlier attempt can't overwrite the
--    booking any more.
--    a. A bank payment that already failed is final: later news about it
--       (a resend, the done page reloaded, a late "fulfilled") changes
--       nothing. Before, it could put the booking back to failed after a
--       trainer had charged it by Direct Debit, marked it paid or waived
--       it, and swap the Direct Debit payment id for the bank one (so the
--       Direct Debit's own events no longer found the session, and it
--       could be charged twice).
--    b. A payment found by its id only counts while it's the booking's
--       current bank payment (pay_by_bank_status fulfilled), so a failed
--       payment's late event can't end a new attempt the owner has open.
--    c. A payment event found only by our booking_id metadata (it came
--       before the request's "fulfilled") is used only when the booking has
--       no earlier bank payment; otherwise the "fulfilled" event links it.
--    d. A fresh fulfilment (the attempt was open) records the new payment
--       id, never keeping an earlier payment's, and tells the owner when it
--       has already failed.
--
-- 2. nn_membership_start_one_to_one: refuses to turn a one-off 1-1 into a
--    membership session while the owner has a pay by bank link open for
--    it. The link is for £120 and could still be paid after the session
--    became £90, with no refund noted. Cancel the link first (Menu, Requests).
--
-- 3. nn_homework_completion_guard: locks the homework card before counting
--    its days, so the 3-day rule holds with two devices at once.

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
  v_fresh boolean;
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
    -- (b) only the booking's current bank payment
    select * into b from public.bookings
     where gc_payment_id = p_payment_id and payment_method = 'pay_by_bank' and pay_by_bank_status = 'fulfilled'
     for update;
  end if;
  if b.id is null and p_payment_id is not null and p_booking_id is not null and p_billing_request_id is null then
    -- (c) a payment event before its request's "fulfilled": only with no earlier bank payment
    select * into b from public.bookings
     where id = p_booking_id and kind = 'one_to_one' and gc_billing_request_id is not null and pay_by_bank_status = 'open'
       and (gc_payment_id is null or payment_method is distinct from 'pay_by_bank')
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

  -- (a) This attempt's bank payment already failed: final, whatever the
  -- booking has become since (a new attempt, a Direct Debit, paid, waived).
  if b.pay_by_bank_status = 'failed' then
    return jsonb_build_object('kind', 'booking', 'bookingId', b.id, 'paymentStatus', b.payment_status, 'notices', '[]'::jsonb);
  end if;

  -- Fulfilled, or news about the bank payment.
  v_fresh := b.pay_by_bank_status = 'open';
  v_same := not v_fresh and b.payment_method = 'pay_by_bank' and (p_payment_id is null or b.gc_payment_id is not distinct from p_payment_id);
  v_new := coalesce(p_payment_state, 'pending');
  if v_same and b.payment_status = 'paid' and v_new = 'pending' then v_new := 'paid'; end if;
  v_pbb := case when v_new = 'failed' then 'failed' else 'fulfilled' end;

  update public.bookings
     set gc_payment_id = case when v_fresh then p_payment_id else coalesce(p_payment_id, gc_payment_id) end,
         payment_method = 'pay_by_bank',
         pay_by_bank_status = v_pbb,
         payment_status = v_new,
         charged_at = case when v_same then coalesce(charged_at, now()) else now() end
   where id = b.id;

  if v_new is distinct from b.payment_status or (v_fresh and v_new = 'failed') then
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
-- 2. nn_membership_start_one_to_one: the live definition, refusing while the
-- one-off 1-1 it starts from has a pay by bank link open.
-- ---------------------------------------------------------------------------
create or replace function public.nn_membership_start_one_to_one(p_dog_id uuid, p_day text, p_cadence text, p_time time without time zone, p_start_on date, p_booking_id uuid default null, p_duration_min integer default 60)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dog public.dogs;
  b public.bookings;
  v_first date;
  v_place uuid;
  v_d date;
  v_i int := 0;
  v_paid integer;
  v_refund integer := 0;
  v_owner text;
  v_body text;
  v_schedule text;
  v_notice uuid;
begin
  if not public.nn_is_admin() then raise exception 'Trainers only.'; end if;
  select * into v_dog from public.dogs where id = p_dog_id;
  if v_dog.id is null or v_dog.account_id is null then raise exception 'That dog isn''t on an owner''s account.'; end if;
  if p_day is null or p_day not in ('monday','tuesday','wednesday','thursday') then raise exception 'Pick a day from Monday to Thursday.'; end if;
  if coalesce(p_cadence, '') not in ('weekly','alternating') then raise exception 'Every week, or every other week?'; end if;
  if p_time is null or not (p_time = any (public.nn_one_to_one_times())) then raise exception 'Pick 12 to 1pm or 1 to 2pm.'; end if;
  if p_start_on is null or p_start_on < public.nn_today() then raise exception 'Pick a start date from today on.'; end if;
  if exists (select 1 from public.placements where dog_id = v_dog.id and service = 'one_to_one' and (end_on is null or end_on >= public.nn_today())) then
    raise exception '% already has a 1-1 membership.', v_dog.name;
  end if;
  if p_booking_id is not null then
    select * into b from public.bookings where id = p_booking_id for update;
    if b.id is null or b.kind <> 'one_to_one' or b.dog_id is distinct from v_dog.id then raise exception 'That 1-1 isn''t %''s.', v_dog.name; end if;
    if b.pay_by_bank_status = 'open' then
      raise exception 'The owner has a pay by bank link open for that 1-1. Cancel the link first (Menu, Requests, under unpaid sessions), then start the membership.';
    end if;
  end if;
  v_first := case when public.nn_weekday_of(p_start_on) = p_day then p_start_on else public.nn_next_weekday(p_start_on, p_day) end;
  v_d := v_first;
  while v_i < 9 loop
    if public.nn_slot_taken(v_d, p_time, p_booking_id) then
      raise exception 'The % slot is taken on %. Pick the other time or another day.', public.nn_clock(p_time), public.nn_short_date(v_d);
    end if;
    v_d := v_d + case when p_cadence = 'alternating' then 14 else 7 end;
    v_i := v_i + 1;
  end loop;
  insert into public.placements (service, day, cadence, start_on, start_time, duration_min, account_id, dog_id, created_by)
  values ('one_to_one', p_day, p_cadence, v_first, p_time, greatest(15, least(480, coalesce(p_duration_min, 60))), v_dog.account_id, v_dog.id, auth.uid())
  returning id into v_place;
  if b.id is not null then
    if public.nn_placement_on(v_place, b.on_date) then
      update public.bookings set placement_id = v_place, membership_on = b.on_date where id = b.id;
    end if;
    if b.payment_status is null or b.payment_status in ('unpaid','failed') then
      update public.bookings set amount_pence = public.nn_session_price('one_to_one', true),
                                 payment_status = coalesce(payment_status, 'unpaid') where id = b.id;
    elsif b.payment_status in ('paid','pending') then
      v_paid := coalesce(b.amount_pence, public.nn_session_price('one_to_one', false));
      v_refund := v_paid - public.nn_session_price('one_to_one', true);
      if v_refund > 0 then
        insert into public.refunds_owed (account_id, booking_id, amount_pence, reason)
        values (v_dog.account_id, b.id, v_refund, '1-1 membership from ' || public.nn_short_date(b.on_date) || ': paid ' || public.nn_pounds(v_paid) || ', now ' || public.nn_pounds(public.nn_session_price('one_to_one', true)))
        on conflict (booking_id) where booking_id is not null do nothing;
      else
        v_refund := 0;
      end if;
    end if;
  end if;
  perform public.nn_membership_fill(v_first, v_first + 56, v_place);
  v_schedule := initcap(p_day) || 's at ' || public.nn_clock(p_time) || case when p_cadence = 'alternating' then ', every other week' else ', every week' end
    || ', from ' || public.nn_short_date(v_first);
  v_body := 'Your sessions are now ' || public.nn_pounds(public.nn_session_price('one_to_one', true))
    || case when v_refund > 0 then ', and we''ll refund the ' || public.nn_pounds(v_refund) || ' difference from today.'
            when b.id is not null and b.payment_status is distinct from 'waived' then ', starting with today''s.'
            else '.' end;
  v_notice := public.nn_notice(v_dog.account_id, '🎉 Welcome to 1-1 membership!', v_body, '/dog');
  perform public.nn_chat_post(v_dog.account_id,
    'Welcome to 1-1 membership! ' || v_body || ' ' || v_dog.name || ': ' || v_schedule || '.',
    'membership',
    jsonb_build_object('placement_id', v_place, 'service', 'one_to_one', 'dog', v_dog.name, 'dog_id', v_dog.id,
                       'day', p_day, 'cadence', p_cadence, 'time', to_char(p_time, 'HH24:MI'), 'start_on', v_first,
                       'schedule', v_schedule, 'price_pence', public.nn_session_price('one_to_one', true), 'refund_pence', v_refund));
  select coalesce(nullif(btrim(owner_name), ''), 'the owner') into v_owner from public.profiles where id = v_dog.account_id;
  return jsonb_build_object('placementId', v_place, 'firstOn', v_first, 'refundPence', v_refund, 'ownerName', v_owner,
                            'notices', to_jsonb(array[v_notice]));
end; $$;

-- ---------------------------------------------------------------------------
-- 3. nn_homework_completion_guard: the live definition, with the homework
-- card locked before its days are counted, so two devices ticking off
-- different days at the same moment can't take it past 3 days.
-- ---------------------------------------------------------------------------
create or replace function public.nn_homework_completion_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_card uuid; v_days int;
begin
  if new.report_card_item_id is null or new.practised_on is null then return new; end if;
  select report_card_id into v_card from public.report_card_items where id = new.report_card_item_id;
  if v_card is null then return new; end if;
  if new.practised_on > public.nn_uk_today() + 1 then
    raise exception 'That day hasn''t happened yet.';
  end if;
  perform 1 from public.report_cards where id = v_card for update;
  if not exists (select 1 from public.homework_days where report_card_id = v_card and practised_on = new.practised_on) then
    select count(*) into v_days from public.homework_days where report_card_id = v_card;
    if v_days >= 3 then raise exception 'This homework is already complete.'; end if;
    insert into public.homework_days (report_card_id, dog_id, practised_on, completed_by)
    values (v_card, new.dog_id, new.practised_on, new.completed_by)
    on conflict (report_card_id, practised_on) do nothing;
  end if;
  return new;
end; $$;
