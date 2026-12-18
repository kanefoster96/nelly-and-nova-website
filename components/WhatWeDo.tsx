import Image from "next/image";
import Link from "next/link";
import { Reveal } from "./ui/Reveal";
import { SectionHeading } from "./ui/SectionHeading";
import { Button } from "./ui/Button";
import { ArrowRightIcon } from "./ui/Icons";
import { services } from "@/config/site";

/**
 * "Three ways we can help": one minimal card per service (photo, name, a
 * one line summary and the price), each a link to the service's own page,
 * where all the details live. Then Book now / Contact us.
 */
export function WhatWeDo() {
  return (
    <section id="services" aria-labelledby="services-heading" className="bg-ink pb-24 pt-20 sm:pb-32 sm:pt-28">
      <div className="mx-auto max-w-2xl px-4 sm:px-6">
        <SectionHeading id="services-heading" align="center" eyebrow={services.eyebrow} lines={[services.heading]} />
        <Reveal delay={0.05}>
          <p className="mx-auto mt-5 max-w-md text-center text-paper/70">{services.lead}</p>
        </Reveal>
      </div>

      <ul className="mx-auto mt-14 grid max-w-2xl gap-6 px-4 sm:px-6 lg:max-w-6xl lg:grid-cols-3 lg:gap-8">
        {services.tabs.map((tab, i) => (
          <li key={tab.id}>
            <Reveal delay={i * 0.08} className="h-full">
              <Link
                href={tab.pageHref}
                className="group flex h-full flex-col overflow-hidden rounded-[1.75rem] bg-white/[0.04] transition-colors duration-300 hover:bg-white/[0.07] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                <div className="relative aspect-[16/10] overflow-hidden">
                  <Image
                    src={tab.image}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 22rem, (min-width: 640px) 42rem, 100vw"
                    className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                  />
                </div>

                <div className="flex flex-1 flex-col px-6 pb-7 pt-6 sm:px-7">
                  <h3 className="display-heading text-2xl uppercase leading-none text-paper sm:text-3xl">{tab.label}</h3>
                  <p className="mt-3 text-paper/70">{tab.summary}</p>

                  <div className="mt-auto flex items-end justify-between gap-4 pt-7">
                    <div>
                      <p className="flex items-baseline gap-2 text-paper">
                        <span className="display-heading text-3xl leading-none">{tab.price.amount}</span>
                        <span className="text-paper/70">{tab.price.unit}</span>
                      </p>
                      <p className="mt-1.5 text-sm text-paper/55">{tab.price.note}</p>
                    </div>
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-paper transition-transform duration-300 group-hover:translate-x-1"
                    >
                      <ArrowRightIcon width={18} height={18} />
                    </span>
                  </div>
                  <span className="sr-only">{services.more}</span>
                </div>
              </Link>
            </Reveal>
          </li>
        ))}
      </ul>

      <Reveal delay={0.05}>
        <div className="mx-auto mt-14 max-w-2xl px-4 text-center sm:px-6">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button href={services.ctaHref} size="lg" radius="xl">
              {services.cta}
              <ArrowRightIcon width={20} height={20} />
            </Button>
            <Button href={services.contactHref} variant="secondary" size="lg" radius="xl">
              {services.contactCta}
            </Button>
          </div>
          <p className="mx-auto mt-5 max-w-sm text-sm text-paper/55">{services.help}</p>
        </div>
      </Reveal>
    </section>
  );
}
