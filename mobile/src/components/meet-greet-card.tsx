import { useRouter } from "expo-router";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";

import { Pressable } from "@/components/pressable";
import { supabase } from "@/lib/supabase";
import { useAsync } from "@/lib/useAsync";
import { colors, glass, GLASS_BORDER } from "@/theme";

type MeetGreet = {
  status: "new" | "meet_greet_booked" | "onboarding";
  service: string | null;
  dogNames: string | null;
  meetGreetAt: string | null;
  meetGreetNotes: string | null;
  /** Where it is, when the trainer booked it from a day. */
  meetGreetAddress?: string | null;
  joinToken: string | null;
} | null;

async function loadMeetGreet(): Promise<MeetGreet> {
  const { data } = await supabase.rpc("nn_my_meet_greet");
  return (data as MeetGreet) ?? null;
}

/**
 * Their request and free meet & greet, at the top of the Profile tab (where a
 * new owner lands after logging in, app/index.tsx): the Nelly & Nova version
 * of Kanvas's free trial card. Request received → meet & greet booked (day,
 * time in London, and where), with a button straight into the chat. Hidden
 * when there's nothing open. `statuses` limits which stages it shows: the
 * Profile tab leaves out "onboarding", which its set-up checklist covers.
 */
export function MeetGreetCard({ statuses, style }: { statuses?: NonNullable<MeetGreet>["status"][]; style?: StyleProp<ViewStyle> } = {}) {
  const router = useRouter();
  const { data: mg } = useAsync(loadMeetGreet);
  if (!mg || (statuses && !statuses.includes(mg.status))) return null;

  const dog = (mg.dogNames ?? "your dog").replace(/, ([^,]*)$/, " & $1");
  const when = mg.meetGreetAt
    ? new Date(mg.meetGreetAt).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })
    : null;
  // Only Full Day Training starts with a meet & greet; 1-1 and Online go straight to a chat.
  const isDayTraining = mg.service === "Full Day Training";
  const title = mg.status === "new" ? "Request received" : mg.status === "meet_greet_booked" ? when ?? "Booked" : "Let's get you set up";
  const body =
    mg.status === "new"
      ? isDayTraining
        ? `We'll be in touch to ask a few questions and book a day to meet ${dog}.`
        : `We'll be in touch to chat about ${dog} and get you started.`
      : mg.status === "meet_greet_booked"
        ? `We're looking forward to meeting ${dog}.${mg.meetGreetAddress ? `\n\nWhere: ${mg.meetGreetAddress}` : ""}${mg.meetGreetNotes ? `\n\n${mg.meetGreetNotes}` : ""}`
        : `Set up your Direct Debit and register ${dog} before your first session.`;

  return (
    <View style={[{ borderRadius: 20, borderWidth: 1, ...GLASS_BORDER, backgroundColor: colors.surface, padding: 18, gap: 6 }, style]}>
      <Text style={{ color: colors.muted, fontSize: 11, fontWeight: "700", letterSpacing: 2.5 }}>{isDayTraining ? "YOUR FREE MEET & GREET" : "YOUR REQUEST"}</Text>
      <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "700" }}>{title}</Text>
      <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>{body}</Text>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
        {mg.status === "onboarding" && mg.joinToken && (
          <Pressable
            // The set-up checklist, in the app on the Profile tab.
            onPress={() => router.push("/dog")}
            style={{ height: 40, borderRadius: 20, paddingHorizontal: 18, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ color: colors.accentForeground, fontWeight: "700" }}>Finish setting up</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => router.push("/chat")}
          style={{ height: 40, borderRadius: 20, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", ...glass }}
        >
          <Text style={{ color: colors.foreground, fontWeight: "600" }}>Message us</Text>
        </Pressable>
      </View>
    </View>
  );
}
