import type { Metadata } from "next";
import Link from "next/link";
import { gocardlessConfigured } from "@/lib/gocardless/client";
import { refreshPayByBank } from "@/lib/gocardless/record";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { pushNotices } from "@/lib/sessions/push";
import { sendQueuedEmails } from "@/lib/email/outbox";
import { BackToApp } from "@/app/direct-debit/done/BackToApp";

export const metadata: Metadata = {
  title: "Pay by bank",
  robots: { index: false, follow: false },
};

const APP_URL = "nellyandnova://dog?pbb=done";

/**
 * Where GoCardless sends an owner after paying for a 1-1 by bank
 * (app/api/sessions/pay-by-bank). It asks GoCardless once where the payment
 * has got to and saves it, so the app shows it straight away without
 * waiting for the webhook, then hands back to the app (like
 * /direct-debit/done). `from=web`: they started on the website, so the
 * button goes back to their sessions instead. `left=1`: they closed
 * GoCardless's page without paying.
 */
export default async function PayByBankDonePage({ searchParams }: { searchParams: Promise<{ br?: string; left?: string; from?: string }> }) {
  const { br = "", left, from } = await searchParams;
  const web = from === "web";
  let state: "paid" | "pending" | "failed" | "waiting" | "left" = left ? "left" : "waiting";
  // Only ever a GoCardless billing request id; nn_gc_bank_payment only updates requests the site made.
  if (!left && /^BRQ[0-9A-Z]{6,40}$/.test(br) && gocardlessConfigured()) {
    try {
      const r = await refreshPayByBank(br);
      if (r?.kind === "booking") {
        if (r.paymentStatus === "paid" || r.paymentStatus === "pending" || r.paymentStatus === "failed") state = r.paymentStatus;
        if (r.notices.length && adminConfigured()) await pushNotices(createAdminClient(), r.notices, null);
        // The "payment received" email, if the payment is in (queued once by the database).
        if (r.paymentStatus === "paid" && adminConfigured()) await sendQueuedEmails(createAdminClient(), { limit: 5 });
      }
    } catch (err) {
      console.error("pay-by-bank done: refresh failed", err);
    }
  }

  const heading = { paid: "Paid", pending: "Thank you", waiting: "Thank you", failed: "Not paid", left: "No problem" }[state];
  const text = {
    paid: "Your 1-1 session is paid. See you there!",
    pending: "Your payment is on its way from your bank. It shows as paid as soon as it arrives, usually within a few minutes.",
    waiting: "If you approved the payment at your bank, it shows as paid within a few minutes.",
    failed: "That payment didn't go through, so nothing was taken. You can try again from your schedule.",
    left: "Nothing has been paid. You can pay for your 1-1 session from your schedule whenever you're ready.",
  }[state];

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center bg-ink px-6 py-16">
      <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-paper/60">Nelly &amp; Nova</p>
      <h1 className="display-heading mt-3 text-4xl uppercase text-paper">{heading}</h1>
      <p className="mt-4 text-paper/70">{text}</p>
      {web ? (
        <Link
          href="/profile/sessions"
          className="mt-8 inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-6 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-90"
        >
          Back to my sessions
        </Link>
      ) : (
        <>
          <BackToApp href={APP_URL} />
          <p className="mt-6 text-sm text-paper-dim">
            Not using the app?{" "}
            <Link href="/profile/sessions" className="underline underline-offset-4">
              Go to your sessions
            </Link>
            .
          </p>
        </>
      )}
    </main>
  );
}
