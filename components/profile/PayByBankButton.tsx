"use client";

import { useEffect, useRef, useState } from "react";

/**
 * "Pay now by bank" for one one-off 1-1 on the website: asks
 * app/api/sessions/pay-by-bank (signed in by cookie) for GoCardless's
 * secure page and goes there. One request at a time, so a double click
 * never opens two; the server makes sure there's only ever one payment.
 */
export function PayByBankButton({ bookingId, label }: { bookingId: string; label: string }) {
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Back from GoCardless's page with the browser's Back button: the page can
  // come back from the browser's cache still showing "Opening…". Reload it,
  // so the button works again and the payment shows where it's got to.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  async function pay() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/sessions/pay-by-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, action: "open", from: "web" }),
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string; done?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error || "Something went wrong. Please try again.");
      if (json.url) {
        window.location.assign(json.url);
        return; // leaving the page: stay busy
      }
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="shrink-0 text-right">
      <button
        type="button"
        onClick={pay}
        disabled={loading}
        className="rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {loading ? "Opening…" : label}
      </button>
      {error && <p className="mt-1 max-w-[14rem] text-xs text-paper/70">{error}</p>}
    </div>
  );
}
