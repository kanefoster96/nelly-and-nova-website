#!/usr/bin/env node
/**
 * Email checks: renders every template in lib/email/templates.ts with sample
 * data (including names with HTML in them) and checks the things that matter
 * before anything is sent:
 *  - every email uses the shared design (logo, 520px card, dark colour scheme)
 *  - names are escaped, never HTML
 *  - every link is https or mailto, and nothing points at a missing page path
 *  - no em or en dashes, and no hyphenated words except "1-1", in what the
 *    customer reads (subject, visible text, plain text version)
 *  - the GIF slot is left out with no link, and shown when one is set
 *  - the five Supabase Auth templates in emails/supabase/ are up to date with
 *    lib/email/auth-templates.ts, use the same design and the hosted logo, and
 *    carry the placeholders Supabase fills in
 *
 *   npm run test:emails                 # checks only
 *   npm run test:emails -- ./previews   # also writes each email as .html there
 *
 * Nothing is sent. Uses jiti (already installed with the build tools) to load
 * the TypeScript files.
 */
import { createJiti } from "jiti";
import { strict as assert } from "node:assert";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { loadAuthTemplates, AUTH_DIR, AUTH_EMAIL_SITE_URL } from "./supabase-emails-lib.mjs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@/": `${root}/` }, interopDefault: true });
const t = await jiti.import(`${root}/lib/email/templates.ts`);
const design = await jiti.import(`${root}/lib/email/design.ts`);

const NASTY = `Sam <script>alert("x")</script> O'Neil & Co`;
const DOG = `Nova <b>"Bear"</b>`;
const url = "https://nelly-and-nova-website.vercel.app/join/abc123?x=1&y=2";

const samples = {
  onlineTrainingWelcome: t.onlineTrainingWelcome({ ownerName: NASTY, email: "owner@example.com", dogName: DOG }),
  bookingConfirmation: t.bookingConfirmation({ firstName: NASTY, email: "owner@example.com", dogName: DOG, service: "online-training", serviceLabel: "1-1 Training" }),
  bookingOwnerNotification: t.bookingOwnerNotification({ firstName: NASTY, lastName: "Smith", email: "owner@example.com", serviceLabel: "1-1 Training", detailsText: `OWNER\nName: ${NASTY}\nPhone: Not given\n\nDOG\nName: ${DOG}`, to: "team@example.com" }),
  contactEnquiryNotification: t.contactEnquiryNotification({ name: NASTY, email: "owner@example.com", message: `Hello <img src=x onerror=alert(1)>\nSecond line`, to: "team@example.com" }),
  paymentFailed: t.paymentFailed({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, dateLabel: "Thursday 21 August", retryUrl: url }),
  paymentFailedNoLink: t.paymentFailed({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, dateLabel: "Thursday 21 August" }),
  placementConfirmed: t.placementConfirmed({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, dayLabel: "Thursdays", cadenceLabel: "every week", startDateLabel: "Thursday 21 August 2026", chargeDayLabel: "Wednesday" }),
  holidayClosureNotice: t.holidayClosureNotice({ ownerName: NASTY, email: "owner@example.com", rangeLabel: "28 Feb – 3 Mar 2026", daysLabel: "4 days" }),
  holidayWeekBeforeReminder: t.holidayWeekBeforeReminder({ ownerName: NASTY, email: "owner@example.com", rangeLabel: "2–9 Mar 2026" }),
  holidaySessionSkipped: t.holidaySessionSkipped({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, dateLabel: "Thursday 5 March" }),
  heatDayNotice: t.heatDayNotice({ ownerName: NASTY, email: "owner@example.com", dateLabel: "Thursday 5 March", collectionLabel: "Collection from 6:00am", dropoffLabel: "Drop off from 2:00pm" }),
  meetGreetBooked: t.meetGreetBooked({ name: NASTY, email: "owner@example.com", whenLabel: "Thursday 2 October at 10:30", notes: "We'll meet at the park gate.\nBring treats <3" }),
  onboardingStarted: t.onboardingStarted({ name: NASTY, email: "owner@example.com", dogNames: DOG, joinUrl: url }),
  appSetupLinkNew: t.appSetupLink({ email: "owner@example.com", url, isNew: true }),
  appSetupLinkReset: t.appSetupLink({ email: "owner@example.com", url, isNew: false }),
  registerReminder: t.registerReminder({ name: NASTY, email: "owner@example.com", dogNames: DOG, firstSessionLabel: "Thursday 13 November", daysToGo: 3, joinUrl: url }),
  reportCardPublished: t.reportCardPublished({ name: NASTY, email: "owner@example.com", dogName: DOG, title: "Recall · Settle", summary: "Lovely focus today.\nWorking on <recall>.", dateLabel: "Tuesday 4 November", homeworkCount: 2, url }),
  contactReceived: t.contactReceived({ name: NASTY, email: "owner@example.com", message: `Hello <img src=x onerror=alert(1)>\nCan you help with recall?` }),
  dogRegistered: t.dogRegistered({ ownerName: NASTY, email: "owner@example.com", dogName: DOG }),
  oneToOneBooked: t.oneToOneBooked({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, dateLabel: "Monday 4 January", timeLabel: "12pm to 1pm", priceLabel: "£120" }),
  oneToOneBookedPaid: t.oneToOneBooked({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, dateLabel: "Monday 4 January", timeLabel: "1pm to 2pm", priceLabel: "£90", paid: true }),
  bankPaymentReceived: t.bankPaymentReceived({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, sessionLabel: "1-1", dateLabel: "Monday 4 January", timeLabel: "12pm", amountLabel: "£120" }),
  sessionCancelled: t.sessionCancelled({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, whenLabel: "session on Monday 4 January", count: 1, byOwner: true }),
  sessionsCancelled: t.sessionCancelled({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, whenLabel: "3 sessions, 4 Jan – 18 Jan", count: 3, byOwner: false }),
  requestConfirmed: t.requestDecision({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, decision: "confirmed", whatLabel: "a 1-1 on Monday 4 January", whenLabel: "Monday 4 January", payInApp: true }),
  requestDeclined: t.requestDecision({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, decision: "declined", whatLabel: "an extra Full Day on Monday 4 January", note: "We're full that day <b>sorry</b>" }),
  requestOffered: t.requestDecision({ ownerName: NASTY, email: "owner@example.com", dogName: DOG, decision: "offered", whatLabel: "a replacement day for Nova's session on Monday 4 January", offeredLabels: ["Tuesday 5 January", "Thursday 7 January"] }),
};

const TEAM = new Set(["bookingOwnerNotification", "contactEnquiryNotification"]);

/** What a reader sees: no <style>, no tags, entities decoded. */
function visibleText(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#8199;|&#65279;|&#847;/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&middot;/g, "·")
    .replace(/\s+/g, " ");
}

/** Hyphens and dashes in customer copy, apart from "1-1" and email addresses / links. */
function badDashes(s) {
  const cleaned = s
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\S+@\S+/g, " ")
    .replace(/\b1-1\b/g, "11");
  return [...cleaned.matchAll(/.{0,20}(?:[–—]|\w-\w|\s-\s).{0,20}/g)].map((m) => m[0]);
}

let failures = 0;
const check = (name, fn) => {
  try {
    fn();
  } catch (err) {
    failures++;
    console.error(`✗ ${name}: ${err.message}`);
  }
};

for (const [name, msg] of Object.entries(samples)) {
  const { html, text, subject } = msg;
  check(`${name} shape`, () => {
    assert.ok(subject && html && text, "subject, html and text");
    assert.ok(html.startsWith("<!doctype html>"), "doctype");
    assert.ok(html.includes(design.LOGO_URL), "logo");
    assert.ok(html.includes("max-width:520px"), "520px card");
    assert.ok(html.includes("border-radius:20px"), "rounded card");
    assert.ok(html.includes('name="color-scheme" content="dark"'), "dark colour scheme");
    assert.ok(html.includes("background:#0a0a0a"), "canvas colour");
    assert.ok(html.includes("charlotte@nellyandnova.co.uk"), "contact email in footer");
    assert.ok(html.includes("Dog training through engagement and motivation"), "footer line");
  });
  check(`${name} escaping`, () => {
    assert.ok(!/<script/i.test(html), "no script tag");
    assert.ok(!/<img src=x/i.test(html), "no injected img");
    assert.ok(!html.includes("<b>\"Bear\"</b>"), "dog name escaped");
    assert.ok(!/<recall>/.test(html), "summary escaped");
  });
  check(`${name} links`, () => {
    for (const [, href] of html.matchAll(/href="([^"]*)"/g)) {
      if (href.startsWith("https://fonts.googleapis.com")) continue;
      assert.ok(/^(https:\/\/|mailto:)/.test(href), `link ${href}`);
    }
    for (const [, src] of html.matchAll(/src="([^"]*)"/g)) assert.ok(src.startsWith("https://"), `image ${src}`);
    for (const [, src] of html.matchAll(/src="https:\/\/[^/]+(\/brand\/[^"]+)"/g)) {
      assert.ok(existsSync(path.join(root, "public", src)), `missing ${src}`);
    }
  });
  if (!TEAM.has(name)) {
    check(`${name} dashes`, () => {
      const found = [...badDashes(subject), ...badDashes(visibleText(html)), ...badDashes(text)];
      assert.deepEqual(found, [], `dashes in copy: ${JSON.stringify(found)}`);
    });
  }
}

check("welcome blocks", () => {
  const h = samples.onlineTrainingWelcome.html;
  for (const s of ["Welcome · Online Training", "Welcome to Nelly &amp; Nova Online Training", "Open the Nelly &amp; Nova App", "Custom Homework", "24/7 Trainer Chat", "Weekly Review", "Your first week", "Trainer Tip", "nn-stack", "icon-homework.png"]) {
    assert.ok(h.includes(s), s);
  }
  assert.ok(!h.includes("dashed"), "no media slot without a link");
});

check("media slot", () => {
  assert.equal(design.media({ url: "", alt: "x" }).value, "");
  assert.equal(design.media({ url: "javascript:alert(1)", alt: "x" }).value, "");
  const shown = design.media({ url: "/brand/email/welcome.gif", alt: "Welcome" }).value;
  assert.ok(shown.includes(`${design.SITE_URL}/brand/email/welcome.gif`) && shown.includes("dashed") && shown.includes('width="464" height="261"'));
});

check("unsafe button link left out", () => assert.equal(design.button("Go", "javascript:alert(1)").value, ""));

// --- Queued emails (lib/email/outbox.ts): every kind renders, in the owner's words ---
const outbox = await jiti.import(`${root}/lib/email/outbox.ts`);
const queued = {
  booking_received: { firstName: "Sam", dogName: "Nova", service: "full-day-training", serviceLabel: "Full Day Training" },
  contact_received: { name: "Sam", message: "Hi" },
  dog_registered: { dog: "Nova" },
  one_to_one_booked: { dog: "Nova", date: "2027-01-04", time: "12:00", durationMin: 60, amountPence: 12000, paymentStatus: "unpaid" },
  bank_paid: { dog: "Nova", date: "2027-01-04", time: "13:00", amountPence: 9000, kind: "one_to_one" },
  session_cancelled: { dog: "Nova", dates: ["2027-01-04", "2027-01-11"], count: 2, byOwner: true },
  request_decision: { decision: "offered", kind: "replacement", service: "full_day", dog: "Nova", fromDate: "2027-01-04", offeredDates: ["2027-01-05"] },
  holiday_week: { rangeLabel: "2 to 9 March 2027" },
  holiday_skip: { dog: "Nova", date: "2027-03-04" },
};
for (const [kind, payload] of Object.entries(queued)) {
  check(`queued ${kind}`, () => {
    const m = outbox.renderQueued(kind, payload, "owner@example.com", "Sam Smith");
    assert.ok(m && m.html.includes(design.LOGO_URL) && m.to === "owner@example.com", "renders");
    const found = [...badDashes(m.subject), ...badDashes(visibleText(m.html)), ...badDashes(m.text)];
    assert.deepEqual(found, [], `dashes in copy: ${JSON.stringify(found)}`);
  });
}
check("queued details", () => {
  const b = outbox.renderQueued("one_to_one_booked", queued.one_to_one_booked, "o@example.com");
  assert.ok(b.text.includes("Monday 4 January") && b.text.includes("12pm to 1pm") && b.text.includes("£120") && b.text.includes("Pay now by bank"));
  assert.ok(!outbox.renderQueued("one_to_one_booked", { ...queued.one_to_one_booked, paymentStatus: "paid" }, "o@example.com").text.includes("Pay now by bank"));
  assert.ok(outbox.renderQueued("bank_paid", queued.bank_paid, "o@example.com").text.includes("£90 by bank for Nova's 1-1"));
  assert.ok(outbox.renderQueued("session_cancelled", queued.session_cancelled, "o@example.com").text.includes("2 sessions, 4 Jan to 11 Jan"));
  assert.equal(outbox.renderQueued("request_decision", { decision: "withdrawn" }, "o@example.com"), null);
  assert.equal(outbox.renderQueued("session_cancelled", { dog: "Nova", dates: [] }, "o@example.com"), null);
  assert.equal(outbox.requestWhat({ kind: "add_regular", requestedDay: "tuesday", cadence: "alternating" }, "Nova"), "a regular Full Day on Tuesdays every other week");
  assert.equal(outbox.requestWhat({ kind: "one_off", service: "one_to_one", requestedDate: "2027-01-04" }, "Nova"), "a 1-1 on Monday 4 January");
  assert.equal(outbox.clock("13:30"), "1:30pm");
});
check("meet & greet confirmation says what happens next", () => {
  const h = visibleText(t.bookingConfirmation({ firstName: "Sam", email: "o@example.com", dogName: "Nova", service: "full-day-training", serviceLabel: "Full Day Training" }).html);
  for (const s of ["received your details", "reviewing them", "see how we can help", "free meet & greet", "What happens next"]) assert.ok(h.includes(s), s);
});
const holidays = await jiti.import(`${root}/lib/holidays/reminders.ts`);
check("holiday range labels", () => {
  assert.equal(holidays.closureRangeLabel("2027-03-02", "2027-03-09"), "2 to 9 March 2027");
  assert.equal(holidays.closureRangeLabel("2027-03-30", "2027-04-02"), "30 March to 2 April 2027");
  assert.equal(holidays.closureRangeLabel("2027-12-30", "2028-01-02"), "30 December 2027 to 2 January 2028");
});

// --- Supabase Auth templates (emails/supabase/*.html) ---------------------------
const auth = await loadAuthTemplates();
const AUTH_LOGO = `${AUTH_EMAIL_SITE_URL}/brand/nn-logo-white.png`;
const AUTH_NEEDS = {
  "Confirm signup": ["{{ .Email }}"],
  "Invite user": ["{{ .Email }}"],
  "Magic link": ["{{ .Email }}"],
  "Change email address": ["{{ .Email }}", "{{ .NewEmail }}"],
  "Reset password": ["{{ .Email }}"],
};
check("supabase templates: all five", () => assert.deepEqual(auth.map((a) => a.name).sort(), Object.keys(AUTH_NEEDS).sort()));
for (const a of auth) {
  const name = `supabase ${a.file}`;
  const file = path.join(root, AUTH_DIR, a.file);
  check(`${name} saved and up to date`, () => {
    assert.ok(existsSync(file), `missing ${AUTH_DIR}/${a.file}: run npm run emails:supabase`);
    assert.equal(readFileSync(file, "utf8"), a.html.trimEnd() + "\n", `out of date: run npm run emails:supabase`);
  });
  const h = a.html;
  check(`${name} shape`, () => {
    assert.ok(h.startsWith("<!doctype html>"), "doctype");
    assert.ok(h.includes(AUTH_LOGO), "hosted logo");
    assert.ok(h.includes("max-width:520px") && h.includes("border-radius:20px"), "card");
    assert.ok(h.includes('name="color-scheme" content="dark"') && h.includes("background:#0a0a0a"), "dark");
    assert.ok(visibleText(h).includes("charlotte@nellyandnova.co.uk · nellyandnova.co.uk"), "footer contact line");
    assert.ok(h.includes('lang="en-GB"'), "UK English");
  });
  check(`${name} placeholders`, () => {
    assert.ok(h.includes('href="{{ .ConfirmationURL }}"'), "button uses {{ .ConfirmationURL }}");
    for (const p of AUTH_NEEDS[a.name]) assert.ok(h.includes(p), p);
    if (!AUTH_NEEDS[a.name].includes("{{ .NewEmail }}")) assert.ok(!h.includes("{{ .NewEmail }}"), "no {{ .NewEmail }}");
    const all = [...h.matchAll(/\{\{[^}]*\}\}/g)].map((m) => m[0]);
    for (const p of all) assert.ok(["{{ .ConfirmationURL }}", "{{ .Email }}", "{{ .NewEmail }}"].includes(p), `unknown placeholder ${p}`);
  });
  check(`${name} links`, () => {
    for (const [, href] of h.matchAll(/href="([^"]*)"/g)) {
      if (href.startsWith("https://fonts.googleapis.com") || href === "{{ .ConfirmationURL }}") continue;
      assert.ok(/^(https:\/\/|mailto:)/.test(href), `link ${href}`);
    }
    for (const [, src] of h.matchAll(/src="https:\/\/[^/]+(\/brand\/[^"]+)"/g)) {
      assert.ok(existsSync(path.join(root, "public", src)), `missing ${src}`);
    }
  });
  check(`${name} dashes`, () => {
    const found = [...badDashes(a.subject), ...badDashes(visibleText(h).replace(/\{\{[^}]*\}\}/g, " "))];
    assert.deepEqual(found, [], `dashes in copy: ${JSON.stringify(found)}`);
  });
}

const out = process.argv[2];
if (out) {
  mkdirSync(out, { recursive: true });
  for (const [name, msg] of Object.entries(samples)) writeFileSync(path.join(out, `${name}.html`), msg.html);
  for (const a of auth) writeFileSync(path.join(out, `supabase-${a.file}`), a.html);
  writeFileSync(
    path.join(out, "onlineTrainingWelcomeWithGif.html"),
    samples.onlineTrainingWelcome.html.replace(
      /(<tr><td class="nn-pad" style="padding:0 28px 28px 28px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" class="nn-btn")/,
      "$1"
    ).replace(
      /(Open the Nelly &amp; Nova App<\/a>[\s\S]*?<\/table><\/td><\/tr>)/,
      `$1${design.media({ url: "https://placehold.co/928x522/1a1a1a/f5f2ea/png?text=Welcome+GIF", alt: "Welcome" }).value}`
    )
  );
  console.log(`Wrote ${Object.keys(samples).length + 1} previews to ${out}`);
}

if (failures) {
  console.error(`\n${failures} email check(s) failed.`);
  process.exit(1);
}
console.log(`✓ ${Object.keys(samples).length} emails checked: shared design, escaping, links, no dashes, GIF slot.`);
console.log(`✓ ${auth.length} Supabase Auth templates checked: saved and up to date in ${AUTH_DIR}/, design, hosted logo, placeholders, no dashes.`);
