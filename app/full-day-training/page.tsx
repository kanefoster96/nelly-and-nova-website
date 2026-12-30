import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { Reviews } from "@/components/Reviews";
import { AreasLink } from "@/components/AreasLink";
import { Marquee } from "@/components/ui/Marquee";
import { ContentSection } from "@/components/ContentSection";
import { media } from "@/config/media";
import { walkTrainPage, priceText, schedule, fullDayTimes } from "@/config/site";

export const metadata: Metadata = {
  title: "Full Day Training",
  description: `Full Day Training across Whitley Bay, Cramlington and North Tyneside: we collect your dog from home ${fullDayTimes.collect}, train them in the real world all day and bring them home ${fullDayTimes.home} with a 5 minute handover. ${schedule.days}, ${priceText.fullDayMember} a week as a member or ${priceText.fullDay} one off. Free meet & greet.`,
};

export default function FullDayTrainingPage() {
  const { intro, van, report, meetGreet } = walkTrainPage;
  return (
    <>
      <Nav />
      <main id="main" className="flex-1">
        <ContentSection
          first
          as="h1"
          align="center"
          size="md"
          imagePosition="afterTitle"
          eyebrow={intro.eyebrow}
          titleLines={intro.titleLines}
          paragraphs={intro.paragraphs}
          imageSrc={media.walkTrain.hero}
          imageAlt="Nelly & Nova training van in a field"
          imageAspect="aspect-[16/10]"
          priority
        />

        <Marquee />

        <ContentSection
          size="xl"
          eyebrow={van.eyebrow}
          titleLines={van.titleLines}
          paragraphs={van.paragraphs}
          imageSrc={media.walkTrain.van}
          imageAlt="A dog travelling safely in a transport crate"
        />

        <ContentSection
          size="xl"
          eyebrow={report.eyebrow}
          titleLines={report.titleLines}
          paragraphs={report.paragraphs}
          imageSrc={media.walkTrain.report}
          imageAlt="A phone showing a Nelly & Nova training report card"
          imageAspect="aspect-[3/5]"
          imageMaxWidth="max-w-sm"
        />

        <ContentSection
          align="center"
          size="md"
          eyebrow={meetGreet.eyebrow}
          titleLines={meetGreet.titleLines}
          paragraphs={meetGreet.paragraphs}
          imageSrc={media.walkTrain.meetGreet}
          imageAlt="Two Nelly & Nova trainers with their dogs on a woodland path"
          imageAspect="aspect-[16/11]"
          cta
        />

        <AreasLink service="Full Day Training with pick up and drop off" />

        <Reviews />
      </main>
      <Footer />
    </>
  );
}
