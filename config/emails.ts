/**
 * Email settings Kane can change without touching the templates.
 * --------------------------------------------------------------
 * GIFs and photos in emails
 * Each email with a 16:9 media slot (464 x 261 px, shown at 520px wide on a
 * computer and full width on a phone) reads its picture from here. Paste a
 * public https link to a GIF, JPG or PNG between the quotes, or set the
 * matching environment variable in Vercel (Production), which wins if both
 * are set. Leave it empty and the slot is left out of the email cleanly.
 *
 * Tips: keep GIFs under about 1MB so they load quickly on phones, and make
 * them 928 x 522 px (twice the slot) so they stay sharp. Put the file in
 * public/brand/email/ and use "/brand/email/your-file.gif": a link starting
 * with "/" is turned into the website's full address automatically.
 */
export const emailMedia = {
  /** Online Training welcome email: the welcome GIF or training clip. */
  onlineWelcome: {
    url: process.env.EMAIL_ONLINE_WELCOME_MEDIA_URL || "",
    alt: "A Nelly & Nova trainer working with a happy dog",
  },
};

/** Where the "Open the Nelly & Nova App" buttons go (the /app page picks the right store). */
export const APP_PATH = "/app";
