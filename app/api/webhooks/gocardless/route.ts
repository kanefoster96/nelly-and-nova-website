import { createHmac, timingSafeEqual } from "node:crypto";
import {
  bankPaymentState,
  claimEvent,
  finishEvent,
  recordBankPayment,
  recordMandateWithNotices,
  recordPaymentEvent,
  refreshPayByBank,
} from "@/lib/gocardless/record";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { pushNotices } from "@/lib/sessions/push";
import { sendQueuedEmails } from "@/lib/email/outbox";

/**
 * GoCardless webhook — the one address GoCardless sends every event to:
 *   https://<site>/api/webhooks/gocardless
 *
 * Checks the Webhook-Signature with GOCARDLESS_WEBHOOK_SECRET, handles each
 * event once, and only ever updates Direct Debits this site set up
 * (nn_gc_record ignores everything else) — so events about your existing
 * GoCardless customers pass straight through untouched.
 *
 * Handled: Direct Debit set-up finished, mandate status changes, and
 * payments: a session a trainer charged (app/api/sessions/charge) goes paid
 * (confirmed, paid_out) or failed (failed, cancelled, charged_back); a
 * failed payment on one of our mandates that isn't a session (a
 * membership) is flagged and the trainers are told.
 *
 * Pay by bank (one-off 1-1s, app/api/sessions/pay-by-bank): a billing
 * request we made being fulfilled links its payment to the booking (with
 * the payment's status, read from GoCardless), cancelled or failed lets the
 * owner start again, and that payment's events move the booking to
 * pending, paid or failed. Requests and payments we didn't make are
 * ignored. Everything else is acknowledged and left alone.
 *
 * Each event is claimed first and marked done only once it's handled. If
 * one fails it's marked failed and the reply is a 500, so GoCardless sends
 * the batch again: events already done are skipped, the failed one is
 * handled again. Every step is safe to repeat.
 */

type GcEvent = {
  id: string;
  resource_type: string;
  action: string;
  links?: {
    mandate?: string;
    billing_request?: string;
    customer?: string;
    mandate_request_mandate?: string;
    payment?: string;
    payment_request_payment?: string;
  };
  /** The resource's own metadata (ours carry source and booking_id). */
  resource_metadata?: Record<string, unknown>;
};

// Mandate event → the status we keep (GoCardless's own status names).
const MANDATE_STATUS: Record<string, string> = {
  created: "pending_submission",
  customer_approval_granted: "pending_submission",
  submitted: "submitted",
  active: "active",
  reinstated: "active",
  resubmission_requested: "pending_submission",
  failed: "failed",
  cancelled: "cancelled",
  expired: "expired",
  consumed: "consumed",
  blocked: "blocked",
  suspended_by_payer: "suspended_by_payer",
};

// Payment events that change what we show: paid, or failed.
const PAYMENT_ACTIONS = new Set(["confirmed", "paid_out", "failed", "cancelled", "charged_back"]);

function validSignature(body: string, signature: string | null): boolean {
  const secret = process.env.GOCARDLESS_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const body = await request.text();
  if (!validSignature(body, request.headers.get("Webhook-Signature"))) {
    // GoCardless's convention for a bad signature.
    return new Response("Invalid signature", { status: 498 });
  }

  let events: GcEvent[] = [];
  try {
    events = (JSON.parse(body) as { events?: GcEvent[] }).events ?? [];
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  let failed = 0;
  for (const ev of events) {
    if (typeof ev?.id !== "string" || !ev.id) continue;
    let claim: "claimed" | "done" | "busy";
    try {
      claim = await claimEvent(ev.id);
    } catch (err) {
      console.error(`gocardless webhook: couldn't claim event ${ev.id}`, err);
      failed++;
      continue;
    }
    if (claim === "done") continue;
    if (claim === "busy") {
      // Another delivery is on it; answer 5xx so this one comes back later.
      failed++;
      continue;
    }
    try {
      await handle(ev);
      await finishEvent(ev.id, true);
    } catch (err) {
      // Carry on with the rest of the batch; this one is retried.
      failed++;
      console.error(`gocardless webhook: event ${ev.id} failed`, err);
      await finishEvent(ev.id, false, err instanceof Error ? err.message : String(err)).catch((e) =>
        console.error(`gocardless webhook: couldn't release event ${ev.id}`, e)
      );
    }
  }

  // Confirmation emails the events queued (a 1-1 paid by bank), each sent once.
  if (adminConfigured()) {
    await sendQueuedEmails(createAdminClient(), { limit: 10 }).catch((err) => console.error("gocardless webhook: emails failed", err));
  }

  // 5xx: GoCardless resends the batch; the events already done are skipped.
  if (failed > 0) return new Response("Some events failed; please retry.", { status: 500 });
  return new Response(null, { status: 204 });
}

async function push(notices: string[]) {
  if (notices.length && adminConfigured()) await pushNotices(createAdminClient(), notices, null);
}

/** One event. Throws if it couldn't be handled, so it's retried. */
async function handle(ev: GcEvent) {
  if (ev.resource_type === "billing_requests") {
    const billingRequestId = ev.links?.billing_request ?? null;
    if (ev.action === "fulfilled") {
      // A Direct Debit set-up of ours (nn_gc_record ignores anything else).
      const setUp = await recordMandateWithNotices({
        billingRequestId,
        mandateId: ev.links?.mandate_request_mandate ?? null,
        customerId: ev.links?.customer ?? null,
        status: "pending_submission",
      });
      await push(setUp.notices);
      if (billingRequestId) {
        // A pay by bank request of ours: link its payment, with the payment's own status.
        const linked = await recordBankPayment({
          billingRequestId,
          paymentId: ev.links?.payment_request_payment ?? null,
          requestState: "fulfilled",
        });
        if (linked.kind === "booking") {
          // Its payment may already be confirmed: read it (a failed read retries the event).
          const fresh = await refreshPayByBank(billingRequestId);
          await push([...linked.notices, ...(fresh?.notices ?? [])]);
        }
      }
    } else if ((ev.action === "cancelled" || ev.action === "failed") && billingRequestId) {
      await recordBankPayment({ billingRequestId, requestState: ev.action });
    }
    return;
  }

  if (ev.resource_type === "mandates" && ev.links?.mandate && MANDATE_STATUS[ev.action]) {
    const changed = await recordMandateWithNotices({ mandateId: ev.links.mandate, status: MANDATE_STATUS[ev.action] });
    await push(changed.notices);
    return;
  }

  if (ev.resource_type === "payments" && ev.links?.payment) {
    // A bank payment for one of our 1-1s first (Instant Bank Pay has no mandate).
    const state = bankPaymentState(ev.action);
    if (state) {
      const meta = ev.resource_metadata ?? {};
      const ours = meta.source === "nelly-and-nova-website" && typeof meta.booking_id === "string";
      const bank = await recordBankPayment({
        paymentId: ev.links.payment,
        bookingId: ours && !ev.links.mandate ? (meta.booking_id as string) : null,
        paymentState: state,
      });
      if (bank.kind === "booking") {
        await push(bank.notices);
        return;
      }
    }
    if (PAYMENT_ACTIONS.has(ev.action)) {
      const notices = await recordPaymentEvent({ paymentId: ev.links.payment, mandateId: ev.links.mandate ?? null, action: ev.action });
      await push(notices);
    }
  }
  // Everything else (subscriptions, refunds, payouts…) is acknowledged.
}
