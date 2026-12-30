import type { SupabaseClient } from "@supabase/supabase-js";
import { HOMEWORK_VIDEO_BUCKET } from "@/lib/homework/cleanup";

/**
 * Online Training check-in videos are kept 90 days (Kane, 17 Dec 2026; raise
 * it or lower it here if storage needs change). The daily cron
 * (app/api/cron/register-reminders) deletes older files from the private
 * homework-videos bucket with the service role, then clears the check-in's
 * video_path and stamps video_removed_at, keeping the ratings, note and
 * week. The chat message that carried the video stays and shows "Video
 * removed after 90 days". See
 * supabase/migrations/20261217020000_checkin_video_retention.sql.
 */
export const CHECKIN_VIDEO_KEEP_DAYS = 90;

export async function sweepOldCheckinVideos(admin: SupabaseClient, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - CHECKIN_VIDEO_KEEP_DAYS * 86_400_000);
  let removed = 0;
  // A few rounds of up to 500, so a big backlog clears over a couple of days without timing out.
  for (let round = 0; round < 4; round++) {
    const { data, error } = await admin
      .from("online_checkins")
      .select("id, video_path")
      .not("video_path", "is", null)
      .lt("created_at", cutoff.toISOString())
      .order("created_at")
      .limit(500);
    if (error) {
      console.error("sweepOldCheckinVideos: listing failed", error.message);
      break;
    }
    const rows = ((data ?? []) as { id: string; video_path: string }[]).filter(
      (r) => r.video_path.length <= 300 && !r.video_path.includes("..")
    );
    if (rows.length === 0) break;
    const { error: removeError } = await admin.storage.from(HOMEWORK_VIDEO_BUCKET).remove(rows.map((r) => r.video_path));
    if (removeError) {
      console.error("sweepOldCheckinVideos: storage remove failed", removeError.message);
      break;
    }
    const { error: updateError } = await admin
      .from("online_checkins")
      .update({ video_path: null, video_removed_at: now.toISOString() })
      .in("id", rows.map((r) => r.id));
    if (updateError) {
      console.error("sweepOldCheckinVideos: clearing paths failed", updateError.message);
      break;
    }
    removed += rows.length;
    if (rows.length < 500) break;
  }
  return removed;
}

/**
 * Practice videos an owner sends with a skills drill (skill_practice, the
 * same private bucket) are kept the same 90 days, then removed the same way:
 * the practice day, its note and the chat message stay.
 */
export async function sweepOldPracticeVideos(admin: SupabaseClient, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - CHECKIN_VIDEO_KEEP_DAYS * 86_400_000);
  let removed = 0;
  for (let round = 0; round < 4; round++) {
    const { data, error } = await admin
      .from("skill_practice")
      .select("id, video_path")
      .not("video_path", "is", null)
      .lt("created_at", cutoff.toISOString())
      .order("created_at")
      .limit(500);
    if (error) {
      console.error("sweepOldPracticeVideos: listing failed", error.message);
      break;
    }
    const rows = ((data ?? []) as { id: string; video_path: string }[]).filter((r) => r.video_path.length <= 300 && !r.video_path.includes(".."));
    if (rows.length === 0) break;
    const { error: removeError } = await admin.storage.from(HOMEWORK_VIDEO_BUCKET).remove(rows.map((r) => r.video_path));
    if (removeError) {
      console.error("sweepOldPracticeVideos: storage remove failed", removeError.message);
      break;
    }
    const { error: updateError } = await admin
      .from("skill_practice")
      .update({ video_path: null, video_removed_at: now.toISOString() })
      .in("id", rows.map((r) => r.id));
    if (updateError) {
      console.error("sweepOldPracticeVideos: clearing paths failed", updateError.message);
      break;
    }
    removed += rows.length;
    if (rows.length < 500) break;
  }
  return removed;
}
