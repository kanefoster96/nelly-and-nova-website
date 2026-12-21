/**
 * Transactional email templates (server-only). Each returns { to, subject,
 * html, text }. They all use the shared design in ./design.ts (Version 1,
 * Clean & Modular), so every email matches the website. Values are formatted
 * by the caller (no date libraries here); every value is escaped.
 *
 * Copy rules: UK English, prices in pounds, no dashes in customer copy
 * (except "1-1"), written as the team ("we"), never as one person.
 */
import { site } from "@/config/site";
import { requestNextSteps } from "@/config/booking";
import { emailMedia, APP_PATH } from "@/config/emails";
import type { EmailMessage } from "./resend";
import {
  SITE_URL,
  TEAM_FOOTER_NOTE,
  button,
  callout,
  dashFree,
  details,
  emailDocument,
  html,
  media,
  multiline,
  paragraph,
  preformatted,
  signoff,
  smallPrint,
  steps,
  strong,
  tiles,
} from "./design";

const BRAND = site.name;
const firstName = (name: string | undefined) => (name || "").trim().split(/\s+/)[0] || "there";

// --- Customer: Online Training welcome --------------------------------------

export function onlineTrainingWelcome(d: { ownerName?: string; email: string; dogName?: string }): EmailMessage {
  const name = firstName(d.ownerName);
  const appUrl = `${SITE_URL}${APP_PATH}`;
  const intro =
    "We are so glad you are here. Every week, our trainers write custom homework just for you and your dog, so you always know exactly what to practise next.";
  const tip =
    "Keep sessions short and happy. A few calm minutes of practice, ending on a win, builds more progress than one long session.";
  const htmlBody = emailDocument({
    title: "Welcome to Nelly & Nova Online Training",
    preheader: "Your custom homework, 24/7 trainer chat and weekly reviews start here.",
    eyebrow: "Welcome · Online Training",
    headline: "Welcome to Nelly & Nova Online Training",
    intro,
    blocks: [
      button("Open the Nelly & Nova App", appUrl),
      media({ url: emailMedia.onlineWelcome.url, alt: emailMedia.onlineWelcome.alt, href: appUrl }),
      tiles([
        { icon: "homework", title: "Custom Homework", body: "Written for your dog by our trainers." },
        { icon: "chat", title: "24/7 Trainer Chat", body: "Message us in the app any time." },
        { icon: "review", title: "Weekly Review", body: "Clear next steps at the end of each week." },
      ]),
      steps("Your first week", [
        { title: "Open the Nelly & Nova app" },
        { title: "Tell us about your dog" },
        { title: "Practise your first homework" },
      ]),
      callout("Trainer Tip", tip),
      signoff("Speak soon,"),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    "Welcome to Nelly & Nova Online Training.",
    "",
    intro,
    "",
    `Open the Nelly & Nova app: ${appUrl}`,
    "",
    "Custom Homework: written for your dog by our trainers.",
    "24/7 Trainer Chat: message us in the app any time.",
    "Weekly Review: clear next steps at the end of each week.",
    "",
    "Your first week",
    "1. Open the Nelly & Nova app",
    "2. Tell us about your dog",
    "3. Practise your first homework",
    "",
    `Trainer Tip: ${tip}`,
    "",
    `Speak soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Welcome to Online Training | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: booking request received -----------------------------------

export function bookingConfirmation(d: {
  firstName: string;
  email: string;
  dogName: string;
  /** Service key (full-day-training, one-to-one, online-training, not-sure). */
  service?: string;
  serviceLabel?: string;
}): EmailMessage {
  const name = d.firstName || "there";
  const dog = d.dogName || "your dog";
  const next = requestNextSteps(d.service ?? "", dog);
  const about = d.serviceLabel && d.serviceLabel !== "Not sure yet" ? html` and ${d.serviceLabel}` : "";
  const htmlBody = emailDocument({
    title: "We'll be in touch",
    preheader: `Thanks for telling us about ${dog}. Here's what happens next.`,
    eyebrow: "Request received",
    headline: "We'll be in touch",
    intro: html`Hi ${name}, thanks for getting in touch about ${dog}${about}. We've received your details and we're reviewing them now to see how we can help.`,
    blocks: [
      callout("What happens next", next.body),
      paragraph("There's nothing else you need to do for now. Usually we're back in touch within a day or two."),
      signoff("Speak soon,"),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `Thanks for getting in touch about ${dog}. We've received your details and we're reviewing them now to see how we can help.`,
    "",
    next.body,
    "",
    "There's nothing else you need to do for now. Usually we're back in touch within a day or two.",
    "",
    `Speak soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `We'll be in touch | ${BRAND}`, html: htmlBody, text };
}

// --- Team: new booking request --------------------------------------------

export function bookingOwnerNotification(d: {
  firstName: string;
  lastName: string;
  email: string;
  serviceLabel?: string;
  detailsText: string;
  to: string;
}): EmailMessage {
  const who = `${d.firstName} ${d.lastName}`.trim();
  const htmlBody = emailDocument({
    title: "New request",
    preheader: `${who} sent a request${d.serviceLabel ? ` for ${d.serviceLabel}` : ""}.`,
    eyebrow: "Team · New request",
    headline: "New request",
    intro: html`${who} sent a request${d.serviceLabel ? html` for ${strong(d.serviceLabel)}` : ""}. It's in your Onboarding list.`,
    blocks: [preformatted(d.detailsText), smallPrint("Reply to this email to answer them directly.")],
    footerNote: TEAM_FOOTER_NOTE,
  });
  return {
    to: d.to,
    subject: `New request: ${who} (${d.serviceLabel ?? "enquiry"})`,
    html: htmlBody,
    text: d.detailsText,
    replyTo: d.email,
  };
}

// --- Team: contact form enquiry ---------------------------------------------

export function contactEnquiryNotification(d: {
  name: string;
  email: string;
  phone?: string;
  message: string;
  to: string;
}): EmailMessage {
  const htmlBody = emailDocument({
    title: `New enquiry from ${d.name}`,
    preheader: d.message.slice(0, 120),
    eyebrow: "Team · New enquiry",
    headline: `New enquiry from ${d.name}`,
    intro: "Sent from the contact form on the website.",
    blocks: [
      details([
        { label: "Name", value: d.name },
        { label: "Email", value: d.email },
        { label: "Phone", value: d.phone || "Not given" },
      ]),
      preformatted(d.message),
      smallPrint("Reply to this email to answer them. You can book a meet & greet from it in the trainer area under Onboarding."),
    ],
    footerNote: TEAM_FOOTER_NOTE,
  });
  const text = [
    `New enquiry from the ${BRAND} website`,
    "",
    `Name: ${d.name}`,
    `Email: ${d.email}`,
    `Phone: ${d.phone || "Not given"}`,
    "",
    "Message:",
    d.message,
    "",
    "You can book a meet & greet from it in the trainer area under Onboarding.",
  ].join("\n");
  return { to: d.to, subject: `New enquiry from ${d.name}`, html: htmlBody, text, replyTo: d.email };
}

// --- Customer: session payment failed (please resubmit) --------------------

export function paymentFailed(d: {
  ownerName: string;
  email: string;
  dogName: string;
  dateLabel: string; // e.g. "Thursday 21 August"
  retryUrl?: string; // GoCardless resubmit link
}): EmailMessage {
  const name = firstName(d.ownerName);
  const dog = d.dogName || "your dog";
  const dateLabel = dashFree(d.dateLabel);
  const htmlBody = emailDocument({
    title: "Your payment didn't go through",
    preheader: `The payment for ${dog}'s session on ${dateLabel} didn't go through.`,
    eyebrow: "Payment",
    headline: "Your payment didn't go through",
    intro: html`Hi ${name}, the payment for ${dog}'s session on ${strong(dateLabel)} didn't go through. This is usually a temporary issue with the bank.`,
    blocks: [
      d.retryUrl
        ? button("Resubmit payment", d.retryUrl)
        : paragraph("Please reply to this email and we'll send you a secure link to resubmit."),
      paragraph("Your session is safe for now. Resubmitting keeps everything on track. Any questions, just reply."),
      signoff("Thanks,"),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `The payment for ${dog}'s session on ${dateLabel} didn't go through. This is usually a temporary bank issue.`,
    "",
    d.retryUrl ? `Resubmit payment: ${d.retryUrl}` : "Reply to this email and we'll send a secure link to resubmit.",
    "",
    "Your session is safe for now. Resubmitting keeps everything on track.",
    "",
    `Thanks, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Action needed: payment for ${dog}'s session | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: placement confirmed (day + first start date) ----------------

export function placementConfirmed(d: {
  ownerName: string;
  email: string;
  dogName: string;
  dayLabel: string; // e.g. "Thursdays"
  cadenceLabel?: string; // e.g. "every week" / "alternating weeks"
  startDateLabel: string; // e.g. "Thursday 21 August 2026"
  chargeDayLabel?: string; // weekday charges land on, the day before the session
}): EmailMessage {
  const name = firstName(d.ownerName);
  const dog = d.dogName || "your dog";
  const cadence = d.cadenceLabel ? ` (${d.cadenceLabel})` : "";
  const paymentLine = d.chargeDayLabel ? `${d.chargeDayLabel}s${cadence}, the day before each session` : "";
  const startLabel = dashFree(d.startDateLabel);
  const htmlBody = emailDocument({
    title: "You're all booked in",
    preheader: `${dog}'s place is confirmed. First session: ${startLabel}.`,
    eyebrow: "Booking confirmed",
    headline: "You're all booked in",
    intro: html`Hi ${name}, great news! ${dog}'s place is confirmed. Here are the details.`,
    blocks: [
      details([
        { label: "Training day", value: `${d.dayLabel}${cadence}` },
        { label: "First session", value: startLabel },
        { label: "Payment", value: paymentLine },
      ]),
      paragraph("We can't wait to get started. If anything changes before then, just reply to this email."),
      signoff(),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `Great news! ${dog}'s place is confirmed.`,
    "",
    `Training day: ${d.dayLabel}${cadence}`,
    `First session: ${startLabel}`,
    ...(paymentLine ? [`Payment: ${paymentLine}`] : []),
    "",
    "We can't wait to get started. If anything changes before then, just reply to this email.",
    "",
    `See you soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `You're all booked in | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: holiday closure notice (sent to everyone when a holiday is set)

export function holidayClosureNotice(d: {
  ownerName?: string;
  email: string;
  rangeLabel: string; // e.g. "2 to 9 March 2026"
  daysLabel: string; // e.g. "8 days"
}): EmailMessage {
  const name = firstName(d.ownerName);
  const range = dashFree(d.rangeLabel);
  const htmlBody = emailDocument({
    title: "We're closed for a short break",
    preheader: `We're closed ${range}. Your place is safe.`,
    eyebrow: "Holiday closure",
    headline: "We're closed for a short break",
    intro: html`Hi ${name}, a quick heads up: ${BRAND} will be closed for ${strong(range)} (${d.daysLabel}). There won't be any sessions or collections that week.`,
    blocks: [
      callout(
        "Your place is safe",
        "Your weekly place picks up as normal afterwards. As a member this counts as one of the four holiday weeks included in your membership, so there's nothing to pay or reschedule."
      ),
      paragraph("We'll send a reminder the week before, and again the day before your session. Any questions, just reply."),
      signoff("Thanks,"),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `A quick heads up: ${BRAND} will be closed for ${range} (${d.daysLabel}). There won't be any sessions or collections that week.`,
    "",
    "Your weekly place is safe and picks up as normal afterwards. As a member this counts as one of the four holiday weeks included in your membership, so there's nothing to pay or reschedule.",
    "",
    "We'll send a reminder the week before, and again the day before your session.",
    "",
    `Thanks, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `We're closed ${range} | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: reminder one week before a closure --------------------------

export function holidayWeekBeforeReminder(d: { ownerName?: string; email: string; rangeLabel: string }): EmailMessage {
  const name = firstName(d.ownerName);
  const range = dashFree(d.rangeLabel);
  const htmlBody = emailDocument({
    title: "One week to go, we're closed soon",
    preheader: `A reminder that we're closed ${range}.`,
    eyebrow: "Holiday reminder",
    headline: "One week to go, we're closed soon",
    intro: html`Hi ${name}, just a reminder that ${BRAND} is closed from next week: ${strong(range)}. No sessions or collections will run during that time.`,
    blocks: [paragraph("Everything starts again as normal once we're back. See you then!"), signoff("Thanks,")],
  });
  const text = [
    `Hi ${name},`,
    "",
    `Just a reminder that ${BRAND} is closed from next week: ${range}. No sessions or collections will run during that time.`,
    "",
    "Everything starts again as normal once we're back. See you then!",
    "",
    `Thanks, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Reminder: we're closed ${range} | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: day before reminder that this session isn't on --------------

export function holidaySessionSkipped(d: { ownerName?: string; email: string; dogName: string; dateLabel: string }): EmailMessage {
  const name = firstName(d.ownerName);
  const dog = d.dogName || "your dog";
  const dateLabel = dashFree(d.dateLabel);
  const htmlBody = emailDocument({
    title: "No session tomorrow, we're closed",
    preheader: `${dog}'s session on ${dateLabel} isn't on.`,
    eyebrow: "Holiday reminder",
    headline: "No session tomorrow, we're closed",
    intro: html`Hi ${name}, a reminder that ${dog}'s usual session on ${strong(dateLabel)} isn't on. We're closed for our holiday this week.`,
    blocks: [paragraph("Your place is safe and your normal sessions start again once we're back. Enjoy the break!"), signoff("Thanks,")],
  });
  const text = [
    `Hi ${name},`,
    "",
    `A reminder that ${dog}'s usual session on ${dateLabel} isn't on. We're closed for our holiday this week.`,
    "",
    "Your place is safe and your normal sessions start again once we're back. Enjoy the break!",
    "",
    `Thanks, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `No session ${dateLabel}, we're closed | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: very hot day, earlier collection and drop off -------------

export function heatDayNotice(d: {
  ownerName?: string;
  email: string;
  dateLabel: string; // e.g. "Thursday 5 March"
  collectionLabel: string; // e.g. "Collection from 6:00am"
  dropoffLabel: string; // e.g. "Drop off from 2:00pm"
}): EmailMessage {
  const name = firstName(d.ownerName);
  const dateLabel = dashFree(d.dateLabel);
  const collection = dashFree(d.collectionLabel);
  const dropoff = dashFree(d.dropoffLabel);
  const htmlBody = emailDocument({
    title: "Hot day: earlier collection and drop off",
    preheader: `${dateLabel}: ${collection}, ${dropoff}.`,
    eyebrow: "Hot day",
    headline: "Earlier collection and drop off",
    intro: html`Hi ${name}, ${strong(dateLabel)} is forecast to be very hot, so to keep the dogs safe we're walking early and avoiding the midday heat.`,
    blocks: [
      details([
        { label: "Collection", value: collection.replace(/^Collection\s+/i, "") },
        { label: "Drop off", value: dropoff.replace(/^Drop off\s+/i, "") },
      ]),
      paragraph("That's for that day only. Everything else stays the same, and normal times resume at your next session. Any questions, just reply."),
      signoff("Thanks,"),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `${dateLabel} is forecast to be very hot, so to keep the dogs safe we're walking early and avoiding the midday heat.`,
    "",
    "For that day only, the times change:",
    collection,
    dropoff,
    "",
    "Normal times resume at your next session.",
    "",
    `Thanks, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Hot day ${dateLabel}, earlier times | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: meet & greet booked ----------------------------------------

export function meetGreetBooked(d: { name: string; email: string; whenLabel: string; notes?: string }): EmailMessage {
  const name = firstName(d.name);
  const when = dashFree(d.whenLabel);
  const htmlBody = emailDocument({
    title: "Your meet & greet is booked",
    preheader: `Your free meet & greet is booked for ${when}.`,
    eyebrow: "Meet & greet",
    headline: "Your meet & greet is booked",
    intro: html`Hi ${name}, lovely to hear from you. We've booked your free meet &amp; greet for ${strong(when)}.`,
    blocks: [
      d.notes ? callout("A note from us", multiline(d.notes)) : html``,
      paragraph("Need to change the time? Just reply to this email."),
      signoff(),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `We've booked your free meet & greet for ${when}.`,
    ...(d.notes ? ["", d.notes] : []),
    "",
    "Need to change the time? Just reply to this email.",
    "",
    `See you soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Your meet & greet with ${BRAND}`, html: htmlBody, text };
}

// --- Customer: onboarding started (after the meet & greet) -----------------

export function onboardingStarted(d: { name: string; email: string; dogNames: string; joinUrl: string }): EmailMessage {
  const name = firstName(d.name);
  const dog = d.dogNames || "your dog";
  const htmlBody = emailDocument({
    title: "Let's get you set up",
    preheader: `Three quick things to do before ${dog}'s first session.`,
    eyebrow: "Getting started",
    headline: "Let's get you set up",
    intro: html`Hi ${name}, it was lovely meeting ${dog}. We're really looking forward to working together! There are three quick things to do before your first session, all from one page.`,
    blocks: [
      steps("Before your first session", [
        { title: "Set up your Direct Debit", body: "With GoCardless, on their secure page, so we never see your bank details." },
        { title: "Create your account", body: "If you haven't already." },
        { title: `Register ${dog}`, body: "Their health and vet details, and the consent & waiver." },
      ]),
      button("Get started", d.joinUrl),
      paragraph("We'll confirm your training day with you directly. Any questions, just reply to this email."),
      signoff(),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `It was lovely meeting ${dog}, we're really looking forward to working together!`,
    "",
    "Three quick things to do before your first session, all from one page:",
    "1. Set up your Direct Debit with GoCardless (their secure page, so we never see your bank details)",
    "2. Create your account, if you haven't already",
    `3. Register ${dog}: their health and vet details, and the consent & waiver`,
    "",
    `Get started: ${d.joinUrl}`,
    "",
    "We'll confirm your training day with you directly. Any questions, just reply to this email.",
    "",
    `See you soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Next steps for ${dog} | ${BRAND}`, html: htmlBody, text };
}

// --- App log in: set up account / reset password ---------------------------

export function appSetupLink(d: { email: string; url: string; isNew: boolean }): EmailMessage {
  const headline = d.isNew ? "Set up your account" : "Reset your password";
  const htmlBody = emailDocument({
    title: headline,
    preheader: d.isNew ? "Choose a password for your Nelly & Nova account." : "Choose a new password for your Nelly & Nova account.",
    eyebrow: "Your account",
    headline,
    intro: d.isNew
      ? "Tap below on your phone to choose a password and set up your Nelly & Nova account."
      : "Tap below on your phone to choose a new password.",
    blocks: [
      button(d.isNew ? "Set Up My Account" : "Reset My Password", d.url),
      smallPrint("This button works for an hour. Didn't ask for it? You can ignore this email."),
      signoff("Thanks,"),
    ],
  });
  const text = [
    d.isNew ? "Set up your Nelly & Nova account:" : "Reset your Nelly & Nova password:",
    d.url,
    "",
    "This link works for an hour. Didn't ask for it? You can ignore this email.",
  ].join("\n");
  return { to: d.email, subject: d.isNew ? `Set up your ${BRAND} account` : `Reset your ${BRAND} password`, html: htmlBody, text };
}

// --- Customer: register your dog before the first session -------------------

export function registerReminder(d: {
  name: string;
  email: string;
  dogNames: string;
  firstSessionLabel: string; // "Thursday 13 November"
  daysToGo: number;
  joinUrl: string;
}): EmailMessage {
  const name = firstName(d.name);
  const dog = d.dogNames || "your dog";
  const when = d.daysToGo <= 0 ? "today" : d.daysToGo === 1 ? "tomorrow" : `on ${dashFree(d.firstSessionLabel)}`;
  const headline = `Register ${dog} before ${d.daysToGo <= 1 ? "tomorrow" : "their first session"}`;
  const htmlBody = emailDocument({
    title: headline,
    preheader: `${dog}'s first session is ${when}. Registering only takes a few minutes.`,
    eyebrow: "Before your first session",
    headline,
    intro: html`Hi ${name}, ${dog}'s first session is ${strong(when)}. We can't wait! Before we can collect them, we need them registered: their health and vet details, emergency contacts, and the consent &amp; waiver.`,
    blocks: [
      button(`Register ${dog}`, d.joinUrl),
      callout("Please note", `If it isn't done before the session, we won't be able to pick ${dog} up.`),
      paragraph("It only takes a few minutes. Any questions, just reply to this email."),
      signoff(),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `${dog}'s first session is ${when}. We can't wait! Before we can collect them, we need them registered: their health and vet details, emergency contacts, and the consent & waiver.`,
    "",
    `Register ${dog}: ${d.joinUrl}`,
    "",
    `If it isn't done before the session, we won't be able to pick ${dog} up. Any questions, just reply to this email.`,
    "",
    `See you soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `${headline} | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: a new report card after a session ----------------------------

export function reportCardPublished(d: {
  name: string;
  email: string;
  dogName: string;
  title: string; // "Recall · Settle"
  summary: string;
  dateLabel: string; // "Tuesday 4 November"
  homeworkCount: number;
  url: string; // the website's report cards page
}): EmailMessage {
  const name = firstName(d.name);
  const dog = d.dogName || "your dog";
  const dateLabel = dashFree(d.dateLabel);
  const homework =
    d.homeworkCount > 0
      ? `There ${d.homeworkCount === 1 ? "is 1 drill" : `are ${d.homeworkCount} drills`} to practise. Do them on 3 separate days in the next 2 weeks and tap “I practised today” each time.`
      : "";
  const htmlBody = emailDocument({
    title: `${dog}'s report card is ready`,
    preheader: `How ${dog} got on at ${dateLabel}'s session.`,
    eyebrow: "Report card",
    headline: `${dog}'s report card is ready`,
    intro: html`Hi ${name}, here's how ${dog} got on at ${dateLabel}'s session${d.title ? html`: ${strong(dashFree(d.title))}` : ""}.`,
    blocks: [
      d.summary ? callout("From your trainer", multiline(d.summary)) : html``,
      homework ? paragraph(homework) : html``,
      button("See the report card", d.url),
      paragraph("It's in the app under Homework too. Any questions, ask on the card or just reply to this email."),
      signoff("Thanks,"),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `Here's how ${dog} got on at ${dateLabel}'s session${d.title ? `: ${d.title}` : ""}.`,
    ...(d.summary ? ["", d.summary] : []),
    ...(homework ? ["", homework] : []),
    "",
    `See the report card: ${d.url}`,
    "",
    "It's in the app under Homework too. Any questions, ask on the card or just reply to this email.",
    "",
    `Thanks, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `${dog}'s report card is ready | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: contact form message received ------------------------------

export function contactReceived(d: { name: string; email: string; message?: string }): EmailMessage {
  const name = firstName(d.name);
  const message = (d.message ?? "").trim();
  const next = "We'll read your message and reply to this email address, usually within a day or two. There's nothing else you need to do for now.";
  const htmlBody = emailDocument({
    title: "Thanks for your message",
    preheader: "We've got your message and we'll be in touch soon.",
    eyebrow: "Message received",
    headline: "Thanks for your message",
    intro: html`Hi ${name}, thanks for getting in touch. We've received your message and we'll be back in touch soon.`,
    blocks: [
      callout("What happens next", next),
      message ? callout("Your message", multiline(message.slice(0, 2000))) : html``,
      signoff("Speak soon,"),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    "Thanks for getting in touch. We've received your message and we'll be back in touch soon.",
    "",
    next,
    ...(message ? ["", "Your message:", message.slice(0, 2000)] : []),
    "",
    `Speak soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Thanks for your message | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: dog registered (details and consent & waiver done) ----------

export function dogRegistered(d: { ownerName?: string; email: string; dogName: string }): EmailMessage {
  const name = firstName(d.ownerName);
  const dog = d.dogName || "your dog";
  const appUrl = `${SITE_URL}${APP_PATH}`;
  const next = `We'll look over ${dog}'s details before their first session. If anything changes, like their health, vet or emergency contacts, you can update it any time in the Nelly & Nova app.`;
  const htmlBody = emailDocument({
    title: `${dog} is registered`,
    preheader: `Thanks for registering ${dog}. Everything's saved.`,
    eyebrow: "Registration complete",
    headline: `${dog} is registered`,
    intro: html`Hi ${name}, thanks for registering ${dog} and signing the consent &amp; waiver. Everything is saved on ${dog}'s profile.`,
    blocks: [callout("What happens next", next), button("Open the Nelly & Nova App", appUrl), signoff()],
  });
  const text = [
    `Hi ${name},`,
    "",
    `Thanks for registering ${dog} and signing the consent & waiver. Everything is saved on ${dog}'s profile.`,
    "",
    next,
    "",
    `Open the Nelly & Nova app: ${appUrl}`,
    "",
    `See you soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `${dog} is registered | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: a 1-1 booked -----------------------------------------------

export function oneToOneBooked(d: {
  ownerName?: string;
  email: string;
  dogName: string;
  dateLabel: string; // "Monday 4 January"
  timeLabel: string; // "12pm to 1pm"
  priceLabel?: string; // "£120" or "£90 (member price)"
  paid?: boolean;
}): EmailMessage {
  const name = firstName(d.ownerName);
  const dog = d.dogName || "your dog";
  const dateLabel = dashFree(d.dateLabel);
  const timeLabel = dashFree(d.timeLabel);
  const appUrl = `${SITE_URL}${APP_PATH}`;
  const items = [
    ...(d.paid
      ? []
      : [{ title: "Pay by bank in the app", body: "Open the Nelly & Nova app and tap Pay now by bank. You approve it in your banking app, no card needed. Or pay later from your Schedule." }]),
    { title: "Have a think about what you'd like help with", body: "So we make the most of the hour together." },
    { title: "After your session", body: "You'll get a written report of everything we covered, so it's all there to look back on." },
  ];
  const htmlBody = emailDocument({
    title: "Your 1-1 is booked",
    preheader: `${dog}'s 1-1 is on ${dateLabel}, ${timeLabel}.`,
    eyebrow: "1-1 booked",
    headline: "Your 1-1 is booked",
    intro: html`Hi ${name}, ${dog}'s 1-1 is booked in. Here are the details.`,
    blocks: [
      details([
        { label: "Date", value: dateLabel },
        { label: "Time", value: timeLabel },
        { label: "Price", value: d.priceLabel ?? "" },
      ]),
      steps("What happens next", items),
      button("Open the Nelly & Nova App", appUrl),
      paragraph("Need to change anything? Message us in the app or just reply to this email."),
      signoff(),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `${dog}'s 1-1 is booked in.`,
    "",
    `Date: ${dateLabel}`,
    `Time: ${timeLabel}`,
    ...(d.priceLabel ? [`Price: ${d.priceLabel}`] : []),
    "",
    "What happens next",
    ...items.map((s, i) => `${i + 1}. ${s.title}. ${s.body}`),
    "",
    `Open the Nelly & Nova app: ${appUrl}`,
    "",
    "Need to change anything? Message us in the app or just reply to this email.",
    "",
    `See you soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Your 1-1 is booked for ${dateLabel} | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: paid by bank -----------------------------------------------

export function bankPaymentReceived(d: {
  ownerName?: string;
  email: string;
  dogName: string;
  sessionLabel: string; // "1-1" or "session"
  dateLabel: string;
  timeLabel?: string;
  amountLabel: string; // "£120"
}): EmailMessage {
  const name = firstName(d.ownerName);
  const dog = d.dogName || "your dog";
  const dateLabel = dashFree(d.dateLabel);
  const when = d.timeLabel ? `${dateLabel}, ${dashFree(d.timeLabel)}` : dateLabel;
  const next = `There's nothing else to do. ${dog}'s ${d.sessionLabel} is all set for ${when}. If you need to change anything, message us in the app.`;
  const htmlBody = emailDocument({
    title: "Payment received",
    preheader: `Thanks, we've received ${d.amountLabel} for ${dog}'s ${d.sessionLabel}.`,
    eyebrow: "Payment received",
    headline: "Thanks, you're all paid",
    intro: html`Hi ${name}, we've received your payment of ${strong(d.amountLabel)} by bank for ${dog}'s ${d.sessionLabel} on ${dateLabel}.`,
    blocks: [
      details([
        { label: "Paid", value: d.amountLabel },
        { label: "Session", value: when },
      ]),
      callout("What happens next", next),
      signoff(),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    `We've received your payment of ${d.amountLabel} by bank for ${dog}'s ${d.sessionLabel} on ${dateLabel}.`,
    "",
    next,
    "",
    `See you soon, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `Payment received, thank you | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: session(s) cancelled ------------------------------------------

export function sessionCancelled(d: {
  ownerName?: string;
  email: string;
  dogName: string;
  whenLabel: string; // "Monday 4 January" or "3 sessions, 4 Jan to 18 Jan"
  count: number;
  byOwner: boolean;
}): EmailMessage {
  const name = firstName(d.ownerName);
  const dog = d.dogName || "your dog";
  const when = dashFree(d.whenLabel);
  const many = d.count > 1;
  const headline = many ? "Sessions cancelled" : "Session cancelled";
  const intro = d.byOwner ? `we've cancelled ${dog}'s ${when}, as you asked.` : `${dog}'s ${when} ${many ? "have" : "has"} been cancelled.`;
  const next = `We won't collect ${dog} ${many ? "on those days" : "that day"}. Your place is paid either way, so sessions aren't refunded. Would you like a replacement day? Ask in the Nelly & Nova app and we'll see what we can do.`;
  const htmlBody = emailDocument({
    title: headline,
    preheader: `${dog}'s ${when}: cancelled.`,
    eyebrow: "Cancellation confirmed",
    headline,
    intro: html`Hi ${name}, ${intro}`,
    blocks: [callout("What happens next", next), signoff("Thanks,")],
  });
  const text = [`Hi ${name},`, "", intro.charAt(0).toUpperCase() + intro.slice(1), "", next, "", `Thanks, The ${BRAND} team`].join("\n");
  return { to: d.email, subject: `${headline}: ${dog}, ${when} | ${BRAND}`, html: htmlBody, text };
}

// --- Customer: a trainer's answer to a session request ----------------------

export function requestDecision(d: {
  ownerName?: string;
  email: string;
  dogName: string;
  decision: "confirmed" | "declined" | "offered";
  whatLabel: string; // "an extra Full Day on Monday 4 January"
  whenLabel?: string; // the confirmed date or day
  offeredLabels?: string[];
  note?: string;
  payInApp?: boolean; // a 1-1 to pay for
}): EmailMessage {
  const name = firstName(d.ownerName);
  const dog = d.dogName || "your dog";
  const what = dashFree(d.whatLabel);
  const note = (d.note ?? "").trim();
  const appUrl = `${SITE_URL}${APP_PATH}`;
  const offered = (d.offeredLabels ?? []).map(dashFree);
  const copy =
    d.decision === "confirmed"
      ? {
          eyebrow: "Request confirmed",
          headline: "All booked in",
          intro: `good news! We've confirmed ${what}.`,
          next: `It's in your Schedule in the Nelly & Nova app.${d.payInApp ? " Pay now by bank in the app, or pay later from your Schedule." : ""} We'll see ${dog} then!`,
          subject: "Request confirmed",
        }
      : d.decision === "offered"
        ? {
            eyebrow: "Request update",
            headline: "We've suggested other dates",
            intro: `thanks for asking about ${what}. We can't do that exact date, but we can offer ${offered.length > 1 ? "these instead" : "this instead"}.`,
            next: "Open the Nelly & Nova app and pick the date that suits you best. We'll confirm it straight away.",
            subject: "We've suggested other dates",
          }
        : {
            eyebrow: "Request update",
            headline: "Sorry, we can't fit that one in",
            intro: `thanks for asking about ${what}. Unfortunately we can't fit it in this time.`,
            next: "Message us in the Nelly & Nova app and we'll help find another day that works.",
            subject: "About your request",
          };
  const htmlBody = emailDocument({
    title: copy.headline,
    preheader: `About ${what}.`,
    eyebrow: copy.eyebrow,
    headline: copy.headline,
    intro: html`Hi ${name}, ${copy.intro}`,
    blocks: [
      d.decision === "confirmed" && d.whenLabel ? details([{ label: "Dog", value: dog }, { label: "When", value: dashFree(d.whenLabel) }]) : html``,
      d.decision === "offered" && offered.length ? details(offered.map((o, i) => ({ label: `Option ${i + 1}`, value: o }))) : html``,
      note ? callout("From the team", multiline(note.slice(0, 1000))) : html``,
      callout("What happens next", copy.next),
      button("Open the Nelly & Nova App", appUrl),
      signoff("Thanks,"),
    ],
  });
  const text = [
    `Hi ${name},`,
    "",
    copy.intro.charAt(0).toUpperCase() + copy.intro.slice(1),
    ...(d.decision === "confirmed" && d.whenLabel ? ["", `When: ${dashFree(d.whenLabel)}`] : []),
    ...(d.decision === "offered" && offered.length ? ["", ...offered.map((o, i) => `Option ${i + 1}: ${o}`)] : []),
    ...(note ? ["", `From the team: ${note.slice(0, 1000)}`] : []),
    "",
    copy.next,
    "",
    `Open the Nelly & Nova app: ${appUrl}`,
    "",
    `Thanks, The ${BRAND} team`,
  ].join("\n");
  return { to: d.email, subject: `${copy.subject}: ${dog} | ${BRAND}`, html: htmlBody, text };
}
