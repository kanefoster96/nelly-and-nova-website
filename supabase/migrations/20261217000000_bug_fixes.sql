-- Bug fixes (17 Dec 2026). Additive and safe to run more than once.
--
-- Customer-facing text without dashes: two messages written by database
-- functions, and the starter drill library's wording. Each function below
-- is its latest definition (20261104120000_chat_cards.sql and
-- 20261120000000_memberships_online.sql, the same as live), with only the
-- customer-facing string changed.

-- nn_homework_complete_day: 'Already done today — come back tomorrow.' becomes 'Already done today. Come back tomorrow.'
create or replace function public.nn_homework_complete_day(
  p_card_id uuid,
  p_title text default null,
  p_note text default null,
  p_video_path text default null,
  p_video_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  c public.report_cards;
  v_dog public.dogs;
  v_today date := public.nn_uk_today();
  v_days int;
  v_day_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_video text := nullif(btrim(coalesce(p_video_path, '')), '');
  v_title text := left(coalesce(nullif(btrim(coalesce(p_title, '')), ''), 'your homework'), 120);
  v_conv uuid;
  v_msg_id uuid;
  v_at timestamptz := now();
  v_owner text;
  v_notices uuid[] := '{}';
  v_body text;
begin
  if v_uid is null then raise exception 'Please sign in again.'; end if;
  select * into c from public.report_cards where id = p_card_id and status = 'published';
  if c.id is null then raise exception 'That homework isn''t available.'; end if;
  select * into v_dog from public.dogs where id = c.dog_id and account_id = v_uid;
  if v_dog.id is null then raise exception 'That homework isn''t available.'; end if;
  if v_note is not null and length(v_note) > 2000 then raise exception 'Keep the note under 2,000 characters.'; end if;
  -- Their own upload in the homework videos bucket.
  if v_video is not null and (v_video not like v_uid::text || '/%' or position('..' in v_video) > 0 or length(v_video) > 300
     or not exists (select 1 from storage.objects o where o.bucket_id = 'homework-videos' and o.name = v_video)) then
    raise exception 'Couldn''t attach that video. Please try again.';
  end if;

  -- One card at a time, so two quick taps can't both count.
  perform 1 from public.report_cards where id = c.id for update;
  if exists (select 1 from public.homework_days where report_card_id = c.id and practised_on = v_today) then
    raise exception 'Already done today. Come back tomorrow.';
  end if;
  select count(*) into v_days from public.homework_days where report_card_id = c.id;
  if v_days >= 3 then raise exception 'This homework is already complete.'; end if;

  insert into public.homework_days (report_card_id, dog_id, practised_on, completed_by, note, video_path, video_type)
  values (c.id, v_dog.id, v_today, v_uid, v_note, v_video, case when v_video is null then null else 'video' end)
  returning id into v_day_id;
  -- And a row per drill, as the website's progress counts it (the guard sees today's row and lets them in).
  insert into public.homework_completions (dog_id, report_card_item_id, completed_by, practised_on)
  select v_dog.id, i.id, v_uid, v_today from public.report_card_items i where i.report_card_id = c.id
  on conflict (report_card_item_id, practised_on) do nothing;
  v_days := v_days + 1;

  -- A note or a video goes to the trainers in the owner's chat, so they can reply there.
  if v_note is not null or v_video is not null then
    insert into public.conversations (account_id, last_message_at) values (v_uid, v_at) on conflict (account_id) do nothing;
    select id into v_conv from public.conversations where account_id = v_uid;
    v_body := 'Homework: ' || v_title || ', day ' || v_days || ' of 3' || case when v_note is null then '' else E'\n\n' || v_note end;
    -- As nn_chat_send sends an owner's message, with the video from its own bucket.
    insert into public.messages (conversation_id, sender_id, sender_is_staff, sender_name, body, attachment_path, attachment_type, attachment_name,
                                 kind, meta)
    values (v_conv, v_uid, false, null, left(v_body, 5000),
            case when v_video is null then null else 'homework-videos/' || v_video end,
            case when v_video is null then null else 'video' end,
            case when v_video is null then null else left(coalesce(nullif(p_video_name, ''), 'Homework video.mp4'), 200) end,
            'homework_day',
            jsonb_build_object('card_id', c.id, 'title', v_title, 'day', v_days, 'of', 3, 'note', v_note,
                               'video', v_video is not null, 'dog', v_dog.name, 'dog_id', v_dog.id, 'date', v_today))
    returning id into v_msg_id;
    update public.conversations
    set last_message_at = v_at, completed_at = null, completed_by = null, member_last_read_at = v_at, member_last_active_at = v_at
    where id = v_conv;
    update public.homework_days set message_id = v_msg_id where id = v_day_id;

    select nullif(btrim(owner_name), '') into v_owner from public.profiles where id = v_uid;
    v_notices := public.nn_notice_trainers(
      left('🐾 Homework from ' || coalesce(v_owner, v_dog.name || '''s owner'), 120),
      left(v_dog.name || ': ' || v_title || ', day ' || v_days || ' of 3.'
           || case when v_video is not null then ' They sent a video.' else '' end
           || case when v_note is not null then ' "' || left(v_note, 140) || case when length(v_note) > 140 then '…' else '' end || '"' else '' end, 2000),
      '/conversation/' || v_conv::text
    );
  end if;

  return jsonb_build_object('dayId', v_day_id, 'day', v_days, 'complete', v_days >= 3, 'date', v_today,
                            'messageId', v_msg_id, 'notices', to_jsonb(v_notices));
end;
$$;

-- nn_membership_start_online: 'Message us any time — we reply within 12 hours.' becomes 'Message us any time. We reply within 12 hours.'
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
    || 'Message us any time. We reply within 12 hours.';
  v_notice := public.nn_notice(v_dog.account_id, '🎉 Welcome to Online Training!', v_body, '/homework');
  perform public.nn_chat_post(v_dog.account_id, 'Welcome to Online Training! ' || v_body, 'membership',
    jsonb_build_object('placement_id', v_place, 'service', 'online', 'dog', v_dog.name, 'dog_id', v_dog.id,
                       'start_on', v_start, 'schedule', 'Homework every week, from ' || public.nn_short_date(v_start),
                       'price_pence', 2500, 'goals', to_jsonb(v_goals)));
  return jsonb_build_object('placementId', v_place, 'notices', to_jsonb(array[v_notice]));
end; $$;

-- The starter drill library (seeded by 20261104020000_reports_homework.sql).
-- Only rows still worded exactly as seeded change, so a trainer's own edits
-- are left alone.

update public.library_drills set name = '10 minutes of loose-lead walking. Stop the moment the lead goes tight, reward when it softens.' where name = '10 minutes of loose-lead walking — stop the moment the lead goes tight, reward when it softens.';
update public.library_drills set name = 'Charge your marker: say “yes”, then treat. 10 reps, twice a day.' where name = 'Charge your marker: say “yes”, then treat — 10 reps, twice a day.';
update public.library_drills set name = '“Leave it” with a treat on the floor, 5 reps daily.' where name = '“Leave it” with a treat on the floor — 5 reps daily.';
update public.library_drills set name = 'Wait at thresholds: ask for a wait before going through every door.' where name = 'Wait at thresholds — ask for a wait before going through every door.';
update public.library_drill_blocks set text = 'Say “yes”, then treat. Do 10 reps, twice a day, so “yes” always means a reward is coming.' where text = 'Say “yes”, then treat — 10 reps, twice a day — so “yes” always means a reward is coming.';
update public.library_drill_blocks set text = 'Say “yes”, pause 2 to 3 seconds, then reward. This builds a gap between the marker and the treat.' where text = 'Say “yes”, pause 2–3 seconds, then reward — building a gap between the marker and the treat.';
update public.library_drill_blocks set text = 'Make the same movement with an empty hand and reward from the other hand. The food comes after, not as a bribe.' where text = 'Make the same movement with an empty hand and reward from the other hand — the food comes after, not as a bribe.';
update public.library_drill_blocks set text = 'Say “sit” just as they begin to sit, then reward. This builds the word onto the action.' where text = 'Say “sit” just as they begin to sit, then reward — building the word onto the action.';
update public.library_drill_blocks set text = 'Do a few seconds of tug, then ask for a sit to stop. Reward the “off switch”. This teaches your dog to come back down from excitement.' where text = 'Do a few seconds of tug, then ask for a sit to stop. Reward the “off switch” — this teaches your dog to come back down from excitement.';
update public.library_drill_blocks set text = 'The moment your dog notices the trigger calmly, mark and reward, so it starts to predict good things.' where text = 'The moment your dog notices the trigger calmly, mark and reward — so it starts to predict good things.';

-- ---------------------------------------------------------------------------
-- Lock down internal functions the API exposed. These six are trigger
-- functions (triggers still run without EXECUTE); nn_placement_on is only
-- called from inside other functions, so signed-out visitors don't need it.
-- Friday is already refused for new bookings, places and requests by the
-- nn_guard_training_day triggers (20261120000000_memberships_online.sql).
-- ---------------------------------------------------------------------------
revoke execute on function public.nn_fill_places_from_dog() from public, anon, authenticated;
revoke execute on function public.nn_fill_places_from_enquiry() from public, anon, authenticated;
revoke execute on function public.nn_link_enquiries_to_account() from public, anon, authenticated;
revoke execute on function public.nn_protect_profile_role() from public, anon, authenticated;
revoke execute on function public.nn_profile_email() from public, anon, authenticated;
revoke execute on function public.touch_conversation_last_message() from public, anon, authenticated;
revoke execute on function public.nn_placement_on(uuid, date) from public, anon;
