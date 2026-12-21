/**
 * Customer emails that follow something happening, sent once each.
 * -----------------------------------------------------------------
 * Each one is a row in email_outbox (supabase/migrations/
 * 20261224000000_customer_email_outbox.sql) under a key naming the event,
 * so the same event can never queue two. Most rows are written by the
 * database itself, in the same transaction as the change (a dog registered,
 * a 1-1 booked or paid by bank, a cancellation, a trainer's answer to a
 * request). The forms (/book, /contact) and the holiday reminders queue
 * theirs here with enqueueEmail.
 *
 * sendQueuedEmails sends what's waiting: straight after the change
 * (app/api/sessions/push, the GoCardless webhook, the form routes) and from
 * the daily jobs, which also retry any that failed (up to six tries, and
 * never after the row's not_after, so nothing turns up once it's out of date).
 *
 * Server only: uses the service role client.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, type EmailMessage } from "./resend";
import {
  bankPaymentReceived,
  bookingConfirmation,
  contactReceived,
  dogRegistered,
  holidaySessionSkipped,
  holidayWeekBeforeReminder,
  oneToOneBooked,
  requestDecision,
  sessionCancelled,
} from "./templates";

export type OutboxKind =
  | "booking_received"
  | "contact_received"
  | "dog_registered"
  | "one_to_one_booked"
  | "bank_paid"
  | "session_cancelled"
  | "request_decision"
  | "holiday_week"
  | "holiday_skip";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Queue one email. Returns its id, or null when that key was already used (or it couldn't be queued). */
export async function enqueueEmail(
  admin: SupabaseClient,
  e: { key: string; kind: OutboxKind; accountId?: string | null; email?: string | null; payload: Record<string, unknown>; notAfter?: Date }
): Promise<string | null> {
  const { data, error } = await admin.rpc("nn_email_enqueue", {
    p_key: e.key,
    p_kind: e.kind,
    p_account: e.accountId ?? null,
    p_payload: e.payload,
    p_email: e.email ?? null,
    p_not_after: e.notAfter ? e.notAfter.toISOString() : null,
  });
  if (error) {
    console.error("enqueueEmail failed", e.kind, error.message);
    return null;
  }
  return (data as string | null) ?? null;
}

/** Has the email queued under this key gone? (For a form sent twice: say what happened the first time.) */
export async function emailSentFor(admin: SupabaseClient, key: string): Promise<boolean> {
  const { data } = await admin.from("email_outbox").select("sent_at").eq("dedupe_key", key).maybeSingle();
  return !!data?.sent_at;
}

type Claimed = { id: string; kind: OutboxKind; payload: Record<string, unknown>; email: string | null; owner_name: string | null; attempts: number };

/**
 * Send waiting emails. `ids`: only these rows; `user`: only rows this person
 * caused or is getting (what a signed in caller may set off). Neither: any
 * waiting row (the daily jobs and the webhook).
 */
export async function sendQueuedEmails(
  admin: SupabaseClient,
  scope: { ids?: string[]; user?: string; limit?: number } = {}
): Promise<{ sent: number; failed: number; sentIds: string[] }> {
  const { data, error } = await admin.rpc("nn_email_outbox_claim", {
    p_limit: scope.limit ?? 20,
    p_ids: scope.ids?.length ? scope.ids : null,
    p_user: scope.user ?? null,
  });
  if (error) {
    console.error("sendQueuedEmails: claim failed", error.message);
    return { sent: 0, failed: 0, sentIds: [] };
  }
  let sent = 0;
  let failed = 0;
  const sentIds: string[] = [];
  for (const row of (data ?? []) as Claimed[]) {
    const to = (row.email ?? "").trim();
    let msg: EmailMessage | null = null;
    try {
      msg = EMAIL_RE.test(to) ? renderQueued(row.kind, row.payload ?? {}, to, row.owner_name ?? undefined) : null;
    } catch (err) {
      console.error("sendQueuedEmails: render failed", row.kind, err);
    }
    if (!msg) {
      // Nothing sendable (no address on the account): stop trying.
      await admin.rpc("nn_email_outbox_done", { p_id: row.id, p_ok: false, p_error: "no address or bad payload" });
      await admin.from("email_outbox").update({ attempts: 99 }).eq("id", row.id);
      failed++;
      continue;
    }
    // Resend also refuses a repeat of the same key for a day; a new key per try lets a failed send be retried.
    const ok = await sendEmail({ ...msg, idempotencyKey: `nn-outbox-${row.id}-${row.attempts}` });
    await admin.rpc("nn_email_outbox_done", { p_id: row.id, p_ok: ok, p_error: ok ? null : "send failed" });
    if (ok) {
      sent++;
      sentIds.push(row.id);
    } else failed++;
  }
  return { sent, failed, sentIds };
}

// --- Rendering -------------------------------------------------------------------

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** "2027-01-04" → "Monday 4 January". */
export function longDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

/** "2027-01-04" → "4 Jan". */
function shortDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** "12:00" → "12pm", "13:30" → "1:30pm". */
export function clock(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m[2] === "00" ? `${h12}${suffix}` : `${h12}:${m[2]}${suffix}`;
}

/** "12:00" + 60 → "12pm to 1pm". */
function timeRange(hhmm: string, minutes: number | null): string {
  if (!hhmm) return "";
  if (!minutes) return clock(hhmm);
  const [h, m] = hhmm.split(":").map(Number);
  const end = h * 60 + m + minutes;
  const endText = `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
  return `${clock(hhmm)} to ${clock(endText)}`;
}

const pounds = (pence: number | null) => (pence == null ? "" : `£${(pence / 100).toFixed(pence % 100 === 0 ? 0 : 2)}`);
const dayPlural = (day: string) => (day ? `${day.charAt(0).toUpperCase()}${day.slice(1)}s` : "");

/** What the owner asked for, in their words. */
export function requestWhat(p: Record<string, unknown>, dog: string): string {
  const req = longDate(str(p.requestedDate));
  const from = longDate(str(p.fromDate));
  const every = str(p.cadence) === "alternating" ? " every other week" : "";
  switch (str(p.kind)) {
    case "replacement":
      return `a replacement day for ${dog}'s session on ${from}`;
    case "one_off":
      return str(p.service) === "one_to_one" ? `a 1-1 on ${req}` : `an extra Full Day on ${req}`;
    case "add_regular":
      return `a regular Full Day on ${dayPlural(str(p.requestedDay))}${every}`;
    case "switch_week":
      return `moving ${dog}'s session on ${from} to ${req}`;
    case "switch_permanent":
      return `moving ${dog}'s regular day to ${dayPlural(str(p.requestedDay))}`;
    default:
      return "your request";
  }
}

export function renderQueued(kind: OutboxKind, p: Record<string, unknown>, email: string, ownerName?: string): EmailMessage | null {
  const dog = str(p.dog) || "your dog";
  switch (kind) {
    case "booking_received":
      return bookingConfirmation({
        firstName: str(p.firstName),
        email,
        dogName: str(p.dogName) || "your dog",
        service: str(p.service),
        serviceLabel: str(p.serviceLabel),
      });
    case "contact_received":
      return contactReceived({ name: str(p.name), email, message: str(p.message) });
    case "dog_registered":
      return dogRegistered({ ownerName, email, dogName: dog });
    case "one_to_one_booked": {
      const pence = num(p.amountPence);
      return oneToOneBooked({
        ownerName,
        email,
        dogName: dog,
        dateLabel: longDate(str(p.date)),
        timeLabel: timeRange(str(p.time), num(p.durationMin) ?? 60),
        priceLabel: pounds(pence),
        paid: str(p.paymentStatus) === "paid",
      });
    }
    case "bank_paid":
      return bankPaymentReceived({
        ownerName,
        email,
        dogName: dog,
        sessionLabel: str(p.kind) === "one_to_one" ? "1-1" : "session",
        dateLabel: longDate(str(p.date)),
        timeLabel: str(p.time) ? clock(str(p.time)) : undefined,
        amountLabel: pounds(num(p.amountPence)) || "your payment",
      });
    case "session_cancelled": {
      const dates = (Array.isArray(p.dates) ? p.dates : []).filter((x): x is string => typeof x === "string");
      const count = num(p.count) ?? dates.length;
      if (!dates.length) return null;
      const whenLabel =
        dates.length === 1 ? `session on ${longDate(dates[0])}` : `${count} sessions, ${shortDate(dates[0])} to ${shortDate(dates[dates.length - 1])}`;
      return sessionCancelled({ ownerName, email, dogName: dog, whenLabel, count, byOwner: p.byOwner === true });
    }
    case "request_decision": {
      const decision = str(p.decision);
      if (decision !== "confirmed" && decision !== "declined" && decision !== "offered") return null;
      const confirmedDate = str(p.confirmedDate) || str(p.requestedDate);
      const confirmedDay = str(p.confirmedDay) || str(p.requestedDay);
      const regular = str(p.kind) === "add_regular" || str(p.kind) === "switch_permanent";
      const offered = (Array.isArray(p.offeredDates) ? p.offeredDates : []).filter((x): x is string => typeof x === "string").map(longDate);
      return requestDecision({
        ownerName,
        email,
        dogName: dog,
        decision,
        whatLabel: requestWhat(p, dog),
        whenLabel: regular ? dayPlural(confirmedDay) : confirmedDate ? longDate(confirmedDate) : undefined,
        offeredLabels: offered,
        note: str(p.note),
        payInApp: str(p.kind) === "one_off" && str(p.service) === "one_to_one",
      });
    }
    case "holiday_week":
      return holidayWeekBeforeReminder({ ownerName, email, rangeLabel: str(p.rangeLabel) });
    case "holiday_skip":
      return holidaySessionSkipped({ ownerName, email, dogName: dog, dateLabel: longDate(str(p.date)) });
    default:
      return null;
  }
}

/**
 * For the forms: queue one email under `key` and send it now. Returns whether
 * it went. A key already queued (the same form sent twice) isn't sent again;
 * it reports whether the first one went. Without the database it just sends.
 */
export async function sendOnce(
  e: { key: string; kind: OutboxKind; email: string; payload: Record<string, unknown> },
  fallback: () => EmailMessage
): Promise<boolean> {
  if (!adminConfigured()) return sendEmail(fallback());
  const admin = createAdminClient();
  const id = await enqueueEmail(admin, e);
  if (!id) return emailSentFor(admin, e.key);
  const r = await sendQueuedEmails(admin, { ids: [id] });
  return r.sent > 0;
}
