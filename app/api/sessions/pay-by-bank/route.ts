import { callerClient } from "@/lib/sessions/auth";
import {
  cancelBillingRequest,
  createPaymentRequest,
  createSetupPageUrl,
  getBillingRequest,
  GoCardlessError,
  gocardlessConfigured,
} from "@/lib/gocardless/client";
import { recordBankPayment, refreshPayByBank, savePayLink } from "@/lib/gocardless/record";
import { formatPence } from "@/lib/sessions/prices";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Pay by bank for a one-off 1-1 (GoCardless Instant Bank Pay). Signed in by
 * a Bearer token (the app) or the website's cookie; the booking's owner or
 * a trainer.
 *
 * Body: { bookingId, action?: "open" | "refresh" | "cancel", from?: "app" | "web" }
 *   open     GoCardless's secure page to pay: { url, amountPence }, or
 *            { done: true, paymentStatus } when there's nothing to pay.
 *            nn_pay_by_bank_claim locks the booking first, so two taps
 *            never make two requests: an open request is reused (only a
 *            fresh page is made for it), and a new one is made with the
 *            Idempotency-Key nn-pbb-<booking>-<attempt>. The amount is the
 *            booking's own (£120, or £90 at the member price), never the
 *            caller's.
 *   refresh  ask GoCardless where the open request has got to and save it
 *            (the app does this when it comes back), then the status.
 *   cancel   trainers: cancel an unpaid link, so the session can be
 *            charged by Direct Debit, marked paid or waived instead.
 * The webhook (app/api/webhooks/gocardless) marks it pending, paid or failed.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { bookingId?: unknown; action?: unknown; from?: unknown } | null;
  const bookingId = typeof body?.bookingId === "string" && UUID.test(body.bookingId) ? body.bookingId : null;
  if (!bookingId) return Response.json({ error: "Invalid request." }, { status: 400 });
  const action = body?.action === "refresh" || body?.action === "cancel" ? body.action : "open";
  const from = body?.from === "web" ? "web" : "app";

  const supabase = await callerClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Please sign in." }, { status: 401 });

  // Row Level Security: the owner sees their own bookings, trainers see all.
  const { data: booking, error } = await supabase
    .from("bookings")
    .select("id, kind, placement_id, cancelled_at, payment_status, pay_by_bank_status, gc_billing_request_id, pay_link_created_at")
    .eq("id", bookingId)
    .maybeSingle();
  if (error || !booking) return Response.json({ error: "Session not found." }, { status: 404 });
  if (booking.kind !== "one_to_one" || booking.placement_id) {
    return Response.json({ error: "Only one off, one to one sessions are paid by bank." }, { status: 409 });
  }
  if (!gocardlessConfigured()) return Response.json({ error: "Paying by bank isn't switched on just now. Please message us." }, { status: 503 });

  const status = async () => {
    const { data } = await supabase.from("bookings").select("payment_status, pay_by_bank_status").eq("id", bookingId).maybeSingle();
    return { paymentStatus: (data?.payment_status as string | null) ?? null, payByBank: (data?.pay_by_bank_status as string | null) ?? null };
  };

  if (action === "refresh") {
    if (booking.gc_billing_request_id && booking.pay_by_bank_status === "open") {
      await refreshPayByBank(booking.gc_billing_request_id as string).catch((err) => console.error("pay-by-bank refresh failed", err));
    }
    return Response.json({ ok: true, ...(await status()) });
  }

  if (action === "cancel") {
    const { data: isAdmin } = await supabase.rpc("nn_is_admin");
    if (isAdmin !== true) return Response.json({ error: "Trainers only." }, { status: 403 });
    const br = booking.gc_billing_request_id as string | null;
    if (booking.pay_by_bank_status !== "open") return Response.json({ ok: true, ...(await status()) });
    try {
      if (br) {
        const live = await getBillingRequest(br);
        if (live.status === "fulfilled") {
          await refreshPayByBank(br);
          return Response.json({ error: "The owner has just paid by bank.", ...(await status()) }, { status: 409 });
        }
        if (live.status !== "cancelled") await cancelBillingRequest(br);
        await recordBankPayment({ billingRequestId: br, requestState: "cancelled" });
      } else {
        // An attempt that never got a request saved (GoCardless couldn't be reached).
        const { error: releaseError } = await supabase.rpc("nn_pay_by_bank_release", { p_booking_id: bookingId });
        if (releaseError) throw new Error(releaseError.message);
      }
      return Response.json({ ok: true, ...(await status()) });
    } catch (err) {
      console.error("pay-by-bank cancel failed", err);
      const message = err instanceof GoCardlessError && err.status === 422 ? "The owner is paying right now, so the link can't be cancelled." : "Couldn't cancel the link. Please try again.";
      return Response.json({ error: message }, { status: 502 });
    }
  }

  // open
  if (booking.cancelled_at) return Response.json({ error: "That session was cancelled." }, { status: 409 });
  const claim = async (replace: string | null) => {
    const { data, error: claimError } = await supabase.rpc("nn_pay_by_bank_claim", { p_booking_id: bookingId, p_replace: replace });
    if (claimError) throw new ClaimError(claimError.message);
    return data as Claim;
  };

  try {
    const first = await claim(null);
    if (first.state !== "open") return Response.json({ ok: true, done: true, paymentStatus: first.state });
    let c: OpenClaim = first;

    let billingRequestId = c.billingRequestId;
    if (billingRequestId) {
      // Reusing the open request: check it can still be paid.
      const live = await getBillingRequest(billingRequestId);
      if (live.status === "fulfilled") {
        const r = await refreshPayByBank(billingRequestId);
        return Response.json({ ok: true, done: true, paymentStatus: r?.paymentStatus ?? "pending" });
      }
      if (live.status === "cancelled") {
        // It ended on GoCardless's side: a new attempt, with a new request.
        await recordBankPayment({ billingRequestId, requestState: "cancelled" });
        const next = await claim(billingRequestId);
        if (next.state !== "open") return Response.json({ ok: true, done: true, paymentStatus: next.state });
        c = next;
        billingRequestId = c.billingRequestId;
      }
    }

    if (!billingRequestId) {
      const day = new Date(`${c.onDate}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
      const made = await createPaymentRequest({
        bookingId,
        attempt: c.attempt,
        amountPence: c.amountPence,
        description: `One to One Training, ${c.dogName ? `${c.dogName} ` : ""}${day}`,
      });
      const saved = await savePayLink(bookingId, c.attempt, made.id);
      if (!saved) return Response.json({ error: "That payment link has just changed. Please try again." }, { status: 409 });
      billingRequestId = saved;
    }

    const origin = new URL(request.url).origin;
    const back = new URL("/pay-by-bank/done", origin);
    back.searchParams.set("br", billingRequestId);
    if (from === "web") back.searchParams.set("from", "web");
    const exit = new URL("/pay-by-bank/done", origin);
    exit.searchParams.set("left", "1");
    if (from === "web") exit.searchParams.set("from", "web");
    const [givenName, ...rest] = (c.ownerName ?? "").trim().split(/\s+/);
    const url = await createSetupPageUrl({
      billingRequestId,
      redirectUri: back.toString(),
      exitUri: exit.toString(),
      prefill: { givenName, familyName: rest.join(" "), email: c.email ?? undefined },
    });
    return Response.json({ ok: true, url, amountPence: c.amountPence, amount: formatPence(c.amountPence) });
  } catch (err) {
    if (err instanceof ClaimError) return Response.json({ error: err.message }, { status: 409 });
    console.error("pay-by-bank open failed", err);
    // Safe to try again: the booking keeps this attempt, and the same
    // Idempotency-Key gets the same request back from GoCardless.
    return Response.json({ error: "We couldn't open your bank payment just now. Please try again in a moment." }, { status: 502 });
  }
}

type Claim =
  | { state: "paid" | "pending" | "waived" }
  | {
      state: "open";
      attempt: number;
      billingRequestId: string | null;
      amountPence: number;
      onDate: string;
      dogName: string | null;
      ownerName: string | null;
      email: string | null;
    };

type OpenClaim = Extract<Claim, { state: "open" }>;

class ClaimError extends Error {}
