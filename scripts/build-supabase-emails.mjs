#!/usr/bin/env node
/**
 * Writes the five Supabase Auth email templates (lib/email/auth-templates.ts)
 * to emails/supabase/*.html, ready to paste into Supabase: Authentication →
 * Emails → Templates. Subjects are in emails/supabase/README.md.
 *
 *   npm run emails:supabase
 *
 * The logo and site link point at AUTH_EMAIL_SITE_URL, the live site
 * (https://nelly-and-nova-website.vercel.app until the domain moves).
 * `npm run test:emails` fails if these files are out of date.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAuthTemplates, AUTH_DIR } from "./supabase-emails-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, AUTH_DIR);
mkdirSync(dir, { recursive: true });
for (const t of await loadAuthTemplates()) {
  writeFileSync(path.join(dir, t.file), t.html.trimEnd() + "\n");
  console.log(`✓ ${AUTH_DIR}/${t.file}  (${t.name}: "${t.subject}")`);
}
