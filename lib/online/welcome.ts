import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email/resend";
import { onlineTrainingWelcome } from "@/lib/email/templates";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * The Online Training welcome email, for memberships a trainer has started
 * since the last run (nn_membership_start_online). Runs in the morning and
 * evening jobs. Each membership is claimed in the database before sending
 * (nn_online_welcome_claim), so two runs can never send it twice; a send that
 * fails (or email isn't set up yet) is released and tried on the next run,
 * for up to 7 days after the membership started. With no email address on
 * the account there's nothing to send, and it isn't tried again.
 */
export async function sendOnlineWelcomes(admin: SupabaseClient): Promise<{ sent: number; failed: number }> {
  const { data, error } = await admin.rpc("nn_online_welcome_claim", { p_limit: 50 });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { placement_id: string; email: string | null; owner_name: string | null; dog_name: string | null }[];

  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    const email = (r.email ?? "").trim();
    if (!EMAIL_RE.test(email)) continue;
    const ok = await sendEmail(
      onlineTrainingWelcome({ ownerName: r.owner_name ?? undefined, email, dogName: r.dog_name ?? undefined })
    );
    if (ok) {
      sent += 1;
    } else {
      failed += 1;
      await admin.rpc("nn_online_welcome_release", { p_placement_id: r.placement_id });
    }
  }
  return { sent, failed };
}
