/** Shared by build-supabase-emails.mjs and test-emails.mjs. */
import { createJiti } from "jiti";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const AUTH_DIR = "emails/supabase";
/** Where the logo and site links in the Supabase emails point. */
export const AUTH_EMAIL_SITE_URL = process.env.AUTH_EMAIL_SITE_URL || "https://nelly-and-nova-website.vercel.app";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Renders the templates against AUTH_EMAIL_SITE_URL, in a fresh module load. */
export async function loadAuthTemplates() {
  const before = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = AUTH_EMAIL_SITE_URL;
  try {
    const jiti = createJiti(import.meta.url, { alias: { "@/": `${root}/` }, interopDefault: true, moduleCache: false });
    const mod = await jiti.import(`${root}/lib/email/auth-templates.ts`);
    return mod.authTemplates();
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = before;
  }
}
