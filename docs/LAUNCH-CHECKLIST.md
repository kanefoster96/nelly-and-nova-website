# Nelly & Nova: launch checklist

Checked 17 December 2026 (read only, nothing changed in Vercel, Resend, Wix or DNS).
Tick each box when it's done. Order matters: section 1 first, the domain move last.

## Already done

- [x] **Database:** every change is applied to the live Supabase project, including the 17 Dec bug fixes. Checked one by one.
- [x] **Website and app bug pass:**
  - no double taps or double submits;
  - Charge can't take a payment twice;
  - reminders can't send twice;
  - right days (Mon to Thu, 5 dogs) and prices (£60/£85, £120/£90, £25);
  - no dashes in customer copy.

  All on the branch `claude/awesome-pasteur-m8jeyo`, not yet merged.
- [x] **Vercel settings already set:** Supabase (URL, public key, secret key), Resend key, where enquiries go, GoCardless (live token, live mode, relay secret), cron secret.

## 1. Before real customers use it

- [ ] **Verify the email domain in Resend** (the Nelly & Nova Resend account).
  - Until this is done, every email only reaches charlotte@nellyandnova.co.uk, including app log-in links, request confirmations and reminders.
  - Resend → Domains → Add domain `nellyandnova.co.uk` (region Ireland) → add the DNS records it shows **in Wix for now** → Verify.
  - Then change `CONTACT_FROM_EMAIL` in Vercel to `Nelly & Nova <hello@nellyandnova.co.uk>` and redeploy.
- [ ] **GoCardless webhook.**
  - Without it, Direct Debit and payment statuses never update on their own.
  - GoCardless → Developers → Webhook endpoints → Create, URL `https://nelly-and-nova-website.vercel.app/api/webhooks/gocardless`.
  - Copy the secret into Vercel as `GOCARDLESS_WEBHOOK_SECRET` (Production, Sensitive) → redeploy.
- [ ] **Supabase Authentication settings:**
  - **Emails → SMTP:** host `smtp.resend.com`, port 465, user `resend`, password = the Resend API key, sender `hello@nellyandnova.co.uk`, name `Nelly & Nova` (after Resend is verified).
  - **URL Configuration:** Site URL and Redirect URLs include `https://nelly-and-nova-website.vercel.app/auth/confirm`.
  - **Leaked password protection:** turn on (Supabase flagged it as off).
- [ ] **Merge the branch and publish the app update** (Claude, once you say go).
- [ ] **Test with a real non-trainer account** once email works: request form → meet & greet → Start onboarding → Direct Debit → register dog → homework → chat.

## 2. Nice to have before launch

- [ ] `APPLE_TEAM_ID` in Vercel (Apple Developer → Membership): email links then open the app instead of the website.
- [ ] `GOOGLE_PLACES_API_KEY` in Vercel: real Google reviews on the homepage and a working "Leave a review" link (sample reviews show until then; hide them if it isn't done).
- [ ] Real photos for the homepage cards (`config/media.ts`).
- [ ] Add `sitemap.xml` and `robots.txt` (both missing; Claude can add them).
- [ ] GoCardless webhook hardening: if handling an event fails, a resend is currently skipped (Claude can fix this with one small database function).
- [ ] Check the Vercel plan allows the 3 daily crons (register reminders 9am, request reminders 8am, evening reminders 6pm UTC).

## 3. Moving nellyandnova.co.uk from Wix (do last)

Don't cancel Wix until the new site is live on the domain and email is confirmed working.

1. **Find out where your email lives first.** charlotte@nellyandnova.co.uk must keep working. Note the domain's current **MX records** (and any SPF/TXT records) in Wix. They must stay exactly as they are wherever the DNS ends up.
2. **Vercel → Project → Settings → Domains:** add `nellyandnova.co.uk` and `www.nellyandnova.co.uk`. Vercel shows the records it needs (an A record for the bare domain and a CNAME for www).
3. **Change the DNS** (either in Wix, or by moving the nameservers to Vercel or another host), keeping the MX, SPF and Resend records.
4. **Then update:**
   - [ ] Vercel `NEXT_PUBLIC_SITE_URL` = `https://www.nellyandnova.co.uk` (email links and report cards use it) → redeploy.
   - [ ] Supabase Redirect URLs: add the new `https://www.nellyandnova.co.uk/auth/confirm` (keep the old one).
   - [ ] GoCardless webhook URL → the new domain.
   - [ ] App: set the website address in the app to the new domain (an over-the-air update; the app already accepts links from nellyandnova.co.uk).
   - [ ] Resend: nothing changes if its DNS records were kept.
5. Keep the vercel.app address working too; old links and the installed app keep using it until updated.

## 4. App Store

- [ ] Add yourself as a TestFlight tester (Internal Testing group).
- [ ] App Store listing (screenshots, description, privacy details) and submission.
- [ ] Next native build, only with your go-ahead: photo resizing before upload, and Google Maps as a directions option.

## Things to decide

- **Hyphenated words in customer copy:** 1-1, one-off, pick-up, drop-off, check-in, set-up, sign-up, hands-on, in-person, day-to-day and others. Dashes used as punctuation are all gone; these hyphens are inside words. Change any?
- **Check-in videos** are kept for now. Delete them after 30 days, like homework videos?
