-- ============================================================================
-- Nelly & Nova: check-in videos are kept 90 days (applied 17 Dec 2026)
-- ============================================================================
-- An Online Training check-in can carry a video (in the private
-- homework-videos bucket, path in online_checkins.video_path). Kane's rule:
-- keep them 90 days, until storage becomes an issue. The daily cron
-- (app/api/cron/register-reminders, lib/online/checkin-cleanup.ts) deletes
-- older files with the service role (SQL can't delete from storage.objects),
-- then clears video_path and stamps video_removed_at here. The check-in
-- itself (ratings, note, week) and its chat message stay; the chat shows
-- "Video removed after 90 days". Additive and safe to run again.
-- ============================================================================

alter table public.online_checkins add column if not exists video_removed_at timestamptz;

-- The sweep looks for check-ins that still have a video, oldest first.
create index if not exists online_checkins_video_idx on public.online_checkins (created_at) where video_path is not null;
