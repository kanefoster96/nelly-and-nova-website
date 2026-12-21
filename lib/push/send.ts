import type { SupabaseClient } from "@supabase/supabase-js";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";

/**
 * App notifications through Expo's push service, the Kanvas way.
 *
 * Every phone signed in to an account is a row in push_tokens (the app
 * registers through nn_push_register and drops its row on sign out); the
 * older profiles.push_token is read too, for phones still on an older app.
 * Each push is logged in push_log with Expo's answer, a phone Expo says is
 * gone (DeviceNotRegistered) is forgotten straight away, and the hourly to
 * daily receipt check (checkPushReceipts) catches the ones Apple reports
 * later.
 *
 * `data.path` is the app screen a tap opens (mobile/src/lib/push.ts).
 * Titles start with one emoji. Best-effort: never throws, resolves to
 * whether at least one phone accepted it.
 */
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const TOKEN_RE = /^Expo(nent)?PushToken\[[^\]\s]{6,200}\]$/;

export type PushMessage = { title: string; body: string; path?: string };

type Device = { token: string; userId: string };
type Ticket = { status: "ok" | "error"; id?: string; message?: string; details?: { error?: string } };

/** The service-role client when it's set up (it reads every phone), else the caller's. */
function reader(fallback?: SupabaseClient): SupabaseClient | null {
  if (adminConfigured()) return createAdminClient();
  return fallback ?? null;
}

async function devicesFor(db: SupabaseClient, userIds: string[]): Promise<Device[]> {
  const seen = new Set<string>();
  const out: Device[] = [];
  const add = (token: unknown, userId: unknown) => {
    if (typeof token !== "string" || typeof userId !== "string" || !TOKEN_RE.test(token) || seen.has(token)) return;
    seen.add(token);
    out.push({ token, userId });
  };
  for (let i = 0; i < userIds.length; i += 100) {
    const ids = userIds.slice(i, i + 100);
    const [tokens, profiles] = await Promise.all([
      db.from("push_tokens").select("token, user_id").in("user_id", ids),
      db.from("profiles").select("id, push_token").in("id", ids),
    ]);
    for (const r of tokens.data ?? []) add(r.token, r.user_id);
    for (const r of profiles.data ?? []) add(r.push_token, r.id);
  }
  return out;
}

async function forget(db: SupabaseClient, tokens: string[]) {
  if (tokens.length === 0) return;
  await db.from("push_tokens").delete().in("token", tokens);
  await db.from("profiles").update({ push_token: null }).in("push_token", tokens);
}

const tail = (token: string) => token.replace(/\]$/, "").slice(-8);

/** The same push to each of these accounts' phones. Resolves to the accounts at least one phone accepted for. */
export async function pushToAccounts(userIds: string[], message: PushMessage, fallback?: SupabaseClient): Promise<Set<string>> {
  const accepted = new Set<string>();
  const db = reader(fallback);
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!db || ids.length === 0) return accepted;
  try {
    const devices = await devicesFor(db, ids);
    if (devices.length === 0) return accepted;
    const path = message.path && message.path.startsWith("/") && !message.path.startsWith("//") ? message.path : undefined;
    const dead: string[] = [];
    const log: Record<string, unknown>[] = [];
    for (let i = 0; i < devices.length; i += 100) {
      const batch = devices.slice(i, i + 100);
      try {
        const res = await fetch(EXPO_PUSH_URL, {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify(
            batch.map((d) => ({ to: d.token, sound: "default", title: message.title, body: message.body, data: path ? { path } : {} }))
          ),
        });
        if (!res.ok) {
          const text = (await res.text().catch(() => "")).slice(0, 200);
          console.error(`push: Expo answered ${res.status}`, text);
          for (const d of batch) log.push({ user_id: d.userId, device: tail(d.token), title: message.title.slice(0, 120), path, status: "failed", error: `Expo ${res.status}` });
          continue;
        }
        const { data: tickets } = (await res.json()) as { data?: Ticket[] };
        batch.forEach((d, n) => {
          const t = tickets?.[n];
          if (t?.status === "ok") accepted.add(d.userId);
          if (t?.status === "error" && t.details?.error === "DeviceNotRegistered") dead.push(d.token);
          log.push({
            user_id: d.userId,
            device: tail(d.token),
            title: message.title.slice(0, 120),
            path,
            status: t?.status === "ok" ? "ok" : "error",
            error: t?.status === "ok" ? null : (t?.details?.error ?? t?.message ?? "No ticket from Expo"),
            ticket_id: t?.id ?? null,
          });
        });
      } catch (err) {
        console.error("push: request to Expo failed", err);
        for (const d of batch) log.push({ user_id: d.userId, device: tail(d.token), title: message.title.slice(0, 120), path, status: "failed", error: "Request failed" });
      }
    }
    if (adminConfigured() && log.length) {
      const { error } = await db.from("push_log").insert(log);
      if (error) console.error("push: couldn't log", error.message);
    }
    await forget(db, dead).catch((err) => console.error("push: couldn't forget dead phones", err));
  } catch (err) {
    console.error("pushToAccounts failed", err);
  }
  return accepted;
}

/** One account's phones. `supabase` is only used when the service-role key isn't set. */
export async function pushToAccount(supabase: SupabaseClient, accountId: string, message: PushMessage): Promise<boolean> {
  return (await pushToAccounts([accountId], message, supabase)).has(accountId);
}

/**
 * Expo's second answer. A ticket only says Expo took the push; whether Apple
 * delivered it comes later as a receipt, and an app deleted from a phone
 * usually only shows up there (DeviceNotRegistered). Reads receipts for
 * pushes sent 15 minutes to a day ago, notes each on its push_log row,
 * forgets the phones that are gone, and clears log rows over 30 days old.
 * Called by the daily crons.
 */
export async function checkPushReceipts(): Promise<{ checked: number; removed: number }> {
  if (!adminConfigured()) return { checked: 0, removed: 0 };
  const db = createAdminClient();
  const now = Date.now();
  const { data: rows, error } = await db
    .from("push_log")
    .select("id, user_id, device, ticket_id")
    .eq("status", "ok")
    .not("ticket_id", "is", null)
    .is("receipt", null)
    .lt("created_at", new Date(now - 15 * 60_000).toISOString())
    .gt("created_at", new Date(now - 24 * 3600_000).toISOString())
    .limit(1000);
  if (error || !rows?.length) return { checked: 0, removed: 0 };
  let removed = 0;
  for (let i = 0; i < rows.length; i += 300) {
    const chunk = rows.slice(i, i + 300);
    const res = await fetch(EXPO_RECEIPTS_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ ids: chunk.map((r) => r.ticket_id) }),
    }).catch(() => null);
    if (!res?.ok) continue;
    const { data: receipts } = (await res.json().catch(() => ({}))) as { data?: Record<string, Ticket> };
    for (const row of chunk) {
      const receipt = receipts?.[row.ticket_id as string];
      if (!receipt) continue;
      await db
        .from("push_log")
        .update({ receipt: receipt.status === "ok" ? "ok" : (receipt.details?.error ?? receipt.message ?? "error") })
        .eq("id", row.id);
      if (receipt.details?.error === "DeviceNotRegistered" && row.user_id && row.device) {
        const { data: gone } = await db.from("push_tokens").delete().eq("user_id", row.user_id).like("token", `%${row.device}]`).select("token");
        const tokens = (gone ?? []).map((g) => g.token as string);
        if (tokens.length) await db.from("profiles").update({ push_token: null }).in("push_token", tokens);
        removed += tokens.length;
      }
    }
  }
  await db.from("push_log").delete().lt("created_at", new Date(now - 30 * 24 * 3600_000).toISOString());
  return { checked: rows.length, removed };
}
