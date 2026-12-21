-- Trainer (admin) push notifications, the Kanvas way.
--
-- 1. push_tokens: every phone signed in to an account, not just the last one
--    (profiles.push_token held one, so a second phone on the same account
--    took the pushes away from the first). The app registers through
--    nn_push_register and drops its token on sign out. Existing tokens are
--    copied across. profiles.push_token is kept up to date for older apps.
-- 2. push_log: one row per push with Expo's answer and, later, its receipt,
--    so a missed notification can be traced. Dead tokens are deleted.
-- 3. push_alert_keys: "sent once" keys for the website's own alerts (a form,
--    a chat message), so a retry never pushes twice.
-- 4. Direct Debit set up and stopped (GoCardless mandate events) tell the
--    trainers: nn_gc_record_notices (nn_gc_record stays for older callers).
-- 5. Better tap targets and wording on existing trainer notices: a failed
--    payment opens the dog, a cancellation opens that day, a withdrawn
--    request opens the request, and "check in" loses its hyphen.

-- 1 ---------------------------------------------------------------------------
create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null default 'ios' check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

insert into public.push_tokens (token, user_id)
select push_token, id from public.profiles
where push_token ~ '^Expo(nent)?PushToken\[[^]\s]{6,200}\]$'
on conflict (token) do nothing;

create or replace function public.nn_push_register(p_token text, p_platform text default 'ios')
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Please sign in again.'; end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[^]\s]{6,200}\]$' then raise exception 'Bad push token.'; end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, v_uid, case when p_platform = 'android' then 'android' else 'ios' end)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- This phone now belongs to this account only.
  update public.profiles set push_token = null where push_token = p_token and id <> v_uid;
  update public.profiles set push_token = p_token where id = v_uid and push_token is distinct from p_token;
end; $$;

create or replace function public.nn_push_unregister(p_token text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or p_token is null then return; end if;
  delete from public.push_tokens where token = p_token and user_id = v_uid;
  update public.profiles set push_token = null where id = v_uid and push_token = p_token;
end; $$;

revoke execute on function public.nn_push_register(text, text) from public, anon;
revoke execute on function public.nn_push_unregister(text) from public, anon;
grant execute on function public.nn_push_register(text, text) to authenticated;
grant execute on function public.nn_push_unregister(text) to authenticated;

-- 2 ---------------------------------------------------------------------------
create table if not exists public.push_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  device text,
  title text,
  path text,
  status text not null check (status in ('ok', 'error', 'failed')),
  error text,
  ticket_id text,
  receipt text,
  created_at timestamptz not null default now()
);
create index if not exists push_log_receipts_idx on public.push_log (created_at) where receipt is null and ticket_id is not null;
alter table public.push_log enable row level security;
revoke all on public.push_log from anon, authenticated;

-- 3 ---------------------------------------------------------------------------
create table if not exists public.push_alert_keys (
  key text primary key,
  created_at timestamptz not null default now()
);
alter table public.push_alert_keys enable row level security;
revoke all on public.push_alert_keys from anon, authenticated;

-- 4 ---------------------------------------------------------------------------
create or replace function public.nn_gc_record_notices(
  p_secret text, p_billing_request_id text, p_mandate_id text, p_customer_id text, p_status text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
  m public.payment_mandates;
  v_count int := 0;
  v_notices uuid[] := '{}';
  v_ids uuid[];
  v_owner text;
  v_href text;
  v_live constant text[] := array['pending_submission', 'submitted', 'active'];
  v_dead constant text[] := array['cancelled', 'failed', 'expired', 'blocked', 'suspended_by_payer'];
begin
  select value into v_secret from private.settings where key = 'gocardless_relay_secret';
  if v_secret is null or p_secret is distinct from v_secret then raise exception 'Not allowed.'; end if;
  if p_status is not null and p_status !~ '^[a-z_]{3,40}$' then raise exception 'Bad status.'; end if;
  for m in
    select * from public.payment_mandates pm
    where (p_billing_request_id is not null and pm.billing_request_id = p_billing_request_id)
       or (p_mandate_id is not null and pm.mandate_id = p_mandate_id)
    for update
  loop
    update public.payment_mandates
    set mandate_id = coalesce(mandate_id, nullif(p_mandate_id, '')),
        customer_id = coalesce(customer_id, nullif(p_customer_id, '')),
        status = coalesce(p_status, status),
        updated_at = now()
    where id = m.id;
    v_count := v_count + 1;
    v_ids := null;
    if p_status is not null and p_status is distinct from m.status then
      select coalesce(nullif(btrim(owner_name), ''), nullif(btrim(email), '')) into v_owner from public.profiles where id = m.account_id;
      v_owner := coalesce(v_owner, (select nullif(btrim(name), '') from public.enquiries where id = m.enquiry_id), 'An owner');
      v_href := coalesce(
        '/onboarding/' || m.enquiry_id::text,
        (select '/dog/' || d.id::text from public.dogs d where d.account_id = m.account_id order by d.created_at limit 1),
        '/onboarding');
      if p_status = any (v_live) and not (coalesce(m.status, '') = any (v_live)) then
        v_ids := public.nn_notice_trainers(
          left('🏦 Direct Debit set up: ' || v_owner, 120),
          v_owner || ' has set up their Direct Debit with GoCardless.',
          v_href);
      elsif p_status = any (v_dead) and not (coalesce(m.status, '') = any (v_dead)) then
        v_ids := public.nn_notice_trainers(
          left('⚠️ Direct Debit stopped: ' || v_owner, 120),
          v_owner || '''s Direct Debit was ' || case p_status
            when 'cancelled' then 'cancelled'
            when 'expired' then 'closed by GoCardless'
            when 'suspended_by_payer' then 'paused by them'
            when 'blocked' then 'blocked'
            else 'turned down by their bank' end
            || '. We can''t collect their payments until it''s set up again.',
          v_href);
      end if;
      v_notices := v_notices || coalesce(v_ids, '{}');
    end if;
  end loop;
  return jsonb_build_object('updated', v_count > 0, 'notices', to_jsonb(v_notices));
end; $$;
revoke execute on function public.nn_gc_record_notices(text, text, text, text, text) from public;
grant execute on function public.nn_gc_record_notices(text, text, text, text, text) to anon, authenticated, service_role;

-- 5 ---------------------------------------------------------------------------
-- Edits each function's current text in place; fails loudly if a piece
-- it looks for has moved, so nothing changes half way.
do $$
declare
  v_fn regprocedure;
  v_def text;
  v_new text;
  v_edit record;
begin
  for v_edit in
    select * from (values
      ('public.nn_online_checkin_submit(uuid,jsonb,text,text,text,text)', 'Weekly check-in: ', 'Weekly check in: '),
      ('public.nn_online_checkin_submit(uuid,jsonb,text,text,text,text)', 'Check-in video.mp4', 'Check in video.mp4'),
      ('public.nn_gc_payment_event(text,text,text,text)',
       E'didn''''t go through.'',\n        ''/requests'');',
       E'didn''''t go through.'',\n        ''/dog/'' || v_booking.dog_id::text);'),
      ('public.nn_gc_payment_event(text,text,text,text)',
       E'else ''failed.'' end,\n          ''/requests'');',
       E'else ''failed.'' end,\n          coalesce((select ''/dog/'' || d.id::text from public.dogs d where d.account_id = v_account order by d.created_at limit 1), ''/requests''));'),
      ('public.nn_session_cancel(uuid,date,date,text)',
       E'coalesce('' "'' || v_reason || ''"'', ''''),\n    ''/registers'');',
       E'coalesce('' "'' || v_reason || ''"'', ''''),\n    ''/day/'' || v_dates[1]::text);'),
      ('public.nn_request_withdraw(uuid)',
       E'public.nn_request_words(r) || ''.'', ''/requests'');',
       E'public.nn_request_words(r) || ''.'', ''/requests/'' || r.id::text);')
    ) as t(fn, old_text, new_text)
  loop
    v_fn := v_edit.fn::regprocedure;
    v_def := pg_get_functiondef(v_fn);
    if strpos(v_def, v_edit.old_text) = 0 then
      if strpos(v_def, v_edit.new_text) > 0 then continue; end if;  -- already done
      raise exception 'admin_push: % no longer contains %', v_edit.fn, v_edit.old_text;
    end if;
    v_new := replace(v_def, v_edit.old_text, v_edit.new_text);
    execute v_new;
  end loop;
end $$;
