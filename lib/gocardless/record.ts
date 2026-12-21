import { createClient as createSupabase } from "@supabase/supabase-js";
import { getBillingRequest, getMandateStatus, getPayment, getPaymentMandate } from "./client";
import { pushNotices } from "@/lib/sessions/push";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";

/**
 * Writing GoCardless progress back to payment_mandates without a signed-in
 * user (the webhook, or the owner coming back from GoCardless). Goes through
 * nn_gc_record, which only updates rows the site created and checks the
 * shared GOCARDLESS_RELAY_SECRET.
 */
function anonClient() {
  return createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function recordMandate(opts: {
  billingRequestId?: string | null;
  mandateId?: string | null;
  customerId?: string | null;
  status?: string | null;
}): Promise<boolean> {
  return (await recordMandateWithNotices(opts)).updated;
}

/**
 * The same, through nn_gc_record_notices: also tells the trainers when a
 * Direct Debit is first set up, or stops (cancelled, failed, expired…), and
 * returns those notifications' ids to push. A status already recorded makes
 * no notice, so a resent webhook or the owner's return page never doubles
 * up. Falls back to nn_gc_record before the 23 Dec database update.
 */
export async function recordMandateWithNotices(opts: {
  billingRequestId?: string | null;
  mandateId?: string | null;
  customerId?: string | null;
  status?: string | null;
}): Promise<{ updated: boolean; notices: string[] }> {
  const secret = process.env.GOCARDLESS_RELAY_SECRET;
  if (!secret) {
    console.error("recordMandate: GOCARDLESS_RELAY_SECRET isn't set");
    return { updated: false, notices: [] };
  }
  const args = {
    p_secret: secret,
    p_billing_request_id: opts.billingRequestId ?? null,
    p_mandate_id: opts.mandateId ?? null,
    p_customer_id: opts.customerId ?? null,
    p_status: opts.status ?? null,
  };
  const { data, error } = await anonClient().rpc("nn_gc_record_notices", args);
  if (error?.code === "PGRST202") {
    const old = await anonClient().rpc("nn_gc_record", args);
    if (old.error) console.error("recordMandate failed", old.error.message);
    return { updated: old.data === true, notices: [] };
  }
  if (error) {
    console.error("recordMandate failed", error.message);
    return { updated: false, notices: [] };
  }
  const r = (data ?? {}) as { updated?: boolean; notices?: unknown };
  return {
    updated: r.updated === true,
    notices: Array.isArray(r.notices) ? r.notices.filter((x): x is string => typeof x === "string") : [],
  };
}

/**
 * Claim one webhook event before handling it (nn_gc_event_claim):
 *   "claimed"  handle it now, then finishEvent
 *   "done"     handled before (GoCardless resends), skip it
 *   "busy"     another delivery is handling it right now
 * Before the 18 Dec database update the old first-time check is used.
 * Throws when the database can't be reached, so the webhook answers 5xx
 * and GoCardless tries again.
 */
export async function claimEvent(eventId: string): Promise<"claimed" | "done" | "busy"> {
  const secret = process.env.GOCARDLESS_RELAY_SECRET;
  if (!secret) throw new Error("GOCARDLESS_RELAY_SECRET isn't set");
  const { data, error } = await anonClient().rpc("nn_gc_event_claim", { p_secret: secret, p_event_id: eventId });
  if (error) {
    if (error.code === "PGRST202") return (await firstTimeEvent(eventId)) ? "claimed" : "done";
    throw new Error(`nn_gc_event_claim failed: ${error.message}`);
  }
  return data === "claimed" || data === "done" ? data : "busy";
}

/** After handling: done (never handled again) or failed (GoCardless's resend handles it again). */
export async function finishEvent(eventId: string, ok: boolean, errorText?: string): Promise<void> {
  const secret = process.env.GOCARDLESS_RELAY_SECRET;
  if (!secret) return;
  const { error } = await anonClient().rpc("nn_gc_event_finish", {
    p_secret: secret,
    p_event_id: eventId,
    p_ok: ok,
    p_error: errorText ? errorText.slice(0, 500) : null,
  });
  if (error && error.code !== "PGRST202") throw new Error(`nn_gc_event_finish failed: ${error.message}`);
}

/** True the first time GoCardless sends this event id (they can resend). */
export async function firstTimeEvent(eventId: string): Promise<boolean> {
  const secret = process.env.GOCARDLESS_RELAY_SECRET;
  if (!secret) return false;
  const { data, error } = await anonClient().rpc("nn_gc_event_first_time", { p_secret: secret, p_event_id: eventId });
  if (error) {
    console.error("firstTimeEvent failed", error.message);
    return true; // better to process twice (it's idempotent) than drop it
  }
  return data === true;
}

/**
 * Ask GoCardless where a set-up request has got to and save it. Used when
 * the owner comes back from GoCardless's page, so the join page is right
 * straight away without waiting for the webhook.
 */
export async function refreshFromBillingRequest(billingRequestId: string): Promise<string | null> {
  try {
    const br = await getBillingRequest(billingRequestId);
    const mandateId = br.links?.mandate_request_mandate ?? null;
    if (br.status !== "fulfilled" || !mandateId) return null;
    const status = await getMandateStatus(mandateId).catch(() => "pending_submission");
    const { notices } = await recordMandateWithNotices({ billingRequestId, mandateId, customerId: br.links?.customer ?? null, status });
    // "Direct Debit set up" for the trainers, if this got there before the webhook.
    if (notices.length && adminConfigured()) await pushNotices(createAdminClient(), notices, null);
    return status;
  } catch (err) {
    console.error("refreshFromBillingRequest failed", err);
    return null;
  }
}

/**
 * A payment event (resource_type "payments"). nn_gc_payment_event marks a
 * session's payment paid or failed when its id is saved on a booking; a
 * failed payment on a mandate we hold that isn't a session (a membership)
 * is recorded in payment_failures and the trainers are told. Anything
 * else is ignored. Payment events don't always carry the mandate, so for
 * a failure that isn't a session it's looked up (read only). Returns the
 * notification ids made, to push.
 */
export async function recordPaymentEvent(opts: { paymentId: string; mandateId?: string | null; action: string }): Promise<string[]> {
  const secret = process.env.GOCARDLESS_RELAY_SECRET;
  if (!secret) {
    console.error("recordPaymentEvent: GOCARDLESS_RELAY_SECRET isn't set");
    return [];
  }
  const call = async (mandateId: string | null) => {
    const { data, error } = await anonClient().rpc("nn_gc_payment_event", {
      p_secret: secret,
      p_payment_id: opts.paymentId,
      p_mandate_id: mandateId,
      p_action: opts.action,
    });
    if (error) console.error("recordPaymentEvent failed", error.message);
    return (data ?? null) as { kind?: string; notices?: unknown } | null;
  };
  let result = await call(opts.mandateId ?? null);
  if (result?.kind === "ignored" && !opts.mandateId && (opts.action === "failed" || opts.action === "charged_back")) {
    const mandateId = await getPaymentMandate(opts.paymentId).catch(() => null);
    if (mandateId) result = await call(mandateId);
  }
  const notices = result?.notices;
  return Array.isArray(notices) ? notices.filter((x): x is string => typeof x === "string") : [];
}

// ---------------------------------------------------------------------------
// Pay by bank (one-off 1-1s)
// ---------------------------------------------------------------------------

export type BankPaymentState = "pending" | "paid" | "failed";

/**
 * A GoCardless payment status, or a payments event action, as the booking's
 * payment_status: confirmed or paid out is paid; failed, cancelled, charged
 * back or refused is failed; on its way is pending. Anything else (refunds,
 * payouts, surcharges) changes nothing.
 */
export function bankPaymentState(statusOrAction: string | null | undefined): BankPaymentState | null {
  switch (statusOrAction) {
    case "confirmed":
    case "paid_out":
      return "paid";
    case "failed":
    case "cancelled":
    case "charged_back":
    case "customer_approval_denied":
      return "failed";
    case "created":
    case "pending_submission":
    case "pending_customer_approval":
    case "customer_approval_granted":
    case "submitted":
    case "resubmission_requested":
      return "pending";
    default:
      return null;
  }
}

export type BankPaymentResult = { kind: "booking" | "ignored"; bookingId?: string; paymentStatus?: string; notices: string[] };

/**
 * Save GoCardless's news about a pay by bank request or its payment
 * (nn_gc_bank_payment). Only bookings this site made a request for are
 * touched; anything else comes back { kind: "ignored" }. Throws when the
 * database can't be reached, so the webhook is retried.
 */
export async function recordBankPayment(opts: {
  billingRequestId?: string | null;
  paymentId?: string | null;
  bookingId?: string | null;
  requestState?: "fulfilled" | "cancelled" | "failed" | null;
  paymentState?: BankPaymentState | null;
}): Promise<BankPaymentResult> {
  const secret = process.env.GOCARDLESS_RELAY_SECRET;
  if (!secret) throw new Error("GOCARDLESS_RELAY_SECRET isn't set");
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const { data, error } = await anonClient().rpc("nn_gc_bank_payment", {
    p_secret: secret,
    p_billing_request_id: opts.billingRequestId ?? null,
    p_payment_id: opts.paymentId ?? null,
    p_booking_id: opts.bookingId && uuid.test(opts.bookingId) ? opts.bookingId : null,
    p_request_state: opts.requestState ?? null,
    p_payment_state: opts.paymentState ?? null,
  });
  if (error) {
    // Before the 18 Dec database update there are no bank payments to record.
    if (error.code === "PGRST202") return { kind: "ignored", notices: [] };
    throw new Error(`nn_gc_bank_payment failed: ${error.message}`);
  }
  const r = (data ?? {}) as { kind?: string; bookingId?: string; paymentStatus?: string; notices?: unknown };
  return {
    kind: r.kind === "booking" ? "booking" : "ignored",
    bookingId: r.bookingId,
    paymentStatus: r.paymentStatus,
    notices: Array.isArray(r.notices) ? r.notices.filter((x): x is string => typeof x === "string") : [],
  };
}

/** Save the billing request made for this attempt; returns the one now on the booking (null: the attempt moved on). */
export async function savePayLink(bookingId: string, attempt: number, billingRequestId: string): Promise<string | null> {
  const secret = process.env.GOCARDLESS_RELAY_SECRET;
  if (!secret) throw new Error("GOCARDLESS_RELAY_SECRET isn't set");
  const { data, error } = await anonClient().rpc("nn_gc_pay_link_save", {
    p_secret: secret,
    p_booking_id: bookingId,
    p_attempt: attempt,
    p_billing_request_id: billingRequestId,
  });
  if (error) throw new Error(`nn_gc_pay_link_save failed: ${error.message}`);
  return typeof data === "string" ? data : null;
}

/**
 * Ask GoCardless where a pay by bank request has got to and save it (read
 * only): fulfilled links its payment (with the payment's own status), and
 * cancelled lets the owner start again. Used by the done page, the app's
 * refresh and the webhook's fulfilled event. Returns what was saved, or
 * null if GoCardless couldn't be read or the request is still open.
 */
export async function refreshPayByBank(billingRequestId: string): Promise<BankPaymentResult | null> {
  const br = await getBillingRequest(billingRequestId);
  if (br.status === "cancelled") return recordBankPayment({ billingRequestId, requestState: "cancelled" });
  if (br.status !== "fulfilled") return null;
  const paymentId = br.links?.payment_request_payment ?? null;
  let paymentState: BankPaymentState | null = null;
  if (paymentId) {
    const payment = await getPayment(paymentId).catch(() => null);
    paymentState = bankPaymentState(payment?.status);
  }
  return recordBankPayment({ billingRequestId, paymentId, requestState: "fulfilled", paymentState });
}
