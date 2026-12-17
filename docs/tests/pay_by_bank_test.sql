-- ============================================================================
-- Test: supabase/migrations/20261218000000_pay_by_bank.sql
-- ============================================================================
-- Paste into Supabase → SQL Editor and Run, after the migration. It makes
-- made-up trainers, owners, dogs and 1-1s, plays GoCardless's news through
-- the same functions the website calls (no GoCardless call is made), checks
-- the rules, and then ROLLS EVERYTHING BACK: nothing is kept, nobody is
-- notified (pushes only go from the website). "All pay_by_bank checks
-- passed" means it worked; any failure stops with the reason.
--
-- It plays each person by setting request.jwt.claims, as Supabase does.
-- ============================================================================
begin;

do $$
declare
  v_trainer uuid := gen_random_uuid();
  v_tom uuid := gen_random_uuid();     -- no membership: £120
  v_sarah uuid := gen_random_uuid();   -- Online member: £90
  v_max uuid; v_bella uuid;
  v_secret text;
  v_day date;
  v_b uuid; v_b2 uuid; v_b3 uuid; v_place uuid;
  r jsonb; v_s text; v_n int; v_n2 int;
  bk public.bookings;
begin
  -- The relay secret the website uses (a made-up one if none is set; rolled back).
  select value into v_secret from private.settings where key = 'gocardless_relay_secret';
  if v_secret is null then
    v_secret := 'test-relay-secret';
    insert into private.settings (key, value) values ('gocardless_relay_secret', v_secret);
  end if;

  -- ---- people -------------------------------------------------------------
  insert into auth.users (id, email) values
    (v_trainer, 'trainer-' || v_trainer || '@example.test'), (v_tom, 'tom-' || v_tom || '@example.test'),
    (v_sarah, 'sarah-' || v_sarah || '@example.test');
  insert into public.profiles (id, role, owner_name, email) values
    (v_trainer, 'admin', 'Test Trainer', 'trainer@example.test'), (v_tom, 'member', 'Tom Test', 'tom@example.test'),
    (v_sarah, 'member', 'Sarah Test', 'sarah@example.test')
  on conflict (id) do update set role = excluded.role, owner_name = excluded.owner_name;
  insert into public.dogs (account_id, name, waiver_signed_at) values (v_tom, 'Max', now()) returning id into v_max;
  insert into public.dogs (account_id, name, waiver_signed_at) values (v_sarah, 'Bella', now()) returning id into v_bella;
  -- Sarah: an Online membership and a Direct Debit, so 1-1s are £90.
  insert into public.payment_mandates (account_id, billing_request_id, mandate_id, status)
    values (v_sarah, 'BRQtest' || left(v_sarah::text, 8), 'MDtest' || left(v_sarah::text, 8), 'active');
  insert into public.placements (account_id, dog_id, service, start_on, cadence)
    values (v_sarah, v_bella, 'online', public.nn_today(), 'weekly') returning id into v_place;

  -- Two free 1-1 slots well ahead (a training day at least 8 weeks on).
  v_day := public.nn_today() + 56;
  while public.nn_training_day(v_day) is null or public.nn_slot_taken(v_day, '12:00') or public.nn_slot_taken(v_day, '13:00') loop
    v_day := v_day + 1;
  end loop;

  -- ---- booking and claiming --------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_tom, 'role', 'authenticated')::text, true);
  r := public.nn_one_to_one_book(v_max, v_day, '12:00', null);
  v_b := (r ->> 'id')::uuid;
  assert (r ->> 'amountPence')::int = 12000, 'Tom pays £120';
  select * into bk from public.bookings where id = v_b;
  assert bk.pay_by_bank_status = 'none' and bk.pay_link_attempt = 0 and bk.payment_status = 'unpaid', 'a new 1-1 is unpaid, no link yet';
  assert exists (select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
                 where c.account_id = v_tom and m.body like '%paid by bank in the app.%'), 'the chat says paid by bank';

  r := public.nn_pay_by_bank_claim(v_b, null);
  assert r ->> 'state' = 'open' and (r ->> 'attempt')::int = 1 and r ->> 'billingRequestId' is null, 'first claim: attempt 1, make a request: ' || r::text;
  assert (r ->> 'amountPence')::int = 12000 and r ->> 'dogName' = 'Max' and r ->> 'ownerName' = 'Tom Test', 'amount and names from the server';
  -- A double tap: the same attempt, so the same Idempotency-Key, so one request.
  r := public.nn_pay_by_bank_claim(v_b, null);
  assert (r ->> 'attempt')::int = 1, 'second tap: still attempt 1';

  -- Someone else can't touch it.
  perform set_config('request.jwt.claims', json_build_object('sub', v_sarah, 'role', 'authenticated')::text, true);
  begin
    perform public.nn_pay_by_bank_claim(v_b, null);
    raise exception 'another owner claimed Tom''s booking';
  exception when others then
    assert sqlerrm like 'That session isn''t on your account%', 'other owner: ' || sqlerrm;
  end;

  -- ---- saving the request (relay secret only) --------------------------------
  begin
    perform public.nn_gc_pay_link_save('wrong', v_b, 1, 'BRQTEST0001');
    raise exception 'a wrong secret saved a link';
  exception when others then
    assert sqlerrm like 'Not allowed%', 'wrong secret: ' || sqlerrm;
  end;
  assert public.nn_gc_pay_link_save(v_secret, v_b, 1, 'BRQTEST0001') = 'BRQTEST0001', 'saved';
  assert public.nn_gc_pay_link_save(v_secret, v_b, 1, 'BRQTEST0009') = 'BRQTEST0001', 'a second request never replaces the first';
  assert public.nn_gc_pay_link_save(v_secret, v_b, 2, 'BRQTEST0009') is null, 'an old or wrong attempt saves nothing';

  perform set_config('request.jwt.claims', json_build_object('sub', v_tom, 'role', 'authenticated')::text, true);
  r := public.nn_pay_by_bank_claim(v_b, null);
  assert r ->> 'billingRequestId' = 'BRQTEST0001' and (r ->> 'attempt')::int = 1, 'reuses the open request';

  -- ---- Direct Debit Charge, Mark paid and Waive wait while the link is open ---
  perform set_config('request.jwt.claims', json_build_object('sub', v_trainer, 'role', 'authenticated')::text, true);
  select count(*) into v_n from public.bookings
   where id = v_b and (payment_status is null or payment_status in ('unpaid','failed')) and pay_by_bank_status in ('none','cancelled','failed');
  assert v_n = 0, 'Charge (and Mark paid / Waive) refuse while the link is open';
  -- Trainers can't release a link that has a request (it's cancelled through GoCardless first).
  assert public.nn_pay_by_bank_release(v_b) = false, 'release only ends attempts without a request';

  -- ---- cancelled at GoCardless: a new attempt ---------------------------------
  r := public.nn_gc_bank_payment(v_secret, 'BRQTEST0001', null, null, 'cancelled', null);
  assert r ->> 'kind' = 'booking', 'cancelled is ours';
  select * into bk from public.bookings where id = v_b;
  assert bk.pay_by_bank_status = 'cancelled' and bk.payment_status = 'unpaid', 'cancelled: still unpaid';
  perform set_config('request.jwt.claims', json_build_object('sub', v_tom, 'role', 'authenticated')::text, true);
  r := public.nn_pay_by_bank_claim(v_b, null);
  assert (r ->> 'attempt')::int = 2 and r ->> 'billingRequestId' is null, 'a new attempt after a cancel';
  assert public.nn_gc_pay_link_save(v_secret, v_b, 2, 'BRQTEST0002') = 'BRQTEST0002', 'saved attempt 2';
  r := public.nn_gc_bank_payment(v_secret, 'BRQTEST0001', 'PMTEST0009', null, 'fulfilled', 'paid');
  assert r ->> 'kind' = 'ignored', 'the old request is no longer the booking''s';

  -- ---- fulfilled, then the payment's news --------------------------------------
  r := public.nn_gc_bank_payment(v_secret, 'BRQTEST0002', 'PMTEST0002', null, 'fulfilled', null);
  select * into bk from public.bookings where id = v_b;
  assert bk.payment_status = 'pending' and bk.pay_by_bank_status = 'fulfilled' and bk.payment_method = 'pay_by_bank'
     and bk.gc_payment_id = 'PMTEST0002' and bk.charged_at is not null, 'fulfilled: pending, payment linked';
  assert jsonb_array_length(r -> 'notices') = 0, 'nobody told about pending';
  r := public.nn_pay_by_bank_claim(v_b, null);
  assert r ->> 'state' = 'pending', 'nothing more to pay while it''s on its way';

  select count(*) into v_n from public.notifications where recipient_id = v_trainer and title = '💷 1-1 paid: Max';
  assert v_n = 0, 'no paid notice yet';
  r := public.nn_gc_bank_payment(v_secret, null, 'PMTEST0002', null, null, 'pending');
  r := public.nn_gc_bank_payment(v_secret, null, 'PMTEST0002', null, null, 'paid');
  assert r ->> 'paymentStatus' = 'paid', 'confirmed: paid';
  select count(*) into v_n from public.notifications where recipient_id = v_trainer and title = '💷 1-1 paid: Max';
  assert v_n = 1, 'trainer told once';
  assert exists (select 1 from public.notifications where recipient_id = v_trainer and title = '💷 1-1 paid: Max'
                 and body like 'Tom Test paid £120 by bank for Max''s 1-1 on %'), 'paid notice wording';
  -- Resends and late events change nothing.
  r := public.nn_gc_bank_payment(v_secret, null, 'PMTEST0002', null, null, 'paid');
  r := public.nn_gc_bank_payment(v_secret, null, 'PMTEST0002', null, null, 'pending');
  r := public.nn_gc_bank_payment(v_secret, 'BRQTEST0002', 'PMTEST0002', null, 'fulfilled', null);
  select * into bk from public.bookings where id = v_b;
  assert bk.payment_status = 'paid', 'paid never goes back to pending';
  select count(*) into v_n from public.notifications where recipient_id = v_trainer and title = '💷 1-1 paid: Max';
  assert v_n = 1, 'still told once';
  -- The Direct Debit handler leaves bank payments alone.
  r := public.nn_gc_payment_event(v_secret, 'PMTEST0002', null, 'failed');
  assert r ->> 'kind' = 'ignored', 'DD handler ignores bank payments';
  assert (select payment_status from public.bookings where id = v_b) = 'paid', 'still paid';
  -- Anything we didn't make is ignored.
  assert public.nn_gc_bank_payment(v_secret, 'BRQNOTOURS01', 'PMNOTOURS01', null, 'fulfilled', 'paid') ->> 'kind' = 'ignored', 'unknown request ignored';
  assert public.nn_gc_bank_payment(v_secret, null, 'PMNOTOURS02', null, null, 'paid') ->> 'kind' = 'ignored', 'unknown payment ignored';
  assert public.nn_gc_bank_payment(v_secret, null, 'not-a-payment', null, null, 'paid') ->> 'kind' = 'ignored', 'bad id ignored';

  -- ---- a member, a failed payment and a retry ----------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_sarah, 'role', 'authenticated')::text, true);
  r := public.nn_one_to_one_book(v_bella, v_day, '13:00', 'Recall');
  v_b2 := (r ->> 'id')::uuid;
  r := public.nn_pay_by_bank_claim(v_b2, null);
  assert (r ->> 'amountPence')::int = 9000, 'member price £90: ' || r::text;
  perform public.nn_gc_pay_link_save(v_secret, v_b2, 1, 'BRQTEST0003');
  perform public.nn_gc_bank_payment(v_secret, 'BRQTEST0003', 'PMTEST0003', null, 'fulfilled', 'pending');
  r := public.nn_gc_bank_payment(v_secret, null, 'PMTEST0003', null, null, 'failed');
  select * into bk from public.bookings where id = v_b2;
  assert bk.payment_status = 'failed' and bk.pay_by_bank_status = 'failed', 'failed';
  assert exists (select 1 from public.notifications where recipient_id = v_sarah and title = '💳 Your bank payment didn''t go through'), 'owner told';
  r := public.nn_gc_bank_payment(v_secret, null, 'PMTEST0003', null, null, 'paid');
  assert (select payment_status from public.bookings where id = v_b2) = 'failed', 'a failed bank payment stays failed';
  -- Now a trainer could charge it by Direct Debit, or the owner can try again.
  select count(*) into v_n from public.bookings
   where id = v_b2 and (payment_status is null or payment_status in ('unpaid','failed')) and pay_by_bank_status in ('none','cancelled','failed');
  assert v_n = 1, 'Charge allowed after a failed bank payment';
  r := public.nn_pay_by_bank_claim(v_b2, null);
  assert (r ->> 'attempt')::int = 2 and r ->> 'billingRequestId' is null, 'a retry is a new attempt';
  perform public.nn_gc_pay_link_save(v_secret, v_b2, 2, 'BRQTEST0004');
  -- After an earlier failed bank payment, an early payment event is left to the
  -- fulfilled event (20261218010000_bug_fixes_2.sql), so a stale id can't win.
  r := public.nn_gc_bank_payment(v_secret, null, 'PMTEST0004', v_b2, null, 'pending');
  assert r ->> 'kind' = 'ignored', 'early event after a failure waits for fulfilled: ' || r::text;
  select * into bk from public.bookings where id = v_b2;
  assert bk.pay_by_bank_status = 'open', 'still open until fulfilled';
  r := public.nn_gc_bank_payment(v_secret, 'BRQTEST0004', 'PMTEST0004', null, 'fulfilled', 'paid');
  assert (select payment_status from public.bookings where id = v_b2) = 'paid', 'then paid';

  -- ---- what can't be paid by bank ---------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_trainer, 'role', 'authenticated')::text, true);
  insert into public.bookings (kind, on_date, start_time, duration_min, account_id, dog_id, placement_id, payment_status, amount_pence)
    values ('one_to_one', v_day + 7, '12:00', 60, v_sarah, v_bella, v_place, 'unpaid', 9000) returning id into v_b3;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sarah, 'role', 'authenticated')::text, true);
  begin
    perform public.nn_pay_by_bank_claim(v_b3, null);
    raise exception 'a membership session was paid by bank';
  exception when others then
    assert sqlerrm like 'Only one-off 1-1 sessions%', 'membership: ' || sqlerrm;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', v_trainer, 'role', 'authenticated')::text, true);
  update public.bookings set placement_id = null, cancelled_at = now() where id = v_b3;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sarah, 'role', 'authenticated')::text, true);
  begin
    perform public.nn_pay_by_bank_claim(v_b3, null);
    raise exception 'a cancelled session was paid by bank';
  exception when others then
    assert sqlerrm like 'That session was cancelled%', 'cancelled: ' || sqlerrm;
  end;
  -- A Direct Debit payment on its way: nothing to pay by bank.
  perform set_config('request.jwt.claims', json_build_object('sub', v_trainer, 'role', 'authenticated')::text, true);
  update public.bookings set cancelled_at = null, payment_status = 'pending', payment_method = 'direct_debit' where id = v_b3;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sarah, 'role', 'authenticated')::text, true);
  assert public.nn_pay_by_bank_claim(v_b3, null) ->> 'state' = 'pending', 'DD on its way: nothing to do';

  -- ---- release (trainers only, attempts without a request) ---------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_trainer, 'role', 'authenticated')::text, true);
  update public.bookings set payment_status = 'unpaid', payment_method = null where id = v_b3;
  perform public.nn_pay_by_bank_claim(v_b3, null);
  perform set_config('request.jwt.claims', json_build_object('sub', v_sarah, 'role', 'authenticated')::text, true);
  begin
    perform public.nn_pay_by_bank_release(v_b3);
    raise exception 'an owner released a link';
  exception when others then
    assert sqlerrm like 'Trainers only%', 'owner release: ' || sqlerrm;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', v_trainer, 'role', 'authenticated')::text, true);
  assert public.nn_pay_by_bank_release(v_b3) = true, 'trainer releases an attempt with no request';
  assert (select pay_by_bank_status from public.bookings where id = v_b3) = 'cancelled', 'released';

  -- ---- webhook events: claimed, done or failed, retried --------------------------
  assert public.nn_gc_event_claim(v_secret, 'EVTEST' || v_tom) = 'claimed', 'new event claimed';
  assert public.nn_gc_event_claim(v_secret, 'EVTEST' || v_tom) = 'busy', 'a second delivery while it''s handled: busy';
  perform public.nn_gc_event_finish(v_secret, 'EVTEST' || v_tom, false, 'boom');
  assert public.nn_gc_event_claim(v_secret, 'EVTEST' || v_tom) = 'claimed', 'a failed event is handled again on the resend';
  perform public.nn_gc_event_finish(v_secret, 'EVTEST' || v_tom, true, null);
  assert public.nn_gc_event_claim(v_secret, 'EVTEST' || v_tom) = 'done', 'a done event is skipped';
  select attempts into v_n from private.gocardless_events where id = 'EVTEST' || v_tom;
  assert v_n = 2, 'two attempts';
  assert public.nn_gc_event_claim(v_secret, 'EVSTALE' || v_tom) = 'claimed', 'claimed';
  update private.gocardless_events set claimed_at = now() - interval '11 minutes' where id = 'EVSTALE' || v_tom;
  assert public.nn_gc_event_claim(v_secret, 'EVSTALE' || v_tom) = 'claimed', 'a stale claim (a crash) can be claimed again';
  begin
    perform public.nn_gc_event_claim('wrong', 'EVWRONG');
    raise exception 'a wrong secret claimed an event';
  exception when others then
    assert sqlerrm like 'Not allowed%', 'event secret: ' || sqlerrm;
  end;
  -- The old function still works for older deployments (and marks done).
  assert public.nn_gc_event_first_time(v_secret, 'EVOLD' || v_tom) = true, 'old first time';
  assert public.nn_gc_event_claim(v_secret, 'EVOLD' || v_tom) = 'done', 'old rows count as done';

  -- ---- who can call what ------------------------------------------------------
  assert not has_function_privilege('anon', 'public.nn_pay_by_bank_claim(uuid, text)', 'execute'), 'anon can''t claim';
  assert not has_function_privilege('anon', 'public.nn_pay_by_bank_release(uuid)', 'execute'), 'anon can''t release';
  select count(*) into v_n2 from public.bookings where pay_by_bank_status not in ('none','open','fulfilled','cancelled','failed');
  assert v_n2 = 0, 'statuses valid';

  -- A late failed message can't undo a paid session or replace its payment.
  r := public.nn_gc_bank_payment(v_secret, null, 'PMTEST0003', null, null, 'failed');
  assert (select payment_status from public.bookings where id = v_b2) = 'paid'
     and (select gc_payment_id from public.bookings where id = v_b2) = 'PMTEST0004', 'late failure ignored';

  raise notice 'All pay_by_bank checks passed';
end $$;

rollback;
