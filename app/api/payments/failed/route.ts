import { requireTrainer } from "@/lib/records/server";
import { createClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/resend";
import { paymentFailed } from "@/lib/email/templates";
import { claimSend, idempotencyKey, releaseSend } from "@/lib/email/send-once";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** A second tap within this time is the same request, not a new one. */
const WINDOW_SECONDS = 10 * 60;

/**
 * Email a customer that a session payment failed, so they can resubmit.
 * TODO(backend): call this from the GoCardless "payment failed" webhook so it's
 * fully automated; the coach's "Chase" button posts here too. Best-effort:
 * missing email (or no RESEND_API_KEY) → ok:true, sent:false.
 *
 * Sent once: the same customer and session date can't be emailed twice within
 * 10 minutes, however many times (or from however many devices) it's pressed.
 */
export async function POST(request: Request) {
  // Trainer-only: these email customers, so an anonymous caller must not be
  // able to trigger them (they'd be an open relay for branded email).
  const denied = await requireTrainer();
  if (denied) return denied;

  let d: Record<string, string>;
  try {
    d = await request.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const email = String(d.email ?? "").trim();
  if (!email || !EMAIL_RE.test(email)) {
    return Response.json({ ok: true, sent: false });
  }
  const dateLabel = String(d.dateLabel ?? "").trim();

  const supabase = await createClient();
  const key = `payment_failed:${email.toLowerCase()}:${dateLabel.toLowerCase()}`.slice(0, 300);
  const claim = await claimSend(supabase, key, WINDOW_SECONDS);
  if (claim === "duplicate") return Response.json({ ok: true, sent: false, duplicate: true });
  if (claim === "error") return Response.json({ error: "Couldn't send the request just now. Try again." }, { status: 500 });

  const sent = await sendEmail({
    ...paymentFailed({
      ownerName: String(d.ownerName ?? "").trim(),
      email,
      dogName: String(d.dogName ?? "").trim(),
      dateLabel,
      retryUrl: String(d.retryUrl ?? "").trim() || undefined,
    }),
    idempotencyKey: idempotencyKey(key, WINDOW_SECONDS),
  });
  if (!sent) await releaseSend(supabase, key);

  return Response.json({ ok: true, sent });
}
