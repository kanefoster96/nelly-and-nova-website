/**
 * A link that opened the app while nobody was signed in (an email button, a
 * Universal Link or nellyandnova://). The sign in screens come first; once
 * they've logged in, "/" (app/index.tsx) or the first launch welcome opens
 * this instead of the usual start screen, so the link still takes them where
 * it said. Kept in memory only, for 30 minutes, and used once.
 */
const MAX_AGE_MS = 30 * 60 * 1000;

let pending: { href: string; at: number } | null = null;
let signedIn: boolean | null = null;

/** AuthProvider tells us who's signed in, so a link opened while signed in isn't kept. */
export function setSignedIn(value: boolean) {
  signedIn = value;
}

/** From +native-intent: keep `href` for after login, unless they're already signed in. */
export function rememberLink(href: string) {
  if (signedIn === true) return;
  pending = { href, at: Date.now() };
}

/** The kept link, once (null if none, or it's old). */
export function takePendingLink(): string | null {
  const p = pending;
  pending = null;
  if (!p || Date.now() - p.at > MAX_AGE_MS) return null;
  return p.href;
}

/** The app has reached the link's screen by itself (they were signed in): nothing to keep. */
export function clearPendingIfAt(pathname: string) {
  if (pending && pending.href.split("?")[0] === pathname) pending = null;
}
