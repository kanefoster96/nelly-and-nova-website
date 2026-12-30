import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/Button";
import { ArrowRightIcon } from "@/components/ui/Icons";
import { AreasAccordion } from "@/components/AreasAccordion";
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
    body: `We pick up and drop off every dog in every area on this page, Cramlington and Blyth included. We collect your dog from home ${fullDayTimes.collect}, train them in the real world all day and bring them home ${fullDayTimes.home}, with a 5 minute handover and homework for the week. Available ${schedule.days}.`,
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

const linkClass = "text-paper underline decoration-white/30 underline-offset-4 hover:text-accent";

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

            <div className="mt-10">
              <AreasAccordion
                items={areas.map((a) => ({
                  id: a.id,
                  name: a.name,
                  content: (
                    <>
                      <p className="text-sm text-paper-dim">
                        {a.postcodes.length > 1 ? "Postcodes" : "Postcode"} {a.postcodes.join(" and ")}
                      </p>
                      <p className="mt-4 text-paper/80">{a.intro}</p>
                      <p className="mt-4 text-paper/80">
                        Available in {a.name}:{" "}
                        <Link href="/full-day-training" className={linkClass}>
                          Full Day Training
                        </Link>{" "}
                        with pick up and drop off,{" "}
                        <Link href="/one-to-one" className={linkClass}>
                          1-1 Training
                        </Link>{" "}
                        and{" "}
                        <Link href="/online-training" className={linkClass}>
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
                    </>
                  ),
                }))}
              />
            </div>

            <div className="mt-12 grid grid-cols-3 gap-2 sm:gap-3">
              {areasPage.images.map((img) => (
                <Image
                  key={img.src}
                  src={img.src}
                  alt={img.alt}
                  width={400}
                  height={400}
                  sizes="(min-width: 672px) 210px, 33vw"
                  className="aspect-square w-full rounded-2xl object-cover"
                />
              ))}
            </div>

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
                          <Link href={s.more.href} className={linkClass}>
                            {s.more.label}
                          </Link>
                          .
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-16">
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
