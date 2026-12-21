import { config } from "@/lib/config";
import { rememberLink } from "@/lib/pending-link";

/**
 * Every link that opens the app passes through here first (expo-router's
 * +native-intent). The "Set up my account" / "Reset my password" email's
 * button — https://<site>/app-setup?e=…&t=…&a=… as a Universal Link, or
 * nellyandnova://app-setup?… from the website's /app-setup page — becomes
 * the "Create a password" screen with its one-use ticket. A set-up link
 * (/join/<token>) opens the Profile tab's checklist and /waiver?dog=<id>
 * the register form. The welcome email's "Open the Nelly & Nova App" (/app)
 * opens the app's start screen, and a report card email (/profile/reports)
 * the Profile tab, where the latest report card is. Everything else passes
 * through untouched. Never throws: the app would fail to open.
 *
 * Opened while signed out, the sign in screens come first and the link's
 * screen opens straight after logging in (lib/pending-link.ts). The same
 * addresses are listed in the website's Universal Links file
 * (app/.well-known/apple-app-site-association/route.ts).
 */
const SITE_HOST = (() => {
  try {
    return new URL(config.siteUrl).host;
  } catch {
    return "";
  }
})();
const KNOWN_HOSTS = new Set([SITE_HOST, "nellyandnova.co.uk", "www.nellyandnova.co.uk", "nelly-and-nova-website.vercel.app"]);

function readParams(query: string): URLSearchParams {
  return new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
}

/** A screen behind sign in: kept for after logging in if they aren't yet. */
function signedInOnly(href: string): string {
  rememberLink(href);
  return href;
}

export function redirectSystemPath({ path }: { path: string | null; initial: boolean }): string | null {
  if (!path) return path;
  try {
    let pathname = "";
    let query = "";
    const schemeMatch = path.match(/^nellyandnova:\/\/([^?]*)(\?.*)?$/);
    const webMatch = path.match(/^https?:\/\/([^/?#]+)([^?#]*)(\?[^#]*)?/);
    if (schemeMatch) {
      pathname = `/${schemeMatch[1]}`;
      query = schemeMatch[2] ?? "";
    } else if (webMatch && KNOWN_HOSTS.has(webMatch[1])) {
      pathname = webMatch[2] || "/";
      query = webMatch[3] ?? "";
    } else if (path.startsWith("/")) {
      const i = path.indexOf("?");
      pathname = i === -1 ? path : path.slice(0, i);
      query = i === -1 ? "" : path.slice(i);
    } else {
      return path;
    }
    const page = pathname.replace(/(.)\/$/, "$1");
    // The website's "get the app" page: the app's own start screen.
    if (page === "/app") return "/";
    // The website's set-up checklist, consent form and report cards have app versions.
    if (/^\/join\/[^/]+$/.test(page)) return signedInOnly("/dog");
    if (page === "/profile/reports") return signedInOnly("/dog");
    if (page === "/waiver") {
      const dog = readParams(query).get("dog") ?? "";
      return signedInOnly(/^[0-9a-f-]{36}$/i.test(dog) ? `/register/${dog}` : "/register");
    }
    if (page === "/app-setup") {
      const q = readParams(query);
      const next = new URLSearchParams({ email: q.get("e") ?? "", ticket: q.get("t") ?? "", account: q.get("a") ?? "" });
      return `/create-password?${next.toString()}`;
    }
    return path;
  } catch {
    return "/";
  }
}
