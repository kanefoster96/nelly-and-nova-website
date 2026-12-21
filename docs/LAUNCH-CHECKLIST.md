# Nelly & Nova: launch checklist

Checked 17 and 18 December 2026 (read only for Vercel, Resend, Wix and DNS; nothing changed there).
Tick each box when it's done. Order matters: section 1 first, the domain move last.

## Already done

- [x] **Database:** every change is applied to the live Supabase project, including the 17 Dec bug fixes, check-in video retention (90 days), Pay by Bank and the 18 Dec bug fixes. The Pay by Bank test passed on the live database and rolled itself back.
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
  - Then change `CONTACT_FROM_EMAIL` in Vercel to `Nelly & Nova <charlotte@nellyandnova.co.uk>` and redeploy.
  - The 3 records are in GoDaddy (where the domain's DNS is): once Resend shows them verified, the change above is all that's left. Every customer email is already built and waiting to send:
    - from the forms: the meet & greet request copy (/book) and the contact form copy;
    - queued by the database in `email_outbox` (`20261224000000_customer_email_outbox.sql`), each once under its own key: dog registered, 1-1 booked, 1-1 paid by bank, cancellation confirmed, request confirmed, declined or new dates suggested;
    - from the evening job: the holiday reminders (a week before a closure in `config/site.ts`, and the evening before each dog's first missed session).
  - A queued email that can't send yet is tried again by the morning and evening jobs for up to a day (or until the session's date), so nothing old turns up after the switch.
- [x] **GoCardless webhook.** Endpoint `WE00002F0D2WMD` posts to `https://nelly-and-nova-website.vercel.app/api/webhooks/gocardless`; `GOCARDLESS_WEBHOOK_SECRET` is in Vercel (Production and Preview). Instant Bank Pay is switched on for the account.
- [x] **Pay by Bank and webhook retry database changes** (`20261218000000_pay_by_bank.sql`, `20261218010000_bug_fixes_2.sql`): applied and tested on the live database.
- [ ] **Redeploy production (the merge does this).** The live site was built before `GOCARDLESS_WEBHOOK_SECRET` was added, so until the next production deploy it can't verify GoCardless's webhooks and answers with an error. GoCardless retries failed webhooks for a while, so events from now until the merge should still arrive, but check GoCardless → Developers → Events afterwards and resend any that show as failed.
- [ ] **Supabase Authentication settings:**
  - **Emails → SMTP:** host `smtp.resend.com`, port 465, user `resend`, password = the Resend API key, sender `charlotte@nellyandnova.co.uk`, name `Nelly & Nova` (after Resend is verified).
  - **URL Configuration:** Site URL and Redirect URLs include `https://nelly-and-nova-website.vercel.app/auth/confirm`.
  - **Leaked password protection:** turn on (Supabase flagged it as off).
  - **Email templates:** check the confirm signup and reset password emails read well and come from Nelly & Nova once SMTP is set.
- [ ] **Merge the branch and publish the app update** (Claude, once you say go).
- [ ] **Test with a real non-trainer account** once email works: request form → meet & greet → Start onboarding → Direct Debit → register dog → homework → chat.

## 2. Nice to have before launch

- [ ] `APPLE_TEAM_ID` in Vercel (Apple Developer → Membership): email links then open the app instead of the website.
- [ ] `GOOGLE_PLACES_API_KEY` in Vercel: real Google reviews on the homepage and a working "Leave a review" link (sample reviews show until then; hide them if it isn't done).
- [ ] Real photos for the homepage cards (`config/media.ts`).
- [ ] Add `sitemap.xml` and `robots.txt` (both missing; Claude can add them).
- [x] GoCardless webhook hardening: an event is claimed, marked done only once handled, and marked failed (with a 500 reply) otherwise, so GoCardless's resend handles it again; done events are skipped. In the 18 Dec migration above.
- [ ] Check the Vercel plan allows the 3 daily crons (register reminders 9am, request reminders 8am, evening reminders 6pm UTC). The 9am one also deletes finished homework videos, day photos older than 90 days and check-in videos older than 90 days.
- [ ] `GOCARDLESS_WEBHOOK_SECRET` is also on Vercel **Preview**. Not harmful (GoCardless only calls production), but secrets are normally kept to Production only; remove it from Preview if you want to follow that rule.

## Pay by bank for one-off 1-1s (how it works)

Full Day and Online memberships, and a 1-1 membership's sessions, stay on Direct Debit (the trainer's Charge). A 1-1 booked on its own (£120, or £90 at the member price) is paid by bank with GoCardless Instant Bank Pay:

1. The owner books a 1-1 slot in the app. The sheet then shows **Pay now by bank** with the amount (or **Pay later**). The button stays on the session in Schedule and Profile (and on the website's Upcoming sessions) until it's paid.
2. Tapping it asks the website (`/api/sessions/pay-by-bank`) for GoCardless's secure page. The database locks the booking first, so a double tap, a second phone or a retry never makes a second payment request; an open request is reused. The amount always comes from the booking, never the phone.
3. The owner picks their bank and approves the payment in their banking app. GoCardless sends them to `/pay-by-bank/done`, which checks with GoCardless straight away and hands back to the app.
4. The booking goes **Payment pending**, then **Paid** when GoCardless confirms it (the webhook). Trainers get "💷 1-1 paid: <dog>". If it fails, the owner is told and can try again.
5. Trainers: the unpaid card shows **LINK SENT** while the owner has a link open. Charge, Mark paid and Waive wait until it's paid or the trainer taps **Cancel link** (so nobody can pay twice). A session charged by Direct Debit can't be paid by bank, and the other way round.

**Verified without a live payment:** the request matches GoCardless's docs (amount in pence, GBP, `scheme: "faster_payments"`), the webhook handles billing request fulfilled, cancelled and failed and payment created, submitted, confirmed, paid out, failed, cancelled and charged back, and the database rules were tested on the live database (double taps, retries, late or repeated messages, member and non member prices, Charge and Pay by Bank blocking each other).

**Known limits:** if a session is cancelled while its link is open, the owner can still pay through that link; trainers get a notice saying the session was cancelled, so refund it in GoCardless. On iPhone, if the bank sends the owner back to Safari instead of the app, they close GoCardless's sheet to return.

**First real one (check these):**
- [ ] Book a 1-1 with a real owner account and tap Pay now by bank: GoCardless's page shows "Nelly & Nova", the right amount and "1-1 Training, <dog> <date>".
- [ ] After paying, the app shows Payment pending or Paid within a minute, and trainers get the 💷 notification.
- [ ] In GoCardless the payment shows under Payments with metadata `source: nelly-and-nova-website` and the booking id.
- [ ] In Supabase the booking has `pay_by_bank_status = fulfilled`, `payment_method = pay_by_bank` and the `PM...` id. Developers → Events in GoCardless show the webhook answered 204.
- [ ] Close GoCardless's page without paying once: the app says nothing was paid and the button is still there.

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
