import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/sessions/prices";
import { formatSessionDate } from "@/lib/schedule/sessions";
import { PayByBankButton } from "./PayByBankButton";

type Row = {
  id: string;
  on_date: string;
  start_time: string | null;
  payment_status: string | null;
  amount_pence: number | null;
  pay_by_bank_status: string | null;
  dogs: { name: string } | { name: string }[] | null;
};

function clock(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

/**
 * The signed-in owner's one-off 1-1s with something to show about paying:
 * unpaid ones (with "Pay now by bank"), payments on their way, and paid
 * ones still to come. Nothing at all when there are none.
 */
export async function OneToOnePayments({ todayISO }: { todayISO: string }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("bookings")
    .select("id, on_date, start_time, payment_status, amount_pence, pay_by_bank_status, dogs(name)")
    .eq("account_id", user.id)
    .eq("kind", "one_to_one")
    .is("placement_id", null)
    .is("cancelled_at", null)
    .order("on_date")
    .limit(50);
  if (error) return null;
  const today = todayISO.slice(0, 10);
  const rows = ((data ?? []) as unknown as Row[]).filter(
    (r) => r.payment_status === "unpaid" || r.payment_status === "failed" || r.payment_status === "pending" || (r.payment_status === "paid" && r.on_date >= today)
  );
  if (rows.length === 0) return null;

  return (
    <div className="mb-8">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-paper-dim">Your one to one sessions</p>
      <ul className="space-y-2">
        {rows.map((r) => {
          const dog = Array.isArray(r.dogs) ? r.dogs[0] : r.dogs;
          const toPay = r.payment_status === "unpaid" || r.payment_status === "failed";
          const amount = r.amount_pence ? formatPence(r.amount_pence) : null;
          const status = toPay ? (r.payment_status === "failed" ? "Payment didn't go through" : "Unpaid") : r.payment_status === "pending" ? "Payment pending" : "Paid";
          return (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-paper">
                  {formatSessionDate(r.on_date)}
                  {r.start_time ? `, ${clock(r.start_time)}` : ""}
                </p>
                <p className="text-xs text-paper-dim">
                  One to One Training{dog?.name ? ` · ${dog.name}` : ""} · {status}
                </p>
              </div>
              {toPay && <PayByBankButton bookingId={r.id} label={amount ? `Pay ${amount} by bank` : "Pay now by bank"} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
