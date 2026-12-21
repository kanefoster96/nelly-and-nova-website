import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { callerClient } from "@/lib/sessions/auth";
import { pushNotices } from "@/lib/sessions/push";
import { sendQueuedEmails } from "@/lib/email/outbox";

/**
 * After a session change in the app or on the website (a cancellation, a
 * request, a trainer's decision, a move), push the notifications it made.
 * The database wrote the rows and returned their ids; this sends each one
 * to its recipient's phone, once. Only rows the caller sent in the last ten
 * minutes go, so nobody can push anything else.
 * It also sends any confirmation emails the change queued (lib/email/outbox.ts):
 * only ones this person caused or is getting, each once.
 * Signed in by cookie (website) or a Bearer token (the app).
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const supabase = await callerClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Please sign in." }, { status: 401 });
  if (!adminConfigured()) return Response.json({ ok: true, pushed: 0 });
  const admin = createAdminClient();
  const pushed = await pushNotices(admin, body?.notices, user.id);
  const emails = await sendQueuedEmails(admin, { user: user.id, limit: 10 }).catch((err) => {
    console.error("sessions/push: emails failed", err);
    return null;
  });
  return Response.json({ ok: true, pushed, emailed: emails?.sent ?? 0 });
}
