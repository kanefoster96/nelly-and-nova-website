/**
 * Prices for confirmation dialogs, derived from the booking config so the
 * numbers stay in one place.
 */
import { booking } from "@/config/booking";
import { defaultSessionPrice } from "@/lib/sessions/prices";

export function money(n: number): string {
  return `£${n}`;
}

/**
 * Per-session price for an extra booking of a service (single day / session).
 * `member`: the booker has a membership, so it's the member price (a Full
 * Day £60, a 1-1 £90), as lib/sessions/prices.ts defaultSessionPrice.
 */
export function extraSessionPrice(serviceLabel: string, member = false): number {
  const svc = booking.services.find((s) => s.label === serviceLabel);
  if (!svc) return 0;
  if (member && (svc.value === "walk-train" || svc.value === "one-to-one")) {
    return defaultSessionPrice(svc.value === "one-to-one" ? "one_to_one" : "full_day", true) / 100;
  }
  const bt = svc.bookingTypes.find((b) => b.unit === "day" || b.unit === "session") ?? svc.bookingTypes[0];
  return bt.base;
}

/** Recurring price for a membership, e.g. { amount: 60, unit: "week" }. */
export function recurringPrice(serviceLabel = "Full Day Training"): { amount: number; unit: string } {
  const svc = booking.services.find((s) => s.label === serviceLabel);
  const bt = svc?.bookingTypes.find((b) => b.unit === "week") ?? svc?.bookingTypes[0];
  return bt ? { amount: bt.base, unit: bt.unit } : { amount: 0, unit: "week" };
}

export function recurringPriceLabel(serviceLabel = "Full Day Training"): string {
  const p = recurringPrice(serviceLabel);
  return `${money(p.amount)} per ${p.unit}`;
}
