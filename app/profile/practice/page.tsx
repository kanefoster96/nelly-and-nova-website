import type { Metadata } from "next";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { BACK, CARD, EYEBROW, TITLE, INTRO, PRIMARY } from "@/components/reports/styles";

export const metadata: Metadata = {
  title: "Practice",
  robots: { index: false, follow: false },
};

/**
 * Practice lives in the Nelly & Nova app now: each skill's drills, what's
 * unlocked, and practising once a day. Old links (notifications, chat) still
 * land here, so this points the way.
 */
export default function PracticePage() {
  return (
    <>
      <Nav />
      <main id="main" className="flex-1">
        <section className="bg-ink pb-24 pt-28 sm:pt-32">
          <div className="mx-auto max-w-md px-4 sm:px-6">
            <Link href="/profile" className={BACK}>
              ← Back to profile
            </Link>
            <div className={`${CARD} mt-6 p-5`}>
              <p className={EYEBROW}>Practice</p>
              <h1 className={`mt-1 ${TITLE}`}>It&apos;s in the app</h1>
              <p className={`mt-2 ${INTRO}`}>
                Your dog&apos;s skills, homework and drills are in the Nelly &amp; Nova app. Practise once a day and send us a video or a note any time.
              </p>
              <Link href="/app" className={`${PRIMARY} mt-5 inline-flex`}>
                Open the app
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
