/**
 * GoCardless, from the server only (API routes). The access token never
 * reaches a browser.
 *
 * Settings (Vercel → Environment Variables, Production):
 *   GOCARDLESS_ACCESS_TOKEN   read-write token (live_… or sandbox_…)
 *   GOCARDLESS_ENVIRONMENT    "live" or "sandbox"
 *   GOCARDLESS_WEBHOOK_SECRET the secret GoCardless shows for the webhook
 *   GOCARDLESS_RELAY_SECRET   lets the webhook update payment_mandates
 *
 * The GoCardless account also has customers this site didn't create. The
 * site only ever acts on IDs it saved itself (payment_mandates, and the
 * billing requests and payments saved on bookings); nothing here lists or
 * searches the account.
 */

const API_VERSION = "2015-07-06";

export function gocardlessConfigured(): boolean {
  return Boolean(process.env.GOCARDLESS_ACCESS_TOKEN);
}

function baseUrl(): string {
  return process.env.GOCARDLESS_ENVIRONMENT === "sandbox"
    ? "https://api-sandbox.gocardless.com"
    : "https://api.gocardless.com";
}

export class GoCardlessError extends Error {
  constructor(message: string, readonly status: number, readonly details?: unknown) {
    super(message);
  }
}

async function gc<T>(method: "GET" | "POST", path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const token = process.env.GOCARDLESS_ACCESS_TOKEN;
  if (!token) throw new GoCardlessError("GoCardless isn't connected yet.", 503);
  const res = await fetch(`${baseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "GoCardless-Version": API_VERSION,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; errors?: unknown } } & T;
  if (!res.ok) {
    console.error(`GoCardless ${method} ${path} failed`, res.status, JSON.stringify(json.error ?? json).slice(0, 2000));
    throw new GoCardlessError(json.error?.message ?? `GoCardless error ${res.status}`, res.status, json.error?.errors);
  }
  return json;
}

/** Everything the site creates is tagged so it's easy to spot in the dashboard. */
const SOURCE = { source: "nelly-and-nova-website" };

export type BillingRequest = {
  id: string;
  status: string; // pending | ready_to_fulfil | fulfilling | fulfilled | cancelled
  links?: { customer?: string; mandate_request_mandate?: string; payment_request?: string; payment_request_payment?: string };
};

/** A Direct Debit (Bacs, GBP) set-up request, nothing charged. */
export async function createMandateRequest(opts: { enquiryId: string; attempt: number }): Promise<BillingRequest> {
  try {
    const json = await gc<{ billing_requests: BillingRequest }>(
      "POST",
      "/billing_requests",
      {
        billing_requests: {
          mandate_request: { scheme: "bacs", currency: "GBP" },
          metadata: { ...SOURCE, enquiry_id: opts.enquiryId },
        },
      },
      // One key per set-up attempt for this request (a new one only after an
      // earlier set-up failed or was cancelled), so two taps can't make two.
      `nn-brq-${opts.enquiryId}-${opts.attempt}`
    );
    return json.billing_requests;
  } catch (err) {
    const existing = conflictingResourceId(err);
    if (!existing) throw err;
    return getBillingRequest(existing);
  }
}

/**
 * Pay by bank (Instant Bank Pay): a billing request with a payment_request
 * in GBP over Faster Payments, for one one-off 1-1. Only ever called from
 * app/api/sessions/pay-by-bank, after nn_pay_by_bank_claim has locked the
 * booking and handed out this attempt. The Idempotency-Key is the booking
 * and attempt, so a double tap or a retry gets the same request back, never
 * a second one. Nothing is taken until the owner approves it at their bank.
 */
export async function createPaymentRequest(opts: {
  bookingId: string;
  attempt: number;
  amountPence: number;
  description: string;
}): Promise<BillingRequest> {
  if (!Number.isInteger(opts.amountPence) || opts.amountPence < 100 || opts.amountPence > 100000) {
    throw new GoCardlessError("That amount doesn't look right.", 400);
  }
  const metadata = { ...SOURCE, booking_id: opts.bookingId };
  try {
    const json = await gc<{ billing_requests: BillingRequest }>(
      "POST",
      "/billing_requests",
      {
        billing_requests: {
          payment_request: {
            amount: opts.amountPence,
            currency: "GBP",
            scheme: "faster_payments",
            description: opts.description.slice(0, 100),
            metadata,
          },
          metadata,
        },
      },
      `nn-pbb-${opts.bookingId}-${opts.attempt}`
    );
    return json.billing_requests;
  } catch (err) {
    const existing = conflictingResourceId(err);
    if (!existing) throw err;
    return getBillingRequest(existing);
  }
}

/**
 * Cancels a pay by bank request that hasn't been paid (a trainer cancelling
 * the link). Already cancelled is fine; one that's been paid, or is being
 * paid right now, can't be cancelled and throws.
 */
export async function cancelBillingRequest(id: string): Promise<void> {
  try {
    await gc("POST", `/billing_requests/${encodeURIComponent(id)}/actions/cancel`, { data: { metadata: { ...SOURCE } } });
  } catch (err) {
    if (err instanceof GoCardlessError && err.status === 422) {
      const br = await getBillingRequest(id).catch(() => null);
      if (br?.status === "cancelled") return;
    }
    throw err;
  }
}

/**
 * GoCardless's own secure page for a set-up request. Made fresh each time
 * the owner taps the button, so a link never goes stale.
 */
export async function createSetupPageUrl(opts: {
  billingRequestId: string;
  redirectUri: string;
  exitUri: string;
  prefill: { givenName?: string; familyName?: string; email?: string; postalCode?: string };
}): Promise<string> {
  const json = await gc<{ billing_request_flows: { authorisation_url: string } }>("POST", "/billing_request_flows", {
    billing_request_flows: {
      redirect_uri: opts.redirectUri,
      exit_uri: opts.exitUri,
      links: { billing_request: opts.billingRequestId },
      prefilled_customer: {
        given_name: opts.prefill.givenName || undefined,
        family_name: opts.prefill.familyName || undefined,
        email: opts.prefill.email || undefined,
        postal_code: opts.prefill.postalCode || undefined,
      },
    },
  });
  return json.billing_request_flows.authorisation_url;
}

export async function getBillingRequest(id: string): Promise<BillingRequest> {
  const json = await gc<{ billing_requests: BillingRequest }>("GET", `/billing_requests/${encodeURIComponent(id)}`);
  return json.billing_requests;
}

export async function getMandateStatus(id: string): Promise<string> {
  const json = await gc<{ mandates: { status: string } }>("GET", `/mandates/${encodeURIComponent(id)}`);
  return json.mandates.status;
}

/** Cancels a Direct Debit the site set up (stops anything collecting on it). Already cancelled is fine. */
export async function cancelMandate(id: string): Promise<void> {
  try {
    await gc("POST", `/mandates/${encodeURIComponent(id)}/actions/cancel`, { data: { metadata: { reason: "account_deleted" } } });
  } catch (err) {
    if (err instanceof GoCardlessError && (err.status === 422 || err.status === 404)) return; // already cancelled / gone
    throw err;
  }
}

export type Payment = {
  id: string;
  status: string;
  amount: number;
  charge_date?: string;
  metadata?: Record<string, string>;
  links?: { mandate?: string };
};

/** One payment (read only). */
export async function getPayment(id: string): Promise<Payment> {
  const json = await gc<{ payments: Payment }>("GET", `/payments/${encodeURIComponent(id)}`);
  return json.payments;
}

/**
 * Take one session's payment on a Direct Debit the site set up. Only ever
 * called from app/api/sessions/charge, when a trainer taps Charge — never
 * automatically. The idempotency key ties it to the booking, so a double
 * tap or a retry can't charge twice (`attempt` makes a fresh one after a
 * failed payment).
 */
export async function createPayment(opts: {
  mandateId: string;
  amountPence: number;
  description: string;
  bookingId: string;
  attempt?: string;
}): Promise<Payment> {
  if (!Number.isInteger(opts.amountPence) || opts.amountPence < 100 || opts.amountPence > 100000) {
    throw new GoCardlessError("That amount doesn't look right.", 400);
  }
  try {
    const json = await gc<{ payments: Payment }>(
      "POST",
      "/payments",
      {
        payments: {
          amount: opts.amountPence,
          currency: "GBP",
          description: opts.description.slice(0, 100),
          links: { mandate: opts.mandateId },
          metadata: { ...SOURCE, booking_id: opts.bookingId },
        },
      },
      `nn-pay-${opts.bookingId}${opts.attempt ? `-${opts.attempt}` : ""}`
    );
    return json.payments;
  } catch (err) {
    // Same key used before (a retry after a dropped connection): GoCardless
    // already made that payment, so hand it back instead of failing.
    const existing = conflictingResourceId(err);
    if (!existing) throw err;
    const json = await gc<{ payments: Payment }>("GET", `/payments/${encodeURIComponent(existing)}`);
    return json.payments;
  }
}

/** The resource an idempotency-key conflict (409) points at, if that's what this error is. */
function conflictingResourceId(err: unknown): string | null {
  if (!(err instanceof GoCardlessError) || err.status !== 409 || !Array.isArray(err.details)) return null;
  for (const e of err.details as { reason?: string; links?: { conflicting_resource_id?: string } }[]) {
    if (e?.reason === "idempotent_creation_conflict" && e.links?.conflicting_resource_id) return e.links.conflicting_resource_id;
  }
  return null;
}

/** The mandate a payment was taken on (read only). */
export async function getPaymentMandate(paymentId: string): Promise<string | null> {
  const json = await gc<{ payments: { links?: { mandate?: string } } }>("GET", `/payments/${encodeURIComponent(paymentId)}`);
  return json.payments.links?.mandate ?? null;
}
