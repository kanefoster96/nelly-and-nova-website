/**
 * The "Areas we serve" page (/areas). One section per area, each with its own
 * anchor (#whitley-bay), so the old Wix area pages can redirect straight to
 * the right place (next.config.ts).
 *
 * Only details confirmed elsewhere in this repo are used here: the postcodes
 * we cover (config/booking.ts, meetGreet.coverage), the days and times
 * (config/site.ts) and where we started (the FAQ). No parks, travel times or
 * local claims we can't stand behind.
 */

export type Area = {
  /** Anchor id, also the end of the old Wix URL's redirect. */
  id: string;
  name: string;
  /** Postcode districts we cover in this area. */
  postcodes: string[];
  /** One or two sentences that are true of this area and no other. */
  intro: string;
  /** A closing line on booking, written for this area. */
  booking: string;
};

export const areasPage = {
  title: "Areas we serve",
  metaTitle: "Dog Training Areas: Whitley Bay, North Shields, Tynemouth & more",
  metaDescription:
    "Full Day Training with pick up and drop off, 1-1 Training and Online Training across Whitley Bay, North Shields, Tynemouth, Cullercoats, Wallsend, Shiremoor, Backworth, Holywell, Cramlington and Blyth.",
  eyebrow: "North Tyneside & South East Northumberland",
  intro: [
    "We started in Tynemouth and now train dogs right across North Tyneside and up to Cramlington and Blyth. Find your area below to see what we offer there and how to get started.",
    "Every service starts with a free meet & greet, and our booking form checks your postcode for you.",
  ],
  servicesHeading: "What we offer in every area",
  outsideHeading: "Not on the list?",
  outside: [
    "Online Training works wherever you live: custom homework from our trainers every week, an end of week review and 24/7 chat with our trainers in our app.",
    "If you're close to one of the areas above, send us a message and we'll let you know whether we can reach you for Full Day Training or 1-1 Training.",
  ],
};

export const areas: Area[] = [
  {
    id: "whitley-bay",
    name: "Whitley Bay",
    postcodes: ["NE25", "NE26"],
    intro:
      "Whitley Bay spans two postcodes, NE25 and NE26, and we cover both, so wherever you live in the town, you're within our area.",
    booking:
      "Pop your Whitley Bay postcode into our booking form and choose the service you're interested in. We'll be in touch to arrange your free meet & greet.",
  },
  {
    id: "north-shields",
    name: "North Shields",
    postcodes: ["NE29", "NE30"],
    intro:
      "North Shields stretches across NE29 and NE30. We cover both postcodes, so the whole town is within our area.",
    booking:
      "Book through our form with your North Shields postcode, or message us first if you'd like to talk through which service suits your dog.",
  },
  {
    id: "tynemouth",
    name: "Tynemouth",
    postcodes: ["NE30"],
    intro:
      "Tynemouth is where Nelly & Nova began, and it's still at the heart of where we work, covering the NE30 postcode.",
    booking:
      "If you're in Tynemouth, start with our booking form and we'll arrange a free meet & greet with you and your dog.",
  },
  {
    id: "cullercoats",
    name: "Cullercoats",
    postcodes: ["NE30"],
    intro:
      "Cullercoats sits in NE30 alongside Tynemouth and part of North Shields, so it's well inside the area we cover every week.",
    booking:
      "Enter your Cullercoats postcode on our booking form to request a free meet & greet, or message us with any questions first.",
  },
  {
    id: "wallsend",
    name: "Wallsend",
    postcodes: ["NE28"],
    intro:
      "We cover Wallsend across the NE28 postcode, so dogs here can join Full Day Training with pick up and drop off just like the rest of North Tyneside.",
    booking:
      "Use our booking form with your Wallsend postcode, and we'll get back to you about a free meet & greet.",
  },
  {
    id: "shiremoor",
    name: "Shiremoor",
    postcodes: ["NE27"],
    intro:
      "Shiremoor shares the NE27 postcode with Backworth, one of our main areas, so it's well covered for every service we offer.",
    booking:
      "Request a free meet & greet through our booking form with your Shiremoor postcode, or drop us a message if you'd like to chat first.",
  },
  {
    id: "backworth",
    name: "Backworth",
    postcodes: ["NE27"],
    intro:
      "Backworth is one of our main areas, alongside Tynemouth, and we cover the whole of NE27.",
    booking:
      "If you're in Backworth, our booking form is the quickest way to start. We'll then be in touch to book your free meet & greet.",
  },
  {
    id: "holywell",
    name: "Holywell",
    postcodes: ["NE25"],
    intro:
      "Holywell is in NE25, a postcode it shares with part of Whitley Bay, and it's included in our Full Day Training pick up and drop off.",
    booking:
      "Add your Holywell postcode to our booking form to request a free meet & greet, or send us a message with any questions.",
  },
  {
    id: "cramlington",
    name: "Cramlington",
    postcodes: ["NE23"],
    intro:
      "As we've grown beyond Tynemouth, Cramlington has become one of the areas we now travel to, covering the NE23 postcode.",
    booking:
      "Book with your Cramlington postcode and we'll confirm your free meet & greet. If you'd like to check anything first, just message us.",
  },
  {
    id: "blyth",
    name: "Blyth",
    postcodes: ["NE24"],
    intro:
      "Blyth, in NE24, is one of the newer areas we travel to, so dogs here can now train with us in person as well as online.",
    booking:
      "Use our booking form with your Blyth postcode to request a free meet & greet, or message us if you have any questions.",
  },
];
