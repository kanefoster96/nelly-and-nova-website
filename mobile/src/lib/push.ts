import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { router, useRootNavigationState } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";

import { supabase } from "@/lib/supabase";

/**
 * Push notifications (Expo push service), the Kanvas way. Once someone is
 * signed in we ask permission and register this phone (nn_push_register:
 * a row in push_tokens, so every phone on an account gets its pushes), and
 * the website sends to it: a reply in chat, a new meet & greet form, a
 * check in, a payment, and the rest (lib/push/send.ts on the website).
 * Signing out drops this phone (unregisterPush), so a phone that's handed
 * on stops getting that account's notifications.
 *
 * Each notification can carry `data.path` (an app route such as
 * "/onboarding/<id>" or "/conversation/<id>"), opened when it's tapped:
 * from a closed app (once the app has started and someone is signed in),
 * from the background, or while it's open.
 */

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let registeredToken: string | null = null;

async function saveToken(token: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("nn_push_register", { p_token: token, p_platform: Platform.OS === "android" ? "android" : "ios" });
  // Before the 23 Dec database update: the one-phone column.
  if (error) await supabase.from("profiles").update({ push_token: token }).eq("id", userId);
  registeredToken = token;
}

/** Ask for permission (if it can still be asked) and register this phone. The owners' welcome calls it from "Allow notifications". */
export async function registerToken(userId: string): Promise<void> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Nelly & Nova",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const existing = await Notifications.getPermissionsAsync();
  let granted = existing.granted;
  if (!granted && existing.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return;

  const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  if (!projectId) return;
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await saveToken(token, userId);
}

/** Before signing out: stop this phone getting the account's notifications. Best-effort, quick. */
export async function unregisterPush(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  await Promise.race([
    supabase.rpc("nn_push_unregister", { p_token: token }).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 2500)),
  ]).catch(() => {});
}

const opened = new Set<string>();

function pathOf(response: Notifications.NotificationResponse | null | undefined): { id: string; path: string } | null {
  if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
  const id = response.notification.request.identifier;
  const path = response.notification.request.content.data?.path;
  if (opened.has(id) || typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return null;
  return { id, path };
}

/** Call once, inside the signed-in part of the app. */
export function usePushNotifications(userId: string | null | undefined) {
  // Register this phone, again whenever the app comes back to the front
  // (permission turned on in Settings) or Expo hands it a new token.
  useEffect(() => {
    if (!userId) return;
    const register = () => registerToken(userId).catch((err) => console.warn("Push registration failed", err));
    register();
    const appState = AppState.addEventListener("change", (s) => {
      if (s === "active") register();
    });
    const tokens = Notifications.addPushTokenListener(() => register());
    return () => {
      appState.remove();
      tokens.remove();
    };
  }, [userId]);

  // Taps. A tap can arrive before the screens are ready (the app was closed):
  // it waits here until the navigator is mounted, then opens.
  const nav = useRootNavigationState();
  const ready = Boolean(nav?.key);
  const waiting = useRef<{ id: string; path: string } | null>(null);

  useEffect(() => {
    const open = (target: { id: string; path: string } | null) => {
      if (!target) return;
      if (!ready) {
        waiting.current = target;
        return;
      }
      opened.add(target.id);
      waiting.current = null;
      // After this frame, so a redirect from the start screen doesn't land on top of it.
      setTimeout(() => router.push(target.path as never), 0);
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    };
    if (waiting.current) open(waiting.current);
    // Opened by tapping a notification while the app was closed…
    Notifications.getLastNotificationResponseAsync()
      .then((r) => open(pathOf(r)))
      .catch(() => {});
    // …or while it was in the background or open.
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(pathOf(r)));
    return () => sub.remove();
  }, [ready]);
}
