/**
 * Send once
 * ---------
 * Trainer buttons that email a customer (Chase payment, Start onboarding,
 * Re-send link) claim a key in the database before sending, so a double tap,
 * a retry or two devices at once can never send the same email twice. The
 * claim is atomic (supabase/migrations/20261222000000_trainer_email_send_once.sql):
 * the first caller gets it, anyone else inside the window doesn't. A send that
 * fails is released so the trainer can try again straight away.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type Claim = "claimed" | "duplicate" | "error";

/** Claim `key` for `windowSeconds`. Call with the trainer's own signed in client. */
export async function claimSend(supabase: SupabaseClient, key: string, windowSeconds: number): Promise<Claim> {
  const { data, error } = await supabase.rpc("nn_email_claim", { p_key: key, p_window_seconds: windowSeconds });
  if (error) {
    console.error("[email] send-once claim failed", error.message);
    return "error";
  }
  return data === true ? "claimed" : "duplicate";
}

/** Give the key back after a send that didn't go out. */
export async function releaseSend(supabase: SupabaseClient, key: string): Promise<void> {
  const { error } = await supabase.rpc("nn_email_release", { p_key: key });
  if (error) console.error("[email] send-once release failed", error.message);
}

/**
 * Resend's own idempotency key, a second layer behind the claim: the same key
 * within the same window is accepted once by Resend. Bucketed by the window so
 * a deliberate re-send later gets a fresh key.
 */
export function idempotencyKey(key: string, windowSeconds: number): string {
  return `${key}:${Math.floor(Date.now() / (windowSeconds * 1000))}`.slice(0, 256);
}
