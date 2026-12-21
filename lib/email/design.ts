/**
 * Nelly & Nova email design system ("Version 1, Clean & Modular").
 * -----------------------------------------------------------------
 * Every email is one rounded dark card on a near black page, matching the
 * website: an NN logo header with a small spaced out label, a bold headline,
 * a warm intro, then blocks (button, GIF or photo, three tiles, numbered
 * steps, a tip, details), and a short footer.
 *
 * Email apps only understand old fashioned HTML, so this is tables with the
 * styles written inline. The <style> block only adds extras: the phone layout
 * (tiles stack into one column under 540px) and the Outfit font where the
 * email app allows it. Everything still looks right without it.
 *
 * Escaping: build HTML with the `html` tag. Anything put into it with ${...}
 * is escaped (names, dog names, notes...) unless it is already HTML made by
 * these helpers. Plain strings passed to the blocks are escaped too.
 */
import { site, contact, hero } from "@/config/site";

// --- Palette (the website's warm monochrome) ---------------------------------

export const palette = {
  canvas: "#0a0a0a",
  card: "#121212",
  glow: "#0e1012",
  surface: "#1a1a1a",
  line: "#222222",
  hairline: "rgba(255,255,255,0.08)",
  heading: "#f5f2ea",
  body: "#b8b4ab",
  muted: "#8f8b83",
  button: "#ffffff",
  buttonText: "#0a0a0a",
} as const;

const FONT = "'Outfit','Helvetica Neue',Helvetica,Arial,sans-serif";

// --- Addresses ---------------------------------------------------------------

/**
 * The website's address, used for the logo, icons and links. It follows
 * NEXT_PUBLIC_SITE_URL, so emails switch to nellyandnova.co.uk the moment
 * that's set in Vercel; until then they use the Vercel address.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://nelly-and-nova-website.vercel.app").replace(/\/$/, "");

/** "/brand/x.png" → "https://…/brand/x.png". Full https links pass through. */
export function absoluteUrl(pathOrUrl: string): string {
  const v = pathOrUrl.trim();
  if (v.startsWith("/")) return `${SITE_URL}${v}`;
  return v;
}

/** A link that's safe to put in an email: https (or http), mailto or tel only. */
/**
 * Supabase Auth's own link, filled in by Supabase when it sends a login,
 * confirm or reset email (lib/email/auth-templates.ts). The one placeholder a
 * button or link may use as is.
 */
export const SUPABASE_CONFIRMATION_URL = "{{ .ConfirmationURL }}";

/** The address customers write to (charlotte@nellyandnova.co.uk). */
export const CONTACT_EMAIL = contact.email;

export function safeUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  if (url === SUPABASE_CONFIRMATION_URL) return url;
  const v = absoluteUrl(url);
  return /^(https?:\/\/|mailto:|tel:)/i.test(v) ? v : null;
}

export const LOGO_URL = `${SITE_URL}/brand/nn-logo-white.png`;
export const iconUrl = (name: EmailIcon) => `${SITE_URL}/brand/email/icon-${name}.png`;
export type EmailIcon = "homework" | "chat" | "review";

// --- Safe HTML ---------------------------------------------------------------

/** HTML made by these helpers: put into `html` as is, never escaped twice. */
export class SafeHtml {
  constructor(readonly value: string) {}
  toString() {
    return this.value;
  }
}

type Part = SafeHtml | string | number | null | undefined | false | Part[];

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

function render(part: Part): string {
  if (part === null || part === undefined || part === false) return "";
  if (Array.isArray(part)) return part.map(render).join("");
  if (part instanceof SafeHtml) return part.value;
  return escapeHtml(String(part));
}

/** Tagged template: html`<p>Hi ${name}</p>` escapes `name`. */
export function html(strings: TemplateStringsArray, ...parts: Part[]): SafeHtml {
  let out = "";
  strings.forEach((s, i) => {
    out += s + (i < parts.length ? render(parts[i]) : "");
  });
  return new SafeHtml(out);
}

/** Bold, in the heading colour. */
export const strong = (text: string) => html`<strong style="color:${palette.heading};font-weight:600;">${text}</strong>`;

/** Plain text with line breaks kept (notes typed by a trainer). */
export const multiline = (text: string) => new SafeHtml(escapeHtml(text).replace(/\r?\n/g, "<br/>"));

/**
 * Dates and ranges made elsewhere ("2–9 Mar 2026") written without dashes,
 * as the customer copy has none: "2 to 9 Mar 2026".
 */
export function dashFree(text: string): string {
  return text.replace(/\s*[–—]\s*/g, " to ").replace(/\b(Drop|drop|Check|check|Pick|pick)-(off|in|up)\b/g, "$1 $2");
}

// --- Blocks --------------------------------------------------------------------

/** One full width row of the card, with the card's side padding. */
function row(inner: SafeHtml, bottom = 24): SafeHtml {
  return html`<tr><td class="nn-pad" style="padding:0 28px ${bottom}px 28px;">${inner}</td></tr>`;
}

const text = `font-family:${FONT};font-size:16px;line-height:1.6;color:${palette.body};`;

/** A paragraph of body text. Pass a string, or html`` for bold words. */
export function paragraph(content: SafeHtml | string, bottom = 16): SafeHtml {
  return row(html`<p style="margin:0;${text}">${content}</p>`, bottom);
}

/** The white pill button. Left out if the link isn't safe. */
export function button(label: string, href: string, bottom = 28): SafeHtml {
  const url = safeUrl(href);
  if (!url) return new SafeHtml("");
  return row(
    html`<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="nn-btn" style="border-collapse:separate;">
      <tr><td align="center" bgcolor="${palette.button}" style="border-radius:999px;background:${palette.button};">
        <a href="${url}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;line-height:1.2;font-weight:700;color:${palette.buttonText};text-decoration:none;border-radius:999px;">${label}</a>
      </td></tr>
    </table>`,
    bottom
  );
}

/**
 * The 16:9 GIF or photo slot (464 x 261). With no `url` it's left out
 * completely, so an email without a picture still looks finished.
 */
export function media(m: { url?: string | null; alt: string; href?: string }): SafeHtml {
  const src = safeUrl(m.url ?? "");
  if (!src || !/^https?:/i.test(src)) return new SafeHtml("");
  const link = safeUrl(m.href ?? "");
  const img = html`<img src="${src}" width="464" height="261" alt="${m.alt}" style="display:block;width:100%;max-width:464px;height:auto;border:0;border-radius:14px;background:${palette.surface};" />`;
  return row(
    html`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
      <tr><td style="padding:5px;border:1px dashed rgba(255,255,255,0.16);border-radius:18px;background:${palette.canvas};">
        ${link ? html`<a href="${link}" target="_blank" style="text-decoration:none;">${img}</a>` : img}
      </td></tr>
    </table>`,
    28
  );
}

/** Three tiles, each with a rounded square icon badge. One column on phones. */
export function tiles(items: { icon: EmailIcon; title: string; body: string }[]): SafeHtml {
  const cells = items.map(
    (t, i) => html`<td class="nn-stack" valign="top" width="${Math.floor(100 / items.length)}%" style="padding:0 ${i === items.length - 1 ? 0 : 5}px 0 ${i === 0 ? 0 : 5}px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
        <tr><td valign="top" style="padding:16px;background:${palette.surface};border:1px solid ${palette.line};border-radius:16px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td width="34" height="34" align="center" valign="middle" style="width:34px;height:34px;border-radius:10px;background:#262626;">
              <img src="${iconUrl(t.icon)}" width="18" height="18" alt="" style="display:block;width:18px;height:18px;border:0;margin:0 auto;" />
            </td>
          </tr></table>
          <p style="margin:12px 0 4px;font-family:${FONT};font-size:15px;line-height:1.3;font-weight:700;color:${palette.heading};">${t.title}</p>
          <p style="margin:0;font-family:${FONT};font-size:13px;line-height:1.5;color:${palette.body};">${t.body}</p>
        </td></tr>
      </table>
    </td>`
  );
  return row(
    html`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cells}</tr></table>`,
    28
  );
}

/** A small spaced out label above a block. */
function label(textValue: string): SafeHtml {
  return html`<p style="margin:0 0 14px;font-family:${FONT};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.24em;text-transform:uppercase;color:${palette.muted};">${textValue}</p>`;
}

/** Numbered steps (1, 2, 3) in round badges, under a small label. */
export function steps(title: string, items: { title: string; body?: string }[]): SafeHtml {
  const rows = items.map(
    (s, i) => html`<tr>
      <td width="30" valign="top" style="padding:0 0 ${i === items.length - 1 ? 0 : 14}px 0;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td width="28" height="28" align="center" valign="middle" style="width:28px;height:28px;border-radius:999px;background:${palette.heading};font-family:${FONT};font-size:13px;font-weight:700;color:${palette.buttonText};">${i + 1}</td>
        </tr></table>
      </td>
      <td valign="top" style="padding:3px 0 ${i === items.length - 1 ? 0 : 14}px 12px;">
        <p style="margin:0;font-family:${FONT};font-size:15px;line-height:1.45;font-weight:600;color:${palette.heading};">${s.title}</p>
        ${s.body ? html`<p style="margin:2px 0 0;font-family:${FONT};font-size:14px;line-height:1.5;color:${palette.body};">${s.body}</p>` : ""}
      </td>
    </tr>`
  );
  return row(
    html`${label(title)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`,
    28
  );
}

/** A tip or note card with a light bar down the left. */
export function callout(title: string, body: SafeHtml | string): SafeHtml {
  return row(
    html`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
      <tr><td style="padding:16px 18px;background:${palette.surface};border-left:3px solid ${palette.heading};border-radius:4px 14px 14px 4px;">
        <p style="margin:0 0 6px;font-family:${FONT};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.24em;text-transform:uppercase;color:${palette.muted};">${title}</p>
        <p style="margin:0;font-family:${FONT};font-size:15px;line-height:1.55;color:${palette.heading};">${body}</p>
      </td></tr>
    </table>`,
    28
  );
}

/** Label and value rows on a tile (training day, first session, payment...). */
export function details(rows: { label: string; value: string }[]): SafeHtml {
  const list = rows
    .filter((r) => r.value)
    .map(
      (r, i) => html`<tr>
        <td valign="top" style="padding:${i === 0 ? 0 : 10}px 12px 0 0;font-family:${FONT};font-size:14px;line-height:1.5;color:${palette.muted};white-space:nowrap;">${r.label}</td>
        <td valign="top" style="padding:${i === 0 ? 0 : 10}px 0 0 0;font-family:${FONT};font-size:15px;line-height:1.5;font-weight:600;color:${palette.heading};">${r.value}</td>
      </tr>`
    );
  return row(
    html`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
      <tr><td style="padding:16px 18px;background:${palette.surface};border:1px solid ${palette.line};border-radius:16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">${list}</table>
      </td></tr>
    </table>`,
    24
  );
}

/** A block of plain text on a tile, line breaks kept (team notifications). */
export function preformatted(textValue: string): SafeHtml {
  return row(
    html`<div style="padding:16px 18px;background:${palette.surface};border:1px solid ${palette.line};border-radius:16px;font-family:${FONT};font-size:14px;line-height:1.6;color:${palette.body};">${multiline(textValue)}</div>`,
    24
  );
}

/** Small, quieter text (link expiry, "didn't ask for this?"). */
export function smallPrint(content: SafeHtml | string): SafeHtml {
  return row(html`<p style="margin:0;font-family:${FONT};font-size:13px;line-height:1.55;color:${palette.muted};">${content}</p>`, 16);
}

/** "See you soon, / The Nelly & Nova team". */
export function signoff(greeting = "See you soon,"): SafeHtml {
  return row(
    html`<p style="margin:8px 0 0;${text}">${greeting}<br/><span style="color:${palette.heading};font-weight:600;">The ${site.name} team</span></p>`,
    32
  );
}

// --- The page ----------------------------------------------------------------

export type EmailDocument = {
  /** The tab title and the hidden preview line shown under the subject in the inbox. */
  title: string;
  preheader: string;
  eyebrow: string;
  headline: string;
  intro?: SafeHtml | string;
  blocks: SafeHtml[];
  /** The last line of the footer. */
  footerNote?: string;
};

export const CUSTOMER_FOOTER_NOTE = "You're getting this email about your training with us. Just reply if you have any questions.";
export const TEAM_FOOTER_NOTE = "Sent to the Nelly & Nova team by the website.";

export function emailDocument(d: EmailDocument): string {
  const siteLabel = "nellyandnova.co.uk";
  const doc = html`<!doctype html>
<html lang="en-GB" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="X-UA-Compatible" content="IE=edge" />
<meta name="color-scheme" content="dark" />
<meta name="supported-color-schemes" content="dark" />
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
<title>${d.title}</title>
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&amp;display=swap" rel="stylesheet" />
<style>
  :root { color-scheme: dark; supported-color-schemes: dark; }
  body { margin: 0 !important; padding: 0 !important; background: ${palette.canvas} !important; -webkit-text-size-adjust: 100%; }
  a { color: ${palette.heading}; }
  @media only screen and (max-width: 540px) {
    .nn-outer { padding: 16px 10px 28px !important; }
    .nn-pad { padding-left: 22px !important; padding-right: 22px !important; }
    .nn-head { padding-top: 32px !important; }
    .nn-h1 { font-size: 26px !important; }
    .nn-stack { display: block !important; width: 100% !important; max-width: 100% !important; padding: 0 0 10px 0 !important; box-sizing: border-box; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${palette.canvas};">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${palette.canvas};">${d.preheader}${new SafeHtml("&#8199;&#65279;&#847; ".repeat(40))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${palette.canvas}" style="background:${palette.canvas};">
  <tr><td align="center" class="nn-outer" style="padding:32px 16px 40px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${palette.card}" style="max-width:520px;width:100%;border-collapse:separate;background-color:${palette.card};background-image:radial-gradient(120% 55% at 50% 0%, ${palette.glow} 0%, ${palette.card} 70%);border:1px solid ${palette.hairline};border-radius:20px;">
      <tr><td align="center" class="nn-pad nn-head" style="padding:40px 28px 0 28px;">
        <img src="${LOGO_URL}" width="56" height="34" alt="${site.name}" style="display:block;width:56px;height:34px;border:0;margin:0 auto;color:${palette.heading};font-family:${FONT};font-size:13px;font-weight:700;" />
        <p style="margin:22px 0 0;font-family:${FONT};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.28em;text-transform:uppercase;color:${palette.muted};">${d.eyebrow}</p>
        <h1 class="nn-h1" style="margin:12px 0 0;font-family:${FONT};font-size:29px;line-height:1.15;font-weight:700;letter-spacing:-0.01em;color:${palette.heading};">${d.headline}</h1>
      </td></tr>
      ${d.intro ? html`<tr><td align="center" class="nn-pad" style="padding:14px 28px 28px 28px;"><p style="margin:0;${text}">${d.intro}</p></td></tr>` : html`<tr><td style="height:28px;line-height:28px;font-size:0;">&nbsp;</td></tr>`}
      ${d.blocks}
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;width:100%;">
      <tr><td align="center" class="nn-pad" style="padding:28px 28px 0 28px;font-family:${FONT};">
        <img src="${LOGO_URL}" width="30" height="18" alt="" style="display:block;width:30px;height:18px;border:0;margin:0 auto;opacity:0.6;" />
        <p style="margin:14px 0 0;font-size:13px;line-height:1.6;color:${palette.body};">${site.name} &middot; ${hero.subline}</p>
        <p style="margin:6px 0 0;font-size:13px;line-height:1.6;color:${palette.muted};">
          <a href="mailto:${contact.email}" style="color:${palette.muted};text-decoration:underline;">${contact.email}</a> &middot;
          <a href="${SITE_URL}" target="_blank" style="color:${palette.muted};text-decoration:underline;">${siteLabel}</a>
        </p>
        <p style="margin:10px 0 0;font-size:12px;line-height:1.6;color:${palette.muted};">${d.footerNote ?? CUSTOMER_FOOTER_NOTE}</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
  return doc.value;
}
