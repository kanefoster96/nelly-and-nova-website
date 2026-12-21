import { Alert } from "react-native";

import { PrimaryButton } from "@/components/ui";
import { unregisterPush } from "@/lib/push";
import { supabase } from "@/lib/supabase";

/**
 * Asks which one you mean: Supabase's default signOut() is global and would
 * also sign you out of the website and every other device.
 */
/** This phone stops getting the account's notifications first (lib/push.ts). */
async function signOut(scope: "global" | "local") {
  await unregisterPush();
  await supabase.auth.signOut({ scope });
}

export function SignOutButton() {
  function confirmSignOut() {
    Alert.alert("Sign out", "Just this device, or everywhere you're signed in?", [
      { text: "Cancel", style: "cancel" },
      { text: "All devices", style: "destructive", onPress: () => void signOut("global") },
      { text: "This device", onPress: () => void signOut("local") },
    ]);
  }
  return <PrimaryButton title="Sign Out" onPress={confirmSignOut} />;
}
