import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { ProfileView } from "@/components/ProfileView";
import { MeetGreetCard } from "@/components/profile/MeetGreetCard";
import { getOwnerDogInfo, londonToday } from "@/lib/dogs/owner-data";
import { getSessionWeather, type WeatherReminder } from "@/lib/weather/data";

export const metadata: Metadata = {
  title: "Your profile",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** The forecast only reaches about two weeks ahead. */
const FORECAST_DAYS = 14;

export default async function ProfilePage() {
  const todayISO = londonToday();
  const dogInfo = await getOwnerDogInfo();

  // Weather for each dog's real next session (when it's close enough to
  // forecast) → a coat reminder if it's wet or cold. No session, no reminder.
  const horizon = new Date(`${todayISO}T12:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + FORECAST_DAYS);
  const limit = horizon.toISOString().slice(0, 10);
  const dates = [
    ...new Set(
      Object.values(dogInfo)
        .map((d) => d.next?.date)
        .filter((d): d is string => !!d && d <= limit),
    ),
  ];
  const forecasts = await Promise.all(dates.map((d) => getSessionWeather(d)));
  const weather: Record<string, WeatherReminder> = {};
  dates.forEach((d, i) => {
    weather[d] = forecasts[i];
  });

  return (
    <>
      <Nav />
      <main id="main" className="flex-1">
        <section className="bg-ink pb-24 pt-28 sm:pt-32">
          <div className="mx-auto max-w-md px-4 sm:px-6">
            <MeetGreetCard />
            <ProfileView dogInfo={dogInfo} weather={weather} todayISO={todayISO} />
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
