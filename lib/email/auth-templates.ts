/**
 * Supabase Auth emails
 * --------------------
 * The five emails Supabase itself sends (confirm signup, invite, magic link,
 * change of email, reset password), in the same design as every other
 * Nelly & Nova email. Supabase fills in the {{ .ConfirmationURL }},
 * {{ .Email }} and {{ .NewEmail }} placeholders when it sends them.
 *
 * These aren't sent by the website: `npm run emails:supabase` writes them to
 * emails/supabase/*.html, which are pasted into Supabase (Authentication →
 * Emails → Templates), with the subjects in emails/supabase/README.md. The
 * logo and links point at AUTH_EMAIL_SITE_URL (the live site), so build them
 * again after the domain moves.
 */
import {
  CONTACT_EMAIL,
  SUPABASE_CONFIRMATION_URL,
  button,
  emailDocument,
  html,
  signoff,
  smallPrint,
  steps,
  strong,
} from "./design";

const EMAIL = "{{ .Email }}";
const NEW_EMAIL = "{{ .NewEmail }}";

export const AUTH_FOOTER_NOTE = `You're getting this email because of your Nelly & Nova account. Questions? Email ${CONTACT_EMAIL}.`;

export type AuthTemplate = {
  /** Supabase's name for the template, as in its dashboard. */
  name: "Confirm signup" | "Invite user" | "Magic link" | "Change email address" | "Reset password";
  /** File name under emails/supabase/. */
  file: string;
  subject: string;
  html: string;
};

/** "If the button doesn't work" line, with the same link written out. */
function fallbackLink() {
  return smallPrint(
    html`If the button doesn't work, copy this link into your browser:<br/><a href="${SUPABASE_CONFIRMATION_URL}" target="_blank" style="color:#b8b4ab;word-break:break-all;">${SUPABASE_CONFIRMATION_URL}</a>`
  );
}

export function confirmSignup(): AuthTemplate {
  return {
    name: "Confirm signup",
    file: "confirm-signup.html",
    subject: "Confirm your email | Nelly & Nova",
    html: emailDocument({
      title: "Confirm your email",
      preheader: "One tap to finish setting up your Nelly & Nova account.",
      eyebrow: "Confirm your email",
      headline: "Welcome to Nelly & Nova",
      intro: html`Thanks for joining us. Tap the button below to confirm ${strong(EMAIL)} and finish setting up your account.`,
      blocks: [
        button("Confirm my email", SUPABASE_CONFIRMATION_URL),
        fallbackLink(),
        smallPrint("If you didn't create an account with us, you can ignore this email."),
        signoff(),
      ],
      footerNote: AUTH_FOOTER_NOTE,
    }),
  };
}

export function inviteUser(): AuthTemplate {
  return {
    name: "Invite user",
    file: "invite-user.html",
    subject: "You're invited to Nelly & Nova",
    html: emailDocument({
      title: "You're invited to Nelly & Nova",
      preheader: "Accept your invite and choose a password to get started.",
      eyebrow: "You're invited",
      headline: "Join Nelly & Nova",
      intro: html`We've set up a Nelly & Nova account for ${strong(EMAIL)}. Tap the button below to accept your invite and choose a password.`,
      blocks: [
        button("Accept my invite", SUPABASE_CONFIRMATION_URL),
        steps("Getting started", [
          { title: "Accept your invite" },
          { title: "Choose a password" },
          { title: "Open the Nelly & Nova app and log in" },
        ]),
        fallbackLink(),
        smallPrint("Not expecting this? You can ignore this email."),
        signoff(),
      ],
      footerNote: AUTH_FOOTER_NOTE,
    }),
  };
}

export function magicLink(): AuthTemplate {
  return {
    name: "Magic link",
    file: "magic-link.html",
    subject: "Your Nelly & Nova login link",
    html: emailDocument({
      title: "Your login link",
      preheader: "Tap to log in to your Nelly & Nova account.",
      eyebrow: "Log in",
      headline: "Your login link",
      intro: html`Tap the button below to log in to your Nelly & Nova account as ${strong(EMAIL)}. The link works once, for a short time.`,
      blocks: [
        button("Log me in", SUPABASE_CONFIRMATION_URL),
        fallbackLink(),
        smallPrint("If you didn't ask to log in, you can ignore this email. Your account is safe."),
        signoff(),
      ],
      footerNote: AUTH_FOOTER_NOTE,
    }),
  };
}

export function changeEmailAddress(): AuthTemplate {
  return {
    name: "Change email address",
    file: "change-email-address.html",
    subject: "Confirm your new email | Nelly & Nova",
    html: emailDocument({
      title: "Confirm your new email",
      preheader: "Confirm the new email for your Nelly & Nova account.",
      eyebrow: "Change of email",
      headline: "Confirm your new email",
      intro: html`We've had a request to change the email on your Nelly & Nova account from ${strong(EMAIL)} to ${strong(NEW_EMAIL)}. Tap the button below to confirm.`,
      blocks: [
        button("Confirm my new email", SUPABASE_CONFIRMATION_URL),
        fallbackLink(),
        smallPrint(`If you didn't ask for this, email us at ${CONTACT_EMAIL} and we'll look into it straight away.`),
        signoff("Thanks,"),
      ],
      footerNote: AUTH_FOOTER_NOTE,
    }),
  };
}

export function resetPassword(): AuthTemplate {
  return {
    name: "Reset password",
    file: "reset-password.html",
    subject: "Reset your password | Nelly & Nova",
    html: emailDocument({
      title: "Reset your password",
      preheader: "Choose a new password for your Nelly & Nova account.",
      eyebrow: "Reset password",
      headline: "Reset your password",
      intro: html`We've had a request to reset the password for ${strong(EMAIL)}. Tap the button below to choose a new one.`,
      blocks: [
        button("Choose a new password", SUPABASE_CONFIRMATION_URL),
        fallbackLink(),
        smallPrint("If you didn't ask for this, you can ignore this email. Your password won't change."),
        signoff("Thanks,"),
      ],
      footerNote: AUTH_FOOTER_NOTE,
    }),
  };
}

export const authTemplates = (): AuthTemplate[] => [confirmSignup(), inviteUser(), magicLink(), changeEmailAddress(), resetPassword()];
