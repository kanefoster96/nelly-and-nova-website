# Supabase Auth emails

The five emails Supabase sends itself, in the same dark design as every other
Nelly & Nova email. Made from `lib/email/auth-templates.ts`: change the wording
there, run `npm run emails:supabase`, then paste the files again.
`npm run test:emails` fails if these files are out of date.

## Paste into Supabase

Supabase dashboard → project `kqreuupspgifbhhxpfxu` → **Authentication → Emails → Templates**.
For each template: set the subject, switch the body to source/HTML, replace it
with the whole file, and save.

| Supabase template | Subject | File |
|---|---|---|
| Confirm signup | Confirm your email \| Nelly & Nova | `emails/supabase/confirm-signup.html` |
| Invite user | You're invited to Nelly & Nova | `emails/supabase/invite-user.html` |
| Magic link | Your Nelly & Nova login link | `emails/supabase/magic-link.html` |
| Change email address | Confirm your new email \| Nelly & Nova | `emails/supabase/change-email-address.html` |
| Reset password | Reset your password \| Nelly & Nova | `emails/supabase/reset-password.html` |

(The subject is written with a plain `|`; the `\|` above is only for this table.)

## Placeholders

Supabase fills these in when it sends: `{{ .ConfirmationURL }}` (every button
and the "copy this link" line), `{{ .Email }}` (every template) and
`{{ .NewEmail }}` (Change email address). The website handles both kinds of
link Supabase makes (`/auth/confirm` and `/reset-password`).

## After the domain moves

The logo and site link point at `https://nelly-and-nova-website.vercel.app`.
Once nellyandnova.co.uk points at Vercel, run
`AUTH_EMAIL_SITE_URL=https://www.nellyandnova.co.uk npm run emails:supabase`
and paste the five files again.
