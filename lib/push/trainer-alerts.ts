import { notifyTrainers, type NotificationMessage } from "@/lib/notifications/send";
import { pushToAccounts } from "@/lib/push/send";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";

/**
 * Alerts for the trainers (every profiles.role = 'admin') about something
 * that happened on the website or in an owner's app: a meet & greet form, a
 * contact message, a chat message. Most other trainer alerts are written by
 * the database with the change itself (nn_notice_trainers) and pushed by
 * lib/sessions/push.ts.
 *
 * `key` names the event ("enquiry:<id>", "chat:<message id>"): it's claimed
 * in push_alert_keys first, so a retry, a double tap or two calls for the
 * same thing never alert twice. `bell: false` pushes without a row on the
 * trainers' Notifications (chat messages already have the chat's own
 * unread count). Titles start with one emoji. Never throws.
 */
export async function alertTrainersOnce(
  key: string,
  message: NotificationMessage & { bell?: boolean }
): Promise<{ sent: boolean; duplicate: boolean; pushed: number }> {
  if (!adminConfigured()) return { sent: false, duplicate: false, pushed: 0 };
  try {
    const db = createAdminClient();
    const { error: claimError } = await db.from("push_alert_keys").insert({ key: key.slice(0, 200) });
    if (claimError) {
      if (claimError.code === "23505") return { sent: false, duplicate: true, pushed: 0 };
      console.error("alertTrainersOnce: couldn't claim", claimError.message);
    }
    if (message.bell === false) {
      const { data: trainers } = await db.from("profiles").select("id").eq("role", "admin");
      const pushed = await pushToAccounts((trainers ?? []).map((t) => t.id as string), message);
      return { sent: true, duplicate: false, pushed: pushed.size };
    }
    const result = await notifyTrainers(db, { ...message, kind: message.kind ?? "info" });
    return { sent: result.saved > 0 || result.pushed > 0, duplicate: false, pushed: result.pushed };
  } catch (err) {
    console.error("alertTrainersOnce failed", err);
    return { sent: false, duplicate: false, pushed: 0 };
  }
}

/** "Jane Smith" → "Jane", for short titles. */
export function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] || "Someone";
}

/** A short preview of a message for a notification body. */
export function preview(text: string | null | undefined, max = 140): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}
