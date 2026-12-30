-- Skills and homework as one library (Kane, 30 Dec 2026).
--
-- The `skills` table becomes the homework library: one row per drill, under
-- one of three independent pillars (engagement, skills, mindset), with the
-- owner facing "how to do it" description. Each dog has a state per drill:
--   no dog_skills row   Locked: not given yet (owners see the title, greyed)
--   'in_training'       unlocked, needs practice (orange paw)
--   'complete'          the dog does it well (green)
-- A pillar's bar is complete drills / every drill in the pillar that isn't
-- archived, so it grows with the library.
--
-- Trainers pick state changes while writing a report card
-- (report_card_skill_changes). Nothing reaches the dog until the card is
-- sent: a trigger on report_cards then applies the changes once, and unlocks
-- every drill set as homework. Every change is logged in dog_skill_events
-- (with the pillar's count before and after), which is what "What changed
-- today" on the card reads.
--
-- Additive and safe for the app versions already installed: dog_skills rows
-- default to 'complete', which is what those versions take a row to mean.
-- The 49 sample drills and their categories are archived, not deleted.

-- 1. The homework library ---------------------------------------------------

alter table public.skills add column if not exists description text;
alter table public.skills add column if not exists new_until timestamptz;
alter table public.skills add column if not exists archived_at timestamptz;
alter table public.skills add column if not exists updated_at timestamptz not null default now();
alter table public.skills add column if not exists updated_by uuid references public.profiles(id) on delete set null;
-- Not UUID shaped, so report card lines can tell a drill from a sample library drill.
alter table public.skills alter column id set default ('item_' || replace(gen_random_uuid()::text, '-', ''));
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'skills_description_length') then
    alter table public.skills add constraint skills_description_length check (description is null or char_length(description) <= 600);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'skills_name_length') then
    alter table public.skills add constraint skills_name_length check (char_length(name) between 1 and 80);
  end if;
end $$;
create index if not exists skills_pillar_active_idx on public.skills (pillar, sort_order) where archived_at is null;
comment on table public.skills is 'Homework library: one drill per row under one pillar. Archived drills are hidden and not counted. new_until marks a drill New.';

-- 2. Archive the sample library ----------------------------------------------

alter table public.library_categories add column if not exists archived_at timestamptz;
alter table public.library_drills add column if not exists archived_at timestamptz;
update public.library_categories set archived_at = now() where archived_at is null;
update public.library_drills set archived_at = now() where archived_at is null;

-- 3. Each dog's state per drill ---------------------------------------------

alter table public.dog_skills add column if not exists status text not null default 'complete';
alter table public.dog_skills add column if not exists unlocked_at timestamptz not null default now();
alter table public.dog_skills add column if not exists completed_at timestamptz;
alter table public.dog_skills add column if not exists updated_at timestamptz not null default now();
alter table public.dog_skills add column if not exists updated_by uuid references public.profiles(id) on delete set null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'dog_skills_status_check') then
    alter table public.dog_skills add constraint dog_skills_status_check check (status in ('in_training', 'complete'));
  end if;
end $$;
update public.dog_skills set completed_at = learnt_at where status = 'complete' and completed_at is null;

create or replace function public.nn_dog_skill_stamp()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  if new.status = 'complete' and (tg_op = 'INSERT' or old.status is distinct from 'complete') then
    new.completed_at := now();
  elsif new.status <> 'complete' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists dog_skills_stamp on public.dog_skills;
create trigger dog_skills_stamp before insert or update on public.dog_skills
  for each row execute function public.nn_dog_skill_stamp();

-- 4. The history: every change, with the pillar's count before and after ----

create table if not exists public.dog_skill_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  dog_id uuid not null references public.dogs(id) on delete cascade,
  skill_id text not null references public.skills(id) on delete cascade,
  report_card_id uuid references public.report_cards(id) on delete set null,
  from_status text not null check (from_status in ('locked', 'in_training', 'complete')),
  to_status text not null check (to_status in ('locked', 'in_training', 'complete')),
  reason text check (reason is null or char_length(reason) <= 300),
  pillar text not null,
  pillar_done_before int not null,
  pillar_done_after int not null,
  pillar_total int not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists dog_skill_events_dog_idx on public.dog_skill_events (dog_id, seq desc);
create index if not exists dog_skill_events_card_idx on public.dog_skill_events (report_card_id) where report_card_id is not null;
alter table public.dog_skill_events enable row level security;
revoke all on public.dog_skill_events from anon;
revoke insert, update, delete, truncate, references, trigger on public.dog_skill_events from authenticated;
drop policy if exists "dog_skill_events: own dog or trainer" on public.dog_skill_events;
create policy "dog_skill_events: own dog or trainer" on public.dog_skill_events
  for select to authenticated using (public.owns_dog(dog_id) or public.nn_is_admin());

-- Logs every state change, whichever way it was made. A card or a reason
-- comes from nn.skill_card / nn.skill_reason, set by the functions below.
create or replace function public.nn_dog_skill_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dog uuid := coalesce(new.dog_id, old.dog_id);
  v_skill text := coalesce(new.skill_id, old.skill_id);
  v_from text := case when tg_op = 'INSERT' then 'locked' else old.status end;
  v_to text := case when tg_op = 'DELETE' then 'locked' else new.status end;
  v_card uuid := nullif(current_setting('nn.skill_card', true), '')::uuid;
  v_reason text := nullif(btrim(coalesce(current_setting('nn.skill_reason', true), '')), '');
  s public.skills;
  v_total int;
  v_after int;
  v_before int;
begin
  if v_from = v_to then return null; end if;
  -- A dog or drill being deleted takes its rows with it: nothing to log.
  if not exists (select 1 from public.dogs where id = v_dog) then return null; end if;
  select * into s from public.skills where id = v_skill;
  if s.id is null then return null; end if;
  select count(*) into v_total from public.skills where pillar = s.pillar and archived_at is null;
  select count(*) into v_after
  from public.dog_skills ds join public.skills k on k.id = ds.skill_id
  where ds.dog_id = v_dog and ds.status = 'complete' and k.pillar = s.pillar and k.archived_at is null;
  v_before := v_after;
  if s.archived_at is null then
    v_before := v_after - (case when v_to = 'complete' then 1 else 0 end) + (case when v_from = 'complete' then 1 else 0 end);
  end if;
  insert into public.dog_skill_events (dog_id, skill_id, report_card_id, from_status, to_status, reason, pillar,
                                       pillar_done_before, pillar_done_after, pillar_total, created_by)
  values (v_dog, v_skill, v_card, v_from, v_to, left(v_reason, 300), s.pillar, v_before, v_after, v_total, auth.uid());
  return null;
end;
$$;
drop trigger if exists dog_skills_log on public.dog_skills;
create trigger dog_skills_log after insert or update of status or delete on public.dog_skills
  for each row execute function public.nn_dog_skill_log();

-- 5. Changes picked on a report card, applied when it's sent ---------------

create table if not exists public.report_card_skill_changes (
  report_card_id uuid not null references public.report_cards(id) on delete cascade,
  skill_id text not null references public.skills(id) on delete cascade,
  to_status text not null check (to_status in ('in_training', 'complete')),
  reason text check (reason is null or char_length(reason) <= 300),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  primary key (report_card_id, skill_id)
);
alter table public.report_card_skill_changes enable row level security;
revoke all on public.report_card_skill_changes from anon;
drop policy if exists "report_card_skill_changes: trainer read" on public.report_card_skill_changes;
create policy "report_card_skill_changes: trainer read" on public.report_card_skill_changes
  for select to authenticated using (public.nn_is_admin());
-- Only while the card is a draft: once it's sent, its changes are fixed.
drop policy if exists "report_card_skill_changes: trainer write on drafts" on public.report_card_skill_changes;
create policy "report_card_skill_changes: trainer write on drafts" on public.report_card_skill_changes
  for all to authenticated
  using (public.nn_is_admin() and exists (select 1 from public.report_cards c where c.id = report_card_id and c.status = 'draft'))
  with check (public.nn_is_admin() and exists (select 1 from public.report_cards c where c.id = report_card_id and c.status = 'draft'));

alter table public.report_cards add column if not exists skills_applied_at timestamptz;

create or replace function public.nn_apply_card_skills(p_card uuid, p_dog uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  perform set_config('nn.skill_card', p_card::text, true);
  for r in
    select c.skill_id, c.to_status, c.reason
    from public.report_card_skill_changes c join public.skills s on s.id = c.skill_id
    where c.report_card_id = p_card
    order by c.sort_order, c.created_at
  loop
    perform set_config('nn.skill_reason', coalesce(r.reason, ''), true);
    insert into public.dog_skills (dog_id, skill_id, status, marked_by)
    values (p_dog, r.skill_id, r.to_status, auth.uid())
    on conflict (dog_id, skill_id) do update set status = excluded.status
      where public.dog_skills.status is distinct from excluded.status;
  end loop;
  perform set_config('nn.skill_reason', '', true);
  -- Every drill set as homework unlocks, if it's still locked.
  insert into public.dog_skills (dog_id, skill_id, status, marked_by)
  select distinct p_dog, i.drill_ref, 'in_training', auth.uid()
  from public.report_card_items i join public.skills s on s.id = i.drill_ref
  where i.report_card_id = p_card
  on conflict (dog_id, skill_id) do nothing;
  perform set_config('nn.skill_card', '', true);
end;
$$;
revoke all on function public.nn_apply_card_skills(uuid, uuid) from public, anon, authenticated;

-- Once per card, whichever way it's sent: the stamp is claimed first, so a
-- second send (or a re-run) finds it taken and does nothing.
create or replace function public.nn_report_card_sent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.report_cards set skills_applied_at = now()
  where id = new.id and skills_applied_at is null;
  if found then
    perform public.nn_apply_card_skills(new.id, new.dog_id);
  end if;
  return null;
end;
$$;
drop trigger if exists report_cards_sent_skills on public.report_cards;
create trigger report_cards_sent_skills after insert or update of status on public.report_cards
  for each row when (new.status = 'published' and new.skills_applied_at is null)
  execute function public.nn_report_card_sent();

-- 6. Trainers: change a dog's state outside a card -------------------------

-- p_status: 'in_training', 'complete', or 'locked' (only to undo an unlock
-- from the last day). Logged with the reason, without a card.
create or replace function public.nn_set_dog_skill(p_dog uuid, p_skill text, p_status text, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur public.dog_skills;
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can change skills.'; end if;
  if p_status not in ('in_training', 'complete', 'locked') then raise exception 'That isn''t a state.'; end if;
  if not exists (select 1 from public.dogs where id = p_dog) then raise exception 'That dog isn''t here any more.'; end if;
  if not exists (select 1 from public.skills where id = p_skill and archived_at is null) then raise exception 'That drill isn''t in the library any more.'; end if;
  select * into v_cur from public.dog_skills where dog_id = p_dog and skill_id = p_skill for update;
  perform set_config('nn.skill_reason', coalesce(left(btrim(p_reason), 300), ''), true);
  if p_status = 'locked' then
    if v_cur.dog_id is null then return 'locked'; end if;
    if v_cur.unlocked_at < now() - interval '1 day' then
      raise exception 'A drill can only be locked again on the day it was unlocked.';
    end if;
    delete from public.dog_skills where dog_id = p_dog and skill_id = p_skill;
  else
    insert into public.dog_skills (dog_id, skill_id, status, marked_by) values (p_dog, p_skill, p_status, auth.uid())
    on conflict (dog_id, skill_id) do update set status = excluded.status
      where public.dog_skills.status is distinct from excluded.status;
  end if;
  perform set_config('nn.skill_reason', '', true);
  return p_status;
end;
$$;
revoke all on function public.nn_set_dog_skill(uuid, text, text, text) from public, anon;
grant execute on function public.nn_set_dog_skill(uuid, text, text, text) to authenticated;

-- 7. Trainers: add, edit and archive drills --------------------------------

create or replace function public.nn_save_skill(p_id text, p_pillar text, p_name text, p_description text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_id text;
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if p_pillar is null or p_pillar not in ('engagement', 'skills', 'mindset') then raise exception 'Pick Engagement, Skills or Mindset.'; end if;
  if char_length(v_name) < 2 then raise exception 'Give the drill a name.'; end if;
  if char_length(v_name) > 80 then raise exception 'Keep the name under 80 characters.'; end if;
  if char_length(v_desc) < 2 then raise exception 'Add how to do it.'; end if;
  if char_length(v_desc) > 600 then raise exception 'Keep how to do it under 600 characters.'; end if;
  if exists (select 1 from public.skills where lower(name) = lower(v_name) and archived_at is null and id is distinct from p_id) then
    raise exception 'There''s already a drill called that.';
  end if;
  if p_id is null then
    insert into public.skills (pillar, name, description, level, sort_order, new_until, updated_by)
    values (p_pillar, v_name, v_desc, 1,
            coalesce((select max(sort_order) + 1 from public.skills where pillar = p_pillar), 0),
            now() + interval '30 days', auth.uid())
    returning id into v_id;
  else
    update public.skills
    set name = v_name, description = v_desc, updated_at = now(), updated_by = auth.uid(),
        sort_order = case when pillar = p_pillar then sort_order
                          else coalesce((select max(sort_order) + 1 from public.skills where pillar = p_pillar), 0) end,
        pillar = p_pillar
    where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'That drill isn''t in the library any more.'; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.nn_save_skill(text, text, text, text) from public, anon;
grant execute on function public.nn_save_skill(text, text, text, text) to authenticated;

create or replace function public.nn_archive_skill(p_id text, p_archive boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if p_archive is false and exists (
    select 1 from public.skills a join public.skills b on lower(a.name) = lower(b.name) and a.id <> b.id
    where a.id = p_id and b.archived_at is null
  ) then
    raise exception 'There''s already a drill called that. Rename one first.';
  end if;
  update public.skills
  set archived_at = case when p_archive then coalesce(archived_at, now()) else null end, updated_at = now(), updated_by = auth.uid()
  where id = p_id;
  if not found then raise exception 'That drill isn''t in the library any more.'; end if;
end;
$$;
revoke all on function public.nn_archive_skill(text, boolean) from public, anon;
grant execute on function public.nn_archive_skill(text, boolean) to authenticated;

-- 8. Owners: practise any unlocked drill, once a day -----------------------

create table if not exists public.skill_practice (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.dogs(id) on delete cascade,
  skill_id text not null references public.skills(id) on delete cascade,
  practised_on date not null,
  completed_by uuid references public.profiles(id) on delete set null,
  note text check (note is null or char_length(note) <= 2000),
  video_path text,
  video_removed_at timestamptz,
  message_id uuid,
  created_at timestamptz not null default now(),
  unique (dog_id, skill_id, practised_on)
);
create index if not exists skill_practice_dog_idx on public.skill_practice (dog_id, practised_on desc);
create index if not exists skill_practice_video_idx on public.skill_practice (created_at) where video_path is not null;
alter table public.skill_practice enable row level security;
revoke all on public.skill_practice from anon;
revoke insert, update, delete, truncate, references, trigger on public.skill_practice from authenticated;
drop policy if exists "skill_practice: own dog or trainer" on public.skill_practice;
create policy "skill_practice: own dog or trainer" on public.skill_practice
  for select to authenticated using (public.owns_dog(dog_id) or public.nn_is_admin());

create or replace function public.nn_practise_skill(
  p_dog uuid,
  p_skill text,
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
  v_dog public.dogs;
  s public.skills;
  v_today date := public.nn_uk_today();
  v_id uuid;
  v_days int;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_video text := nullif(btrim(coalesce(p_video_path, '')), '');
  v_conv uuid;
  v_msg_id uuid;
  v_at timestamptz := now();
  v_owner text;
  v_notices uuid[] := '{}';
begin
  if v_uid is null then raise exception 'Please sign in again.'; end if;
  select * into v_dog from public.dogs where id = p_dog and account_id = v_uid;
  if v_dog.id is null then raise exception 'That homework isn''t available.'; end if;
  select * into s from public.skills where id = p_skill and archived_at is null;
  if s.id is null then raise exception 'That homework isn''t available.'; end if;
  -- Locked drills can't be practised. Locking the row also stops a double tap counting twice.
  perform 1 from public.dog_skills where dog_id = v_dog.id and skill_id = s.id for update;
  if not found then raise exception 'Your trainer will unlock this.'; end if;
  if v_note is not null and length(v_note) > 2000 then raise exception 'Keep the note under 2,000 characters.'; end if;
  if v_video is not null and (v_video not like v_uid::text || '/%' or position('..' in v_video) > 0 or length(v_video) > 300
     or not exists (select 1 from storage.objects o where o.bucket_id = 'homework-videos' and o.name = v_video)) then
    raise exception 'Couldn''t attach that video. Please try again.';
  end if;
  if exists (select 1 from public.skill_practice where dog_id = v_dog.id and skill_id = s.id and practised_on = v_today) then
    raise exception 'Already practised today. Come back tomorrow.';
  end if;

  insert into public.skill_practice (dog_id, skill_id, practised_on, completed_by, note, video_path)
  values (v_dog.id, s.id, v_today, v_uid, v_note, v_video)
  returning id into v_id;
  select count(*) into v_days from public.skill_practice where dog_id = v_dog.id and skill_id = s.id;

  -- A note or a video goes to the trainers in the owner's chat, so they can reply there.
  if v_note is not null or v_video is not null then
    insert into public.conversations (account_id, last_message_at) values (v_uid, v_at) on conflict (account_id) do nothing;
    select id into v_conv from public.conversations where account_id = v_uid;
    insert into public.messages (conversation_id, sender_id, sender_is_staff, sender_name, body, attachment_path, attachment_type, attachment_name)
    values (v_conv, v_uid, false, null,
            left('Practice: ' || s.name || ' (' || v_dog.name || ')' || case when v_note is null then '' else E'\n\n' || v_note end, 5000),
            case when v_video is null then null else 'homework-videos/' || v_video end,
            case when v_video is null then null else 'video' end,
            case when v_video is null then null else left(coalesce(nullif(p_video_name, ''), 'Practice video.mp4'), 200) end)
    returning id into v_msg_id;
    update public.conversations
    set last_message_at = v_at, completed_at = null, completed_by = null, member_last_read_at = v_at, member_last_active_at = v_at
    where id = v_conv;
    update public.skill_practice set message_id = v_msg_id where id = v_id;

    select nullif(btrim(owner_name), '') into v_owner from public.profiles where id = v_uid;
    v_notices := public.nn_notice_trainers(
      left('🐾 Practice from ' || coalesce(v_owner, v_dog.name || '''s owner'), 120),
      left(v_dog.name || ': ' || s.name || '.'
           || case when v_video is not null then ' They sent a video.' else '' end
           || case when v_note is not null then ' "' || left(v_note, 140) || case when length(v_note) > 140 then '…' else '' end || '"' else '' end, 2000),
      '/conversation/' || v_conv::text
    );
  end if;

  return jsonb_build_object('id', v_id, 'days', v_days, 'date', v_today, 'messageId', v_msg_id, 'notices', to_jsonb(v_notices));
end;
$$;
revoke all on function public.nn_practise_skill(uuid, text, text, text, text) from public, anon;
grant execute on function public.nn_practise_skill(uuid, text, text, text, text) to authenticated;
