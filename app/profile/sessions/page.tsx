import type { Metadata } from "next";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { OneToOnePayments } from "@/components/profile/OneToOnePayments";
import { createClient } from "@/lib/supabase/server";
import { getOwnerDogInfo, londonToday } from "@/lib/dogs/owner-data";
import { clockTime, sessionLabel } from "@/lib/dogs/owner-format";
import { formatSessionDate } from "@/lib/schedule/sessions";

export const metadata: Metadata = {
  title: "Upcoming sessions",
  robots: { index: false, follow: false },
};

// "Today" is evaluated per request so the session list is current.
export const dynamic = "force-dynamic";

/** How far ahead the list reaches. */
const WEEKS = 8;

export default async function SessionsPage() {
  const todayISO = londonToday();
  const supabase = await createClient();
  const [info, dogsRes] = await Promise.all([
    getOwnerDogInfo(WEEKS * 7),
    supabase.from("dogs").select("id, name").order("sort_order"),
  ]);
  // Only this account's dogs come back (Row Level Security); keep those we have sessions info for.
  const dogs = ((dogsRes.data ?? []) as { id: string; name: string }[]).filter((d) => info[d.id]);

  return (
    <>
      <Nav />
      <main id="main" className="flex-1">
        <section className="bg-ink pb-24 pt-28 sm:pt-32">
          <div className="mx-auto max-w-md px-4 sm:px-6">
            <Link
              href="/profile"
              className="text-sm text-paper-dim underline underline-offset-2 hover:text-accent"
            >
              ← Back to profile
            </Link>
            <h1 className="display-heading mt-4 text-3xl text-paper sm:text-4xl">
              Upcoming sessions
            </h1>
            <div className="mt-6">
              <OneToOnePayments todayISO={new Date().toISOString()} />

              {dogs.length === 0 ? (
                <p className="rounded-2xl bg-white/[0.04] p-5 text-sm text-paper/70 ring-1 ring-white/10">
                  No sessions booked yet. Once your dog is booked in, their sessions
                  show here.
                </p>
              ) : (
                <div className="space-y-8">
                  {dogs.map((dog) => {
                    const upcoming = info[dog.id]?.upcoming ?? [];
                    return (
                      <div key={dog.id}>
                        {dogs.length > 1 && (
                          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
                            {dog.name}
                          </h2>
                        )}
                        {upcoming.length === 0 ? (
                          <p className="rounded-2xl bg-white/[0.04] p-5 text-sm text-paper/70 ring-1 ring-white/10">
                            No sessions booked for {dog.name} in the next {WEEKS} weeks.
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {upcoming.map((s) => (
                              <li
                                key={`${s.date}-${s.kind}-${s.startTime ?? ""}`}
                                className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] px-5 py-3.5"
                              >
                                <span className="text-sm font-medium text-paper">
                                  {s.date === todayISO ? "Today · " : ""}
                                  {formatSessionDate(s.date)}
                                </span>
                                <span className="shrink-0 text-xs text-paper-dim">
                                  {sessionLabel(s.kind)}
                                  {s.startTime ? ` · ${clockTime(s.startTime)}` : ""}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="mt-6 text-sm text-paper-dim">
                To cancel a day, ask for a new one or switch days, use the{" "}
                <Link href="/app" className="underline underline-offset-4 hover:text-paper">
                  Nelly &amp; Nova app
                </Link>{" "}
                or{" "}
                <Link href="/messages" className="underline underline-offset-4 hover:text-paper">
                  message us
                </Link>
                .
              </p>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
