import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/Button";
import { ArrowRightIcon } from "@/components/ui/Icons";
import { areas, areasPage } from "@/config/areas";
import { BOOKING_HREF, CONTACT_HREF, contact, fullDayTimes, schedule, site } from "@/config/site";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://nelly-and-nova-website.vercel.app").replace(/\/$/, "");

export const metadata: Metadata = {
  title: { absolute: `${areasPage.metaTitle} | ${site.name}` },
  description: areasPage.metaDescription,
  alternates: { canonical: "/areas" },
  openGraph: {
    title: `${areasPage.title} | ${site.name}`,
    description: areasPage.metaDescription,
    type: "website",
  },
};

/** The three services, as they apply in every area we cover. */
const services: { name: string; href: string; book: string; body: string; more?: { label: string; href: string } }[] = [
  {
    name: "Full Day Training",
    href: "/full-day-training",
    book: `${BOOKING_HREF}?service=full-day-training`,
    body: `We pick up and drop off every dog in every area on this page, Cramlington and Blyth included. We collect your dog from home ${fullDayTimes.collect}, train them in the real world all day and bring them home ${fullDayTimes.home}, with a 5 minute handover and homework for the week. ${schedule.days}, ${schedule.fullDayDogsPerDay} dogs a day.`,
  },
  {
    name: "1-1 Training",
    href: "/one-to-one",
    book: `${BOOKING_HREF}?service=one-to-one`,
    body: "1-1 sessions are available in every area.",
    more: { label: "How to prepare for your 1-1 session", href: "/one-to-one#prepare" },
  },
  {
    name: "Online Training",
    href: "/online-training",
    book: `${BOOKING_HREF}?service=online-training`,
    body: "Custom homework from our trainers every week, an end of week review and 24/7 chat with our trainers. It works wherever you live.",
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  "@id": `${SITE_URL}/#business`,
  name: site.name,
  description: site.description,
  url: SITE_URL,
  email: contact.email,
  telephone: contact.phone,
  areaServed: areas.map((a) => ({ "@type": "Place", name: a.name })),
  makesOffer: services.map((s) => ({
    "@type": "Offer",
    itemOffered: { "@type": "Service", name: s.name, url: `${SITE_URL}${s.href}` },
  })),
};

export default function AreasPage() {
  return (
    <>
      <Nav />
      <main id="main" className="flex-1">
        <script
          type="application/ld+json"
          // JSON.stringify output, with "<" escaped so it can't close the tag.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />

        <section className="bg-ink pb-24 pt-28 sm:pt-36">
          <div className="mx-auto max-w-2xl px-4 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
              {areasPage.eyebrow}
            </p>
            <h1 className="display-heading mt-4 text-4xl text-paper sm:text-5xl">
              {areasPage.title}
            </h1>
            {areasPage.intro.map((p) => (
              <p key={p} className="mt-6 text-paper/80">
                {p}
              </p>
            ))}

            <Image
              src={areasPage.images.hero.src}
              alt={areasPage.images.hero.alt}
              width={1200}
              height={800}
              sizes="(min-width: 672px) 640px, 100vw"
              className="mt-10 aspect-[3/2] w-full rounded-3xl object-cover"
            />

            <nav aria-label="Areas on this page" className="mt-10">
              <ul className="flex flex-wrap gap-2">
                {areas.map((a) => (
                  <li key={a.id}>
                    <a
                      href={`#${a.id}`}
                      className="inline-flex min-h-[44px] items-center rounded-full bg-white/[0.06] px-4 text-sm text-paper transition-colors hover:bg-white/10 hover:text-accent"
                    >
                      {a.name}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="mt-16">
              <h2 className="display-heading text-xl text-paper sm:text-2xl">
                {areasPage.servicesHeading}
              </h2>
              <ul className="mt-6 space-y-6">
                {services.map((s) => (
                  <li key={s.name}>
                    <Link href={s.href} className="font-semibold text-paper underline decoration-white/30 underline-offset-4 hover:text-accent">
                      {s.name}
                    </Link>
                    <p className="mt-2 text-paper/80">
                      {s.body}
                      {s.more && (
                        <>
                          {" "}
                          <Link href={s.more.href} className="text-paper underline decoration-white/30 underline-offset-4 hover:text-accent">
                            {s.more.label}
                          </Link>
                          .
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4">
                {areasPage.images.pair.map((img) => (
                  <Image
                    key={img.src}
                    src={img.src}
                    alt={img.alt}
                    width={800}
                    height={1000}
                    sizes="(min-width: 672px) 320px, 50vw"
                    className="aspect-[4/5] w-full rounded-3xl object-cover"
                  />
                ))}
              </div>
            </div>

            <div className="mt-20 space-y-20">
              {areas.map((a) => (
                <section key={a.id} id={a.id} aria-labelledby={`${a.id}-heading`} className="scroll-mt-28">
                  <h2 id={`${a.id}-heading`} className="display-heading text-2xl text-paper sm:text-3xl">
                    Dog training in {a.name}
                  </h2>
                  <p className="mt-2 text-sm text-paper-dim">
                    {a.postcodes.length > 1 ? "Postcodes" : "Postcode"} {a.postcodes.join(" and ")}
                  </p>
                  <p className="mt-5 text-paper/80">{a.intro}</p>
                  <p className="mt-4 text-paper/80">
                    Available in {a.name}:{" "}
                    <Link href="/full-day-training" className="text-paper underline decoration-white/30 underline-offset-4 hover:text-accent">
                      Full Day Training
                    </Link>{" "}
                    with pick up and drop off,{" "}
                    <Link href="/one-to-one" className="text-paper underline decoration-white/30 underline-offset-4 hover:text-accent">
                      1-1 Training
                    </Link>{" "}
                    and{" "}
                    <Link href="/online-training" className="text-paper underline decoration-white/30 underline-offset-4 hover:text-accent">
                      Online Training
                    </Link>
                    .
                  </p>
                  <p className="mt-4 text-paper/80">{a.booking}</p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Button href={BOOKING_HREF}>
                      Book now <ArrowRightIcon width={16} height={16} />
                    </Button>
                    <Button href={CONTACT_HREF} variant="secondary">
                      Contact us
                    </Button>
                  </div>
                </section>
              ))}
            </div>

            <div className="mt-20">
              <h2 className="display-heading text-xl text-paper sm:text-2xl">
                {areasPage.outsideHeading}
              </h2>
              {areasPage.outside.map((p) => (
                <p key={p} className="mt-5 text-paper/80">
                  {p}
                </p>
              ))}
              <div className="mt-8 flex flex-wrap gap-3">
                <Button href={`${BOOKING_HREF}?service=online-training`}>
                  Start Online Training <ArrowRightIcon width={16} height={16} />
                </Button>
                <Button href={CONTACT_HREF} variant="secondary">
                  Contact us
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
