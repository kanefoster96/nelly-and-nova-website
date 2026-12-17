import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { openPayByBank, PAY_BY_BANK_RETURN, pounds, refreshPayByBank, type PaymentStatus } from "@/data/sessions";
import { hapticError, hapticSuccess } from "@/lib/haptics";
import { useInFlight } from "@/lib/use-in-flight";
import { colors } from "@/theme";

/**
 * "Pay now by bank" for one one-off 1-1: GoCardless's secure page (Instant
 * Bank Pay) in the in-app browser sheet, through the website
 * (app/api/sessions/pay-by-bank). Back in the app (the sheet closing, or
 * GoCardless's page handing back through the website's /pay-by-bank/done)
 * it asks GoCardless where the payment has got to and calls onChanged.
 * One tap at a time: a double tap never opens two pages, and the website
 * makes sure there's only ever one payment for the session.
 */
export function PayByBankButton({
  bookingId,
  amountPence,
  member,
  onChanged,
}: {
  bookingId: string;
  amountPence?: number | null;
  /** Shows "member price" next to the amount. */
  member?: boolean;
  onChanged: (paymentStatus: PaymentStatus | null, message: string | null) => void;
}) {
  const guard = useInFlight();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pay = () =>
    guard(async () => {
      setError(null);
      setBusy(true);
      try {
        const r = await openPayByBank(bookingId);
        if (r.url) await WebBrowser.openAuthSessionAsync(r.url, PAY_BY_BANK_RETURN);
        const latest = await refreshPayByBank(bookingId);
        const status = (latest?.paymentStatus ?? (r.done ? (r.paymentStatus as PaymentStatus | undefined) : null) ?? null) as PaymentStatus | null;
        if (status === "paid" || status === "pending") hapticSuccess();
        onChanged(
          status,
          status === "paid"
            ? "Paid. Thank you!"
            : status === "pending"
              ? "Thank you! Your payment is on its way and shows as paid once it arrives."
              : status === "failed"
                ? "That payment didn't go through, so nothing was taken. You can try again."
                : null,
        );
      } catch (e) {
        hapticError();
        setError(e instanceof Error ? e.message : "Couldn't open your bank payment. Please try again.");
      } finally {
        setBusy(false);
      }
    });

  const amount = amountPence ? `${pounds(amountPence)}${member ? " member price" : ""}` : null;

  return (
    <View>
      <Pressable
        onPress={pay}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={amount ? `Pay now by bank, ${amount}` : "Pay now by bank"}
        style={({ pressed }) => ({
          minHeight: 48,
          borderRadius: 999,
          backgroundColor: colors.accent,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          paddingHorizontal: 18,
          opacity: busy ? 0.6 : pressed ? 0.85 : 1,
        })}
      >
        {busy ? (
          <ActivityIndicator color={colors.accentForeground} />
        ) : (
          <>
            <Ionicons name="lock-closed-outline" size={16} color={colors.accentForeground} />
            <Text style={{ color: colors.accentForeground, fontSize: 15, fontWeight: "700" }}>Pay now by bank</Text>
            {amount && <Text style={{ color: colors.accentForeground, fontSize: 15, opacity: 0.7 }}>{amount}</Text>}
          </>
        )}
      </Pressable>
      {error && <Text style={{ color: colors.danger, fontSize: 13, marginTop: 6 }}>{error}</Text>}
    </View>
  );
}
