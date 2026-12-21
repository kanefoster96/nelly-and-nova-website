import { ownerAddress, sendEmail } from "@/lib/email/resend";
import { contactEnquiryNotification, contactReceived } from "@/lib/email/templates";
import { emailSentFor, sendOnce } from "@/lib/email/outbox";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { alertTrainersOnce, preview } from "@/lib/push/trainer-alerts";
import { saveEnquiry } from "@/lib/records/server";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Contact form. The enquiry is saved to Supabase (the trainer's onboarding
 * list, where a meet & greet can be booked from it), pushed to the trainers'
 * phones (tapping opens it) AND emailed to the team when Resend is set up. Either one is enough to tell the visitor it worked;
 * only if both fail do we ask them to get in touch another way. The visitor
 * gets a copy saying we've got it (once, keyed by the enquiry); `emailed`
 * says whether it went.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const message = String(body.message ?? "").trim();
  // Honeypot — bots fill hidden fields; humans never see it.
  if (String(body.company ?? "").trim()) return Response.json({ ok: true });
  // Too fast to be a person (filled and sent within 3 seconds of the page
  // loading): pretend it worked so a bot learns nothing, but send nothing.
  const startedAt = Number(body.startedAt);
  if (Number.isFinite(startedAt) && Date.now() - startedAt < 3000) return Response.json({ ok: true });

  if (!name || !email || !message) {
    return Response.json({ error: "Please fill in your name, email and message." }, { status: 400 });
  }
  if (!EMAIL_RE.test(email)) {
    return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  // Saved first: its id is what the trainers' push opens, and a repeat of
  // the same message (a double tap, a retry) isn't emailed or pushed again.
  const stored = await saveEnquiry({ kind: "contact", name, email, phone, message });
  if (stored.duplicate) {
    const emailed = stored.id && adminConfigured() ? await emailSentFor(createAdminClient(), `contact:${stored.id}`) : false;
    return Response.json({ ok: true, emailed });
  }
  const copy = { name, email, message };
  const [emailed, customerEmailed] = await Promise.all([
    sendEmail(contactEnquiryNotification({ name, email, phone, message, to: ownerAddress() })),
    stored.id
      ? sendOnce({ key: `contact:${stored.id}`, kind: "contact_received", email, payload: copy }, () => contactReceived(copy))
      : sendEmail(contactReceived(copy)),
    stored.id
      ? alertTrainersOnce(`enquiry:${stored.id}`, {
          title: `✉️ New message: ${name}`.slice(0, 120),
          body: preview(message, 300),
          path: `/onboarding/${stored.id}`,
          kind: "onboarding",
        })
      : null,
  ]);

  if (!stored.saved && !emailed) {
    return Response.json(
      { error: "Sorry, we couldn't send your message just now. Please try again, or call or email us directly." },
      { status: 503 }
    );
  }
  return Response.json({ ok: true, emailed: customerEmailed });
}
