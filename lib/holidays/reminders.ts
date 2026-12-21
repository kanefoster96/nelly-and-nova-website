/**
 * The two scheduled holiday reminders, run by the evening job
 * (app/api/cron/evening). Closures come from config/site.ts
 * (holidays.scheduled.periods), the list the /holidays page shows.
 *
 *  - A week before a closure starts (5 to 7 days out, so a missed run
 *    catches up): holidayWeekBeforeReminder to every owner with a regular
 *    session during it. Once per owner per closure.
 *  - The evening before a dog's first session inside the closure:
 *    holidaySessionSkipped to their owner. Once per dog per closure.
 *
 * Both are queued in email_outbox under a key naming the closure and the
 * owner or dog, so running the job twice, or on two evenings, never sends
 * a reminder twice. The immediate "we're closed" notice is still sent by
 * the trainer from /api/holidays/notice.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { holidays } from "@/config/site";
import { enqueueEmail } from "@/lib/email/outbox";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in London, "YYYY-MM-DD". */
export function londonToday(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** "2027-03-02".."2027-03-09" → "2 to 9 March 2027"; across months "30 March to 2 April 2027". */
export function closureRangeLabel(start: string, end: string): string {
  const f = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  if (start === end) return f(start, { day: "numeric", month: "long", year: "numeric" });
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const sameMonth = sameYear && start.slice(5, 7) === end.slice(5, 7);
  const from = sameMonth ? f(start, { day: "numeric" }) : f(start, sameYear ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" });
  return `${from} to ${f(end, { day: "numeric", month: "long", year: "numeric" })}`;
}

type Row = { account_id: string; dog_id: string; dog_name: string | null; first_date: string };

export async function queueHolidayReminders(
  admin: SupabaseClient,
  periods: { start: string; end: string }[] = holidays.scheduled.periods,
  today = londonToday()
): Promise<{ week: number; skip: number }> {
  let week = 0;
  let skip = 0;
  const tomorrow = addDays(today, 1);
  for (const p of periods) {
    // Still to come: a dog's first missed session can fall after the closure's first day.
    if (!ISO.test(p.start) || !ISO.test(p.end) || p.end < p.start || p.end < tomorrow) continue;
    const toStart = daysBetween(today, p.start);
    if (toStart > 7) continue;
    const { data, error } = await admin.rpc("nn_holiday_sessions", { p_start: p.start, p_end: p.end });
    if (error) {
      console.error("holiday reminders: lookup failed", error.message);
      continue;
    }
    const rows = (data ?? []) as Row[];
    const closes = new Date(`${p.start}T00:00:00Z`);

    if (toStart >= 5) {
      const rangeLabel = closureRangeLabel(p.start, p.end);
      for (const account of new Set(rows.map((r) => r.account_id))) {
        const id = await enqueueEmail(admin, {
          key: `holiday-week:${p.start}:${account}`,
          kind: "holiday_week",
          accountId: account,
          payload: { rangeLabel, start: p.start, end: p.end },
          notAfter: closes,
        });
        if (id) week++;
      }
    }

    for (const r of rows) {
      if (r.first_date !== tomorrow) continue;
      const id = await enqueueEmail(admin, {
        key: `holiday-skip:${p.start}:${r.dog_id}`,
        kind: "holiday_skip",
        accountId: r.account_id,
        payload: { dog: r.dog_name ?? "", date: r.first_date },
        notAfter: new Date(`${r.first_date}T00:00:00Z`),
      });
      if (id) skip++;
    }
  }
  return { week, skip };
}
