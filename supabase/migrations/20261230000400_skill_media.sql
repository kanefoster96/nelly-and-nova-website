-- Drill media (Kane, 30 Dec 2026): an optional video and optional photos on
-- each drill, edited by trainers.
--
-- Video: Bunny Stream, on Charlotte's own account (not set up yet). Each
-- drill stores the Bunny library ID and video ID. The app plays the
-- library's HLS stream (https://<cdn host>/<video id>/playlist.m3u8) with
-- expo-video, which is already in the build. The CDN host is one setting
-- (app_settings 'bunny_cdn_host'). video_url is an optional direct stream
-- URL (an .m3u8 or .mp4) that overrides both, for a video hosted elsewhere.
-- No Bunny keys are stored here: if Charlotte turns on token
-- authentication, URLs will need signing by the website (a later change).
--
-- Photos: storage paths in the public drill-media bucket (trainers upload).
--
-- Like the description, a drill's media is only readable by trainers, and
-- by an owner once the drill is unlocked for their dog: nn_skill_details.

alter table public.skills add column if not exists video_library_id text;
alter table public.skills add column if not exists video_id text;
alter table public.skills add column if not exists video_url text;
alter table public.skills add column if not exists photos text[] not null default '{}';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'skills_media_check') then
    alter table public.skills add constraint skills_media_check check (
      (video_library_id is null or video_library_id ~ '^[0-9]{1,12}$')
      and (video_id is null or video_id ~ '^[0-9a-fA-F-]{8,64}$')
      and (video_url is null or (video_url ~ '^https://' and char_length(video_url) <= 500))
      and cardinality(photos) <= 6
    );
  end if;
end $$;

create table if not exists public.app_settings (
  key text primary key,
  value text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon;
revoke insert, update, delete, truncate, references, trigger on public.app_settings from authenticated;
drop policy if exists "app_settings: read" on public.app_settings;
create policy "app_settings: read" on public.app_settings for select to authenticated using (true);

create or replace function public.nn_set_app_setting(p_key text, p_value text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v text := nullif(btrim(coalesce(p_value, '')), '');
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can change settings.'; end if;
  if p_key <> 'bunny_cdn_host' then raise exception 'That setting can''t be changed here.'; end if;
  if v is not null then
    v := lower(regexp_replace(regexp_replace(v, '^https?://', ''), '/.*$', ''));
    if v !~ '^[a-z0-9.-]{3,253}$' then raise exception 'That doesn''t look like a host name (e.g. vz-12345678-abc.b-cdn.net).'; end if;
  end if;
  insert into public.app_settings (key, value, updated_at, updated_by) values (p_key, v, now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
end;
$$;
revoke all on function public.nn_set_app_setting(text, text) from public, anon;
grant execute on function public.nn_set_app_setting(text, text) to authenticated;

create or replace function public.nn_save_skill_media(p_id text, p_library_id text, p_video_id text, p_video_url text, p_photos text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lib text := nullif(btrim(coalesce(p_library_id, '')), '');
  v_vid text := nullif(btrim(coalesce(p_video_id, '')), '');
  v_url text := nullif(btrim(coalesce(p_video_url, '')), '');
  v_photos text[] := array(select p from unnest(coalesce(p_photos, '{}')) with ordinality as t(p, n)
                           where nullif(btrim(p), '') is not null order by n);
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if v_lib is not null and v_lib !~ '^[0-9]{1,12}$' then raise exception 'The Bunny library ID is a number.'; end if;
  if v_vid is not null and v_vid !~ '^[0-9a-fA-F-]{8,64}$' then raise exception 'That doesn''t look like a Bunny video ID.'; end if;
  if (v_lib is null) <> (v_vid is null) then raise exception 'Add both the library ID and the video ID, or neither.'; end if;
  if v_url is not null and (v_url !~ '^https://' or char_length(v_url) > 500) then raise exception 'The video link must start with https://'; end if;
  if cardinality(v_photos) > 6 then raise exception 'Up to 6 photos.'; end if;
  if exists (select 1 from unnest(v_photos) p where p !~ '^skills/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' or position('..' in p) > 0) then
    raise exception 'Couldn''t attach that photo. Please try again.';
  end if;
  update public.skills
  set video_library_id = v_lib, video_id = v_vid, video_url = v_url, photos = v_photos, updated_at = now(), updated_by = auth.uid()
  where id = p_id;
  if not found then raise exception 'That drill isn''t in the library any more.'; end if;
end;
$$;
revoke all on function public.nn_save_skill_media(text, text, text, text, text[]) from public, anon;
grant execute on function public.nn_save_skill_media(text, text, text, text, text[]) to authenticated;

-- Replaces nn_skill_descriptions: description and media together.
drop function if exists public.nn_skill_descriptions(text[]);
create or replace function public.nn_skill_details(p_ids text[] default null)
returns table (id text, description text, video_library_id text, video_id text, video_url text, photos text[])
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.description, s.video_library_id, s.video_id, s.video_url, s.photos
  from public.skills s
  where (p_ids is null or s.id = any(p_ids))
    and (public.nn_is_admin()
         or exists (select 1 from public.dog_skills ds where ds.skill_id = s.id and public.owns_dog(ds.dog_id)));
$$;
revoke all on function public.nn_skill_details(text[]) from public, anon;
grant execute on function public.nn_skill_details(text[]) to authenticated;
