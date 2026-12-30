/**
 * The "Areas we serve" page (/areas). One section per area, each with its own
 * anchor (#whitley-bay), so the old Wix area pages can redirect straight to
 * the right place (next.config.ts).
 *
 * Only details confirmed elsewhere in this repo are used here: the postcodes
 * we cover (config/booking.ts, meetGreet.coverage), the days and times
 * (config/site.ts), and what Kane confirmed: Full Day pick up and drop off in
 * every area, 1-1s at a spot we choose (like Morpeth) or one the client picks, clients
 * in every area, and no "main" areas. No parks, travel times or local claims
 * we can't stand behind.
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
  metaTitle: "Dog Training in Whitley Bay, Cramlington & North Tyneside",
  metaDescription:
    "Dog training across Whitley Bay, Cramlington and North Tyneside: Full Day Training with pick up and drop off in every area we cover, 1-1 Training and Online Training. Find your area and see how to book.",
  eyebrow: "Whitley Bay, Cramlington & North Tyneside",
  intro: [
    "Nelly & Nova started out in Tynemouth, and today we train dogs right across Whitley Bay, Cramlington and North Tyneside. We currently have clients in every area below, and we can usually cover nearby areas too.",
    "Find your area to see what we offer there and how to get started.",
    "Full Day Training starts with a free meet & greet, and our booking form checks your postcode for you.",
  ],
  /**
   * Real Nelly & Nova photos only, resized to WebP for this page
   * (public/media/areas, made from the originals in public/media).
   */
  images: {
    hero: { src: "/media/areas/dogs-on-track.webp", alt: "Three dogs sitting together on a country track" },
    pair: [
      { src: "/media/areas/van-in-field.webp", alt: "Nelly & Nova training van in a field, ready for pick ups" },
      { src: "/media/areas/trainers-with-dogs.webp", alt: "Two Nelly & Nova trainers with their dogs on a woodland path" },
    ],
  },
  servicesHeading: "What we offer in every area",
  outsideHeading: "Not on the list?",
  outside: [
    "We can usually cover areas near the ones above too, so if yours isn't listed, get in touch and we'll let you know how we can help.",
    "Online Training works wherever you live: custom homework from our trainers every week, an end of week review and 24/7 chat with our trainers in our app.",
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
      "Tynemouth, in NE30, is where Nelly & Nova first started out, and we still have clients here today, just as we do in every area on this page.",
    booking:
      "If you're in Tynemouth, start with our booking form and we'll arrange a free meet & greet with you and your dog.",
  },
  {
    id: "cullercoats",
    name: "Cullercoats",
    postcodes: ["NE30"],
    intro:
      "Cullercoats sits in NE30, a postcode it shares with Tynemouth and part of North Shields, and it's fully covered for every service.",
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
      "Shiremoor shares the NE27 postcode with Backworth, and it's fully covered for every service we offer, Full Day pick up and drop off included.",
    booking:
      "Request a free meet & greet through our booking form with your Shiremoor postcode, or drop us a message if you'd like to chat first.",
  },
  {
    id: "backworth",
    name: "Backworth",
    postcodes: ["NE27"],
    intro:
      "We cover the whole of NE27, so dogs in Backworth can join any of our services, with pick up and drop off for Full Day Training.",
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
      "Cramlington, in NE23, gets the same service as everywhere else: we pick up and drop off every Full Day Training dog here, just as we do everywhere else on this page.",
    booking:
      "Book with your Cramlington postcode and we'll confirm your free meet & greet. If you'd like to check anything first, just message us.",
  },
  {
    id: "blyth",
    name: "Blyth",
    postcodes: ["NE24"],
    intro:
      "Blyth, in NE24, is fully covered too. We pick up and drop off Full Day Training dogs here, and we have clients in Blyth today.",
    booking:
      "Use our booking form with your Blyth postcode to request a free meet & greet, or message us if you have any questions.",
  },
];
