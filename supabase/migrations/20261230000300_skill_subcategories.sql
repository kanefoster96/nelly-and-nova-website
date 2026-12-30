-- Subcategories inside each pillar (Kane, 30 Dec 2026).
--
-- Each pillar holds subcategories (skill_groups), e.g. Engagement > Marker
-- words. A drill links to one or more subcategories (skill_group_items),
-- possibly in different pillars, but it stays ONE drill with one state per
-- dog (dog_skills), so completing it anywhere completes it everywhere.
--   subcategory bar = its linked drills, not archived
--   pillar bar      = DISTINCT drills across the pillar's subcategories
-- A drill's pillars come from its subcategories; skills.pillar is kept
-- filled (its first subcategory's pillar) only for app versions already
-- installed. No levels: skills.level is no longer used.
--
-- Locked rule: a drill can't go back to Locked. The only undo is taking a
-- change off a card while it's still a draft (report_card_skill_changes is
-- writable only on drafts). nn_set_dog_skill no longer offers 'locked', and
-- a guard stops anything else deleting a dog's drill state.
--
-- "What changed today" now works its before and after counts out from the
-- history (dog_skill_events) and the current links, so the stored pillar
-- counts are dropped (the table is empty).

-- 1. Subcategories and links ----------------------------------------------

create table if not exists public.skill_groups (
  id text primary key default ('grp_' || replace(gen_random_uuid()::text, '-', '')),
  pillar text not null check (pillar in ('engagement', 'skills', 'mindset')),
  name text not null check (char_length(name) between 1 and 60),
  sort_order int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
create index if not exists skill_groups_pillar_idx on public.skill_groups (pillar, sort_order) where archived_at is null;

create table if not exists public.skill_group_items (
  group_id text not null references public.skill_groups(id) on delete cascade,
  skill_id text not null references public.skills(id) on delete cascade,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  primary key (group_id, skill_id)
);
create index if not exists skill_group_items_skill_idx on public.skill_group_items (skill_id);

alter table public.skill_groups enable row level security;
alter table public.skill_group_items enable row level security;
revoke all on public.skill_groups, public.skill_group_items from anon;
revoke insert, update, delete, truncate, references, trigger on public.skill_groups, public.skill_group_items from authenticated;
drop policy if exists "skill_groups: read all" on public.skill_groups;
create policy "skill_groups: read all" on public.skill_groups for select to authenticated using (true);
drop policy if exists "skill_group_items: read all" on public.skill_group_items;
create policy "skill_group_items: read all" on public.skill_group_items for select to authenticated using (true);

-- 2. Kane's 13 subcategories ----------------------------------------------

insert into public.skill_groups (id, pillar, name, sort_order) values
  ('eng-marker-words', 'engagement', 'Marker words', 0),
  ('eng-food-and-rewards', 'engagement', 'Food and rewards', 1),
  ('eng-attention-and-redirects', 'engagement', 'Attention and redirects', 2),
  ('eng-play', 'engagement', 'Play', 3),
  ('sk-lead-communication', 'skills', 'Lead communication', 0),
  ('sk-heel-foundations', 'skills', 'Heel foundations', 1),
  ('sk-advanced-heelwork', 'skills', 'Advanced heelwork', 2),
  ('sk-positions-and-movement', 'skills', 'Positions and movement', 3),
  ('sk-stays-and-impulse-control', 'skills', 'Stays and impulse control', 4),
  ('mind-triggers-and-reactivity', 'mindset', 'Triggers and reactivity', 0),
  ('mind-calm-and-confidence', 'mindset', 'Calm and confidence', 1),
  ('mind-boundaries-and-space', 'mindset', 'Boundaries and space', 2),
  ('mind-equipment', 'mindset', 'Equipment', 3)
on conflict (id) do nothing;

insert into public.skill_group_items (group_id, skill_id, sort_order)
select v.g, v.s, v.o from (values
  ('eng-marker-words', 'eng-yes-marker-charging', 0),
  ('eng-marker-words', 'eng-good-marker', 1),
  ('eng-marker-words', 'eng-get-it-marker', 2),
  ('eng-food-and-rewards', 'eng-food-engagement', 0),
  ('eng-food-and-rewards', 'eng-reward-placement', 1),
  ('eng-food-and-rewards', 'eng-rewards-out-of-sight', 2),
  ('eng-food-and-rewards', 'sk-delayed-rewards', 3),
  ('eng-attention-and-redirects', 'eng-redirect-to-handler', 0),
  ('eng-attention-and-redirects', 'eng-independent-redirects', 1),
  ('eng-attention-and-redirects', 'eng-redirect-around-food', 2),
  ('eng-attention-and-redirects', 'eng-recall-to-heel', 3),
  ('eng-attention-and-redirects', 'eng-prolonged-engagement', 4),
  ('eng-play', 'eng-structured-play', 0),
  ('eng-play', 'eng-play-rules', 1),
  ('eng-play', 'eng-switch', 2),
  ('eng-play', 'eng-get-it-with-toys', 3),
  ('eng-play', 'eng-retrieve-rather-than-stalk', 4),
  ('sk-lead-communication', 'eng-redirect-to-handler', 0),
  ('sk-lead-communication', 'sk-lead-pressure-sit', 1),
  ('sk-lead-communication', 'sk-lead-pressure-down', 2),
  ('sk-lead-communication', 'sk-lead-pressure-forward', 3),
  ('sk-lead-communication', 'sk-lead-pressure-backwards', 4),
  ('sk-lead-communication', 'sk-lead-pressure-crate', 5),
  ('sk-lead-communication', 'sk-loose-lead-walking-vs-heel', 6),
  ('sk-heel-foundations', 'sk-establishing-heel', 0),
  ('sk-heel-foundations', 'sk-loose-lead-walking-vs-heel', 1),
  ('sk-heel-foundations', 'sk-building-heel-duration', 2),
  ('sk-heel-foundations', 'sk-standing-in-heel', 3),
  ('sk-heel-foundations', 'sk-heel-stops', 4),
  ('sk-heel-foundations', 'sk-left-pivots', 5),
  ('sk-heel-foundations', 'eng-recall-to-heel', 6),
  ('sk-advanced-heelwork', 'sk-changing-pace-in-heel', 0),
  ('sk-advanced-heelwork', 'sk-heel-circles', 1),
  ('sk-advanced-heelwork', 'sk-walking-backwards-in-heel', 2),
  ('sk-advanced-heelwork', 'sk-contact-heel', 3),
  ('sk-advanced-heelwork', 'sk-hunting-at-heel', 4),
  ('sk-advanced-heelwork', 'sk-heel-accountability-preparation', 5),
  ('sk-positions-and-movement', 'sk-sit-to-stand-transitions', 0),
  ('sk-positions-and-movement', 'sk-back-command', 1),
  ('sk-positions-and-movement', 'sk-closed-fist-luring', 2),
  ('sk-stays-and-impulse-control', 'sk-implied-stays', 0),
  ('sk-stays-and-impulse-control', 'sk-sit-stay-with-food', 1),
  ('sk-stays-and-impulse-control', 'sk-down-stays', 2),
  ('sk-stays-and-impulse-control', 'sk-delayed-rewards', 3),
  ('mind-triggers-and-reactivity', 'mind-threshold-training', 0),
  ('mind-triggers-and-reactivity', 'mind-calm-exposure', 1),
  ('mind-triggers-and-reactivity', 'mind-bucket-exercise', 2),
  ('mind-triggers-and-reactivity', 'mind-interrupting-lunging-and-barking', 3),
  ('mind-triggers-and-reactivity', 'mind-disengagement-from-triggers', 4),
  ('mind-triggers-and-reactivity', 'mind-delayed-engagement-around-distractions', 5),
  ('mind-triggers-and-reactivity', 'eng-independent-redirects', 6),
  ('mind-calm-and-confidence', 'mind-building-confidence', 0),
  ('mind-calm-and-confidence', 'mind-calm-sandwich', 1),
  ('mind-calm-and-confidence', 'mind-crate-work', 2),
  ('mind-calm-and-confidence', 'mind-immobilisation-and-outs', 3),
  ('mind-calm-and-confidence', 'sk-lead-pressure-crate', 4),
  ('mind-boundaries-and-space', 'mind-boundary-training', 0),
  ('mind-boundaries-and-space', 'mind-spatial-pressure', 1),
  ('mind-equipment', 'mind-prong-collar-conditioning', 0),
  ('mind-equipment', 'mind-slip-lead-reintroduction', 1)
) as v(g, s, o)
on conflict (group_id, skill_id) do nothing;

-- 3. The history without stored counts -------------------------------------

alter table public.dog_skill_events drop column if exists pillar;
alter table public.dog_skill_events drop column if exists pillar_done_before;
alter table public.dog_skill_events drop column if exists pillar_done_after;
alter table public.dog_skill_events drop column if exists pillar_total;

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
begin
  if v_from = v_to then return null; end if;
  -- A dog or drill being deleted takes its rows with it: nothing to log.
  if not exists (select 1 from public.dogs where id = v_dog) then return null; end if;
  if not exists (select 1 from public.skills where id = v_skill) then return null; end if;
  insert into public.dog_skill_events (dog_id, skill_id, report_card_id, from_status, to_status, reason, created_by)
  values (v_dog, v_skill, v_card, v_from, v_to, left(v_reason, 300), auth.uid());
  return null;
end;
$$;

-- 4. Locked rule -----------------------------------------------------------

-- Nothing locks a drill again (deleting a dog or a drill still clears it).
create or replace function public.nn_dog_skill_no_relock()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from public.dogs where id = old.dog_id)
     and exists (select 1 from public.skills where id = old.skill_id) then
    raise exception 'A drill can''t go back to Locked.';
  end if;
  return old;
end;
$$;
drop trigger if exists dog_skills_no_relock on public.dog_skills;
create trigger dog_skills_no_relock before delete on public.dog_skills
  for each row execute function public.nn_dog_skill_no_relock();

drop function if exists public.nn_set_dog_skill(uuid, text, text, text);
create or replace function public.nn_set_dog_skill(p_dog uuid, p_skill text, p_status text, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can change skills.'; end if;
  if p_status is null or p_status not in ('in_training', 'complete') then raise exception 'Pick In training or Complete.'; end if;
  if not exists (select 1 from public.dogs where id = p_dog) then raise exception 'That dog isn''t here any more.'; end if;
  if not exists (select 1 from public.skills where id = p_skill and archived_at is null) then raise exception 'That drill isn''t in the library any more.'; end if;
  perform set_config('nn.skill_reason', coalesce(left(btrim(p_reason), 300), ''), true);
  insert into public.dog_skills (dog_id, skill_id, status, marked_by) values (p_dog, p_skill, p_status, auth.uid())
  on conflict (dog_id, skill_id) do update set status = excluded.status
    where public.dog_skills.status is distinct from excluded.status;
  perform set_config('nn.skill_reason', '', true);
  return p_status;
end;
$$;
revoke all on function public.nn_set_dog_skill(uuid, text, text, text) from public, anon;
grant execute on function public.nn_set_dog_skill(uuid, text, text, text) to authenticated;

-- 5. A card's first assessment, and homework added after it's sent ----------

alter table public.report_cards add column if not exists skills_baseline boolean not null default false;

-- Homework added to a card that's already been sent unlocks too.
create or replace function public.nn_report_item_unlock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dog uuid;
begin
  select dog_id into v_dog from public.report_cards
  where id = new.report_card_id and status = 'published' and skills_applied_at is not null;
  if v_dog is null or not exists (select 1 from public.skills where id = new.drill_ref) then return null; end if;
  perform set_config('nn.skill_card', new.report_card_id::text, true);
  insert into public.dog_skills (dog_id, skill_id, status, marked_by)
  values (v_dog, new.drill_ref, 'in_training', auth.uid())
  on conflict (dog_id, skill_id) do nothing;
  perform set_config('nn.skill_card', '', true);
  return null;
end;
$$;
drop trigger if exists report_card_items_unlock on public.report_card_items;
create trigger report_card_items_unlock after insert on public.report_card_items
  for each row when (new.drill_ref is not null) execute function public.nn_report_item_unlock();

-- 6. Trainers: drills -------------------------------------------------------

drop function if exists public.nn_save_skill(text, text, text, text);
-- p_groups: the subcategories the drill sits in (at least one).
create or replace function public.nn_save_skill(p_id text, p_name text, p_description text, p_groups text[])
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_groups text[] := array(select distinct unnest(coalesce(p_groups, '{}')));
  v_pillar text;
  v_id text;
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if char_length(v_name) < 2 then raise exception 'Give the drill a name.'; end if;
  if char_length(v_name) > 80 then raise exception 'Keep the name under 80 characters.'; end if;
  if char_length(v_desc) < 2 then raise exception 'Add how to do it.'; end if;
  if char_length(v_desc) > 600 then raise exception 'Keep how to do it under 600 characters.'; end if;
  if cardinality(v_groups) = 0 then raise exception 'Pick at least one subcategory.'; end if;
  if (select count(*) from public.skill_groups where id = any(v_groups) and archived_at is null) <> cardinality(v_groups) then
    raise exception 'One of those subcategories isn''t there any more.';
  end if;
  if exists (select 1 from public.skills where lower(name) = lower(v_name) and archived_at is null and id is distinct from p_id) then
    raise exception 'There''s already a drill called that.';
  end if;
  select g.pillar into v_pillar from public.skill_groups g where g.id = any(v_groups) order by g.pillar = 'engagement' desc, g.pillar = 'skills' desc, g.sort_order limit 1;

  if p_id is null then
    insert into public.skills (pillar, name, description, level, sort_order, new_until, updated_by)
    values (v_pillar, v_name, v_desc, 1, coalesce((select max(sort_order) + 1 from public.skills), 0), now() + interval '30 days', auth.uid())
    returning id into v_id;
  else
    update public.skills set name = v_name, description = v_desc, pillar = v_pillar, updated_at = now(), updated_by = auth.uid()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'That drill isn''t in the library any more.'; end if;
  end if;

  delete from public.skill_group_items i using public.skill_groups g
  where i.skill_id = v_id and g.id = i.group_id and g.archived_at is null and not (i.group_id = any(v_groups));
  insert into public.skill_group_items (group_id, skill_id, sort_order)
  select g, v_id, coalesce((select max(sort_order) + 1 from public.skill_group_items where group_id = g), 0)
  from unnest(v_groups) as g
  on conflict (group_id, skill_id) do nothing;
  return v_id;
end;
$$;
revoke all on function public.nn_save_skill(text, text, text, text[]) from public, anon;
grant execute on function public.nn_save_skill(text, text, text, text[]) to authenticated;

create or replace function public.nn_archive_skill(p_id text, p_archive boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if p_archive is false then
    if exists (select 1 from public.skills a join public.skills b on lower(a.name) = lower(b.name) and a.id <> b.id
               where a.id = p_id and b.archived_at is null) then
      raise exception 'There''s already a drill called that. Rename one first.';
    end if;
    if not exists (select 1 from public.skill_group_items i join public.skill_groups g on g.id = i.group_id
                   where i.skill_id = p_id and g.archived_at is null) then
      raise exception 'Put it in a subcategory first.';
    end if;
  end if;
  update public.skills
  set archived_at = case when p_archive then coalesce(archived_at, now()) else null end, updated_at = now(), updated_by = auth.uid()
  where id = p_id;
  if not found then raise exception 'That drill isn''t in the library any more.'; end if;
end;
$$;

-- Link or unlink a drill and a subcategory. Unlinking its last one is refused.
create or replace function public.nn_link_skill(p_skill text, p_group text, p_link boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if not exists (select 1 from public.skills where id = p_skill) then raise exception 'That drill isn''t in the library any more.'; end if;
  if not exists (select 1 from public.skill_groups where id = p_group and archived_at is null) then raise exception 'That subcategory isn''t there any more.'; end if;
  perform 1 from public.skills where id = p_skill for update;
  if p_link then
    insert into public.skill_group_items (group_id, skill_id, sort_order)
    values (p_group, p_skill, coalesce((select max(sort_order) + 1 from public.skill_group_items where group_id = p_group), 0))
    on conflict (group_id, skill_id) do nothing;
  else
    if not exists (select 1 from public.skill_group_items i join public.skill_groups g on g.id = i.group_id
                   where i.skill_id = p_skill and i.group_id <> p_group and g.archived_at is null) then
      raise exception 'A drill needs at least one subcategory. Move it instead.';
    end if;
    delete from public.skill_group_items where skill_id = p_skill and group_id = p_group;
  end if;
end;
$$;
revoke all on function public.nn_link_skill(text, text, boolean) from public, anon;
grant execute on function public.nn_link_skill(text, text, boolean) to authenticated;

-- Move a drill from one subcategory to another (keeps any other links).
create or replace function public.nn_move_skill(p_skill text, p_from text, p_to text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if p_from = p_to then return; end if;
  if not exists (select 1 from public.skill_groups where id = p_to and archived_at is null) then raise exception 'That subcategory isn''t there any more.'; end if;
  if not exists (select 1 from public.skill_group_items where skill_id = p_skill and group_id = p_from) then raise exception 'That drill isn''t in that subcategory any more.'; end if;
  insert into public.skill_group_items (group_id, skill_id, sort_order)
  values (p_to, p_skill, coalesce((select max(sort_order) + 1 from public.skill_group_items where group_id = p_to), 0))
  on conflict (group_id, skill_id) do nothing;
  delete from public.skill_group_items where skill_id = p_skill and group_id = p_from;
end;
$$;
revoke all on function public.nn_move_skill(text, text, text) from public, anon;
grant execute on function public.nn_move_skill(text, text, text) to authenticated;

-- 7. Trainers: subcategories ------------------------------------------------

create or replace function public.nn_save_skill_group(p_id text, p_pillar text, p_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id text;
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if p_pillar is null or p_pillar not in ('engagement', 'skills', 'mindset') then raise exception 'Pick Engagement, Skills or Mindset.'; end if;
  if char_length(v_name) < 2 then raise exception 'Give the subcategory a name.'; end if;
  if char_length(v_name) > 60 then raise exception 'Keep the name under 60 characters.'; end if;
  if exists (select 1 from public.skill_groups where pillar = p_pillar and lower(name) = lower(v_name) and archived_at is null and id is distinct from p_id) then
    raise exception 'There''s already a subcategory called that.';
  end if;
  if p_id is null then
    insert into public.skill_groups (pillar, name, sort_order, updated_by)
    values (p_pillar, v_name, coalesce((select max(sort_order) + 1 from public.skill_groups where pillar = p_pillar), 0), auth.uid())
    returning id into v_id;
  else
    update public.skill_groups set name = v_name, pillar = p_pillar, updated_at = now(), updated_by = auth.uid()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'That subcategory isn''t there any more.'; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.nn_save_skill_group(text, text, text) from public, anon;
grant execute on function public.nn_save_skill_group(text, text, text) to authenticated;

-- Archiving is refused while it holds drills found nowhere else.
create or replace function public.nn_archive_skill_group(p_id text, p_archive boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_g public.skill_groups;
  v_only text;
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  select * into v_g from public.skill_groups where id = p_id for update;
  if v_g.id is null then raise exception 'That subcategory isn''t there any more.'; end if;
  if p_archive then
    select string_agg(s.name, ', ' order by i.sort_order) into v_only
    from public.skill_group_items i join public.skills s on s.id = i.skill_id
    where i.group_id = p_id and s.archived_at is null
      and not exists (select 1 from public.skill_group_items o join public.skill_groups g on g.id = o.group_id
                      where o.skill_id = i.skill_id and o.group_id <> p_id and g.archived_at is null);
    if v_only is not null then raise exception 'Move or archive these drills first: %', v_only; end if;
    update public.skill_groups set archived_at = coalesce(archived_at, now()), updated_at = now(), updated_by = auth.uid() where id = p_id;
  else
    if exists (select 1 from public.skill_groups where pillar = v_g.pillar and lower(name) = lower(v_g.name) and archived_at is null and id <> p_id) then
      raise exception 'There''s already a subcategory called that. Rename one first.';
    end if;
    update public.skill_groups set archived_at = null, updated_at = now(), updated_by = auth.uid() where id = p_id;
  end if;
end;
$$;
revoke all on function public.nn_archive_skill_group(text, boolean) from public, anon;
grant execute on function public.nn_archive_skill_group(text, boolean) to authenticated;

-- Split: a new subcategory right after this one, taking the drills picked.
create or replace function public.nn_split_skill_group(p_id text, p_name text, p_skills text[])
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_g public.skill_groups;
  v_new text;
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  select * into v_g from public.skill_groups where id = p_id and archived_at is null for update;
  if v_g.id is null then raise exception 'That subcategory isn''t there any more.'; end if;
  if cardinality(coalesce(p_skills, '{}')) = 0 then raise exception 'Pick the drills to move into the new subcategory.'; end if;
  if (select count(*) from public.skill_group_items where group_id = p_id and skill_id = any(p_skills)) <> cardinality(array(select distinct unnest(p_skills))) then
    raise exception 'Some of those drills aren''t in this subcategory any more.';
  end if;
  update public.skill_groups set sort_order = sort_order + 1 where pillar = v_g.pillar and sort_order > v_g.sort_order;
  v_new := public.nn_save_skill_group(null, v_g.pillar, p_name);
  update public.skill_groups set sort_order = v_g.sort_order + 1 where id = v_new;
  update public.skill_group_items set group_id = v_new where group_id = p_id and skill_id = any(p_skills);
  return v_new;
end;
$$;
revoke all on function public.nn_split_skill_group(text, text, text[]) from public, anon;
grant execute on function public.nn_split_skill_group(text, text, text[]) to authenticated;

-- The order of a subcategory's drills, or of a pillar's subcategories.
create or replace function public.nn_order_skills(p_group text, p_ids text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if p_group is null then
    update public.skill_groups g set sort_order = o.n - 1 from unnest(p_ids) with ordinality as o(id, n) where g.id = o.id;
  else
    update public.skill_group_items i set sort_order = o.n - 1 from unnest(p_ids) with ordinality as o(id, n)
    where i.group_id = p_group and i.skill_id = o.id;
  end if;
end;
$$;
revoke all on function public.nn_order_skills(text, text[]) from public, anon;
grant execute on function public.nn_order_skills(text, text[]) to authenticated;

-- 8. Locked drills keep their "how to do it" private ------------------------

-- Owners see a locked drill's name only. The description comes through
-- nn_skill_descriptions: every drill for trainers, and for an owner only
-- drills unlocked for one of their dogs.
revoke select on public.skills from authenticated;
grant select (id, pillar, name, level, sort_order, created_at, new_until, archived_at, updated_at) on public.skills to authenticated;

create or replace function public.nn_skill_descriptions(p_ids text[] default null)
returns table (id text, description text)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.description
  from public.skills s
  where (p_ids is null or s.id = any(p_ids))
    and (public.nn_is_admin()
         or exists (select 1 from public.dog_skills ds where ds.skill_id = s.id and public.owns_dog(ds.dog_id)));
$$;
revoke all on function public.nn_skill_descriptions(text[]) from public, anon;
grant execute on function public.nn_skill_descriptions(text[]) to authenticated;
