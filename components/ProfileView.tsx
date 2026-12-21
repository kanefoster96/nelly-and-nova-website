"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "./ui/Button";
import {
  CalendarIcon,
  ReportIcon,
  ArrowRightIcon,
  UserIcon,
  HelpCircleIcon,
  StarIcon,
} from "./ui/Icons";
import {
  useSession,
  useAuthStatus,
  signOut,
  setActiveDog,
  setAccountPhoto,
  accountDisplayName,
} from "@/lib/auth/session";
import { useUnseenReportCount } from "@/lib/reports/seen";
import { AvatarUpload } from "./ui/AvatarUpload";
import { useReports } from "@/lib/reports/client";
import { resetAtFor } from "@/lib/reports/reset";
import { dogCompletion, monthsAgoISO } from "@/lib/reports/completion";
import { formatSessionDate } from "@/lib/schedule/sessions";
import { pillarProgress, pillarLevel, accountLevel } from "@/config/skills";
import { useSkills, learntSet } from "@/lib/skills/store";
import { HeatReminder } from "./profile/HeatReminder";
import { LatestCommunityPost } from "./profile/LatestCommunityPost";
import { CompleteHomework } from "./profile/CompleteHomework";
import { clockTime, sessionLabel, type OwnerDogInfo } from "@/lib/dogs/owner-format";
import { useHolidays, holidayCoveringDate } from "@/lib/holidays/store";
import { formatRange } from "@/lib/holidays/dates";
import type { WeatherReminder } from "@/lib/weather/data";

/**
 * The account profile, centred on the dog. Everything shown is real: the dog's
 * breed and age from their record, their next booked session, skills and
 * homework from the trainer. An owner with no dog on their account yet (a new
 * enquiry) sees a simple empty state, never sample data.
 */
export function ProfileView({
  dogInfo,
  weather,
  todayISO,
}: {
  /** Real details per dog id, read on the server. */
  dogInfo: Record<string, OwnerDogInfo>;
  /** Forecast keyed by session date (only dates close enough to forecast). */
  weather: Record<string, WeatherReminder>;
  todayISO: string;
}) {
  const session = useSession();
  const authStatus = useAuthStatus();
  const unseen = useUnseenReportCount(session?.dogId);
  const { cards: reportCards, progress, resets } = useReports();
  const skills = useSkills();
  const holidays = useHolidays();
  const router = useRouter();

  // Homework completion over the past 6 months (shown as a header stat). Cards
  // count from the later of any trainer reset or the 6-month cutoff. No
  // homework set yet shows a dash, not a made up 100%.
  const homework = useMemo(() => {
    const sixMonthsAgo = monthsAgoISO(todayISO, 6);
    const reset = resetAtFor(resets, session?.dogId);
    const since = [reset, sixMonthsAgo].filter(Boolean).sort().pop();
    const sent = reportCards.filter((c) => c.status !== "draft");
    return dogCompletion(sent, progress, session?.dogId, since);
  }, [reportCards, progress, resets, session?.dogId, todayISO]);

  function logout() {
    void signOut();
    router.push("/");
  }

  if (authStatus === "loading") {
    return (
      <div className="rounded-3xl bg-white/[0.04] p-8 text-center ring-1 ring-white/10">
        <p className="text-paper-dim">Loading…</p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="rounded-3xl bg-white/[0.04] p-8 text-center ring-1 ring-white/10">
        <h2 className="display-heading text-2xl text-paper">
          You&apos;re not logged in
        </h2>
        <p className="mx-auto mt-3 max-w-sm text-paper/75">
          Log in to see your dog&apos;s profile and training progress.
        </p>
        <div className="mt-6 flex justify-center">
          <Button href="/login" radius="xl">
            Log in
          </Button>
        </div>
      </div>
    );
  }

  const dogs = session.dogs ?? [];

  // No dog on the account yet (a new enquiry, or an account we set up before
  // the dog was added): just the real state, nothing else.
  if (dogs.length === 0 || !session.dogId) {
    return <NoDogYet onLogout={logout} />;
  }

  // The account can hold several dogs; show the active one, and offer a switch.
  const info: OwnerDogInfo | undefined = dogInfo[session.dogId];
  const name = session.dogName;
  const photo = session.dogPhoto;
  const multiDog = dogs.length > 1;

  // Skill levels: each pillar has its own level; the account level is the
  // rounded-up average of the three (so strong pillars aren't dragged down).
  const learnt = learntSet(skills, session.dogId);
  const level = accountLevel(learnt, skills.pillars);

  // The active dog's real next session (from their bookings and place).
  const next = info?.next ?? null;
  const sessionDate = next?.date ?? "";
  const sessionIsToday = sessionDate === todayISO;
  const closed = sessionDate ? holidayCoveringDate(holidays, sessionDate) : null;
  const forecast = sessionDate ? weather[sessionDate] ?? null : null;

  const stats = (
    <div className="flex flex-1 items-center justify-around">
      <Stat label="Level" value={level} />
      <Stat label="Age" value={info?.age ?? "Not set"} />
      <Stat label="Homework" value={homework.total > 0 ? `${homework.percent}%` : "None yet"} />
    </div>
  );

  return (
    <div>
      {multiDog ? (
        <>
          {/* Shared account header — joint photo left, pack name beside it to
              keep it compact. The photo becomes the account avatar everywhere. */}
          <div className="flex items-center gap-4">
            <AvatarUpload
              value={session.accountPhoto ?? null}
              onSelect={setAccountPhoto}
              size={64}
              label="Add"
            />
            <div className="min-w-0">
              <h1 className="display-heading text-2xl text-paper">
                {accountDisplayName(session)}
              </h1>
              <p className="text-sm text-paper/70">Your pack · tap photo to add</p>
            </div>
          </div>

          <hr className="my-5 border-t border-white/10" />

          {/* Per-dog: name pills to toggle between dogs, stats for the active one. */}
          <div className="flex items-stretch gap-4">
            <div className="flex w-32 shrink-0 flex-col gap-2">
              {dogs.map((d) => {
                const isActive = d.id === session.dogId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setActiveDog(d.id)}
                    aria-pressed={isActive}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                      isActive
                        ? "bg-accent text-accent-ink"
                        : "bg-white/[0.04] text-paper hover:bg-white/[0.08]"
                    }`}
                  >
                    <span className="h-7 w-7 shrink-0 overflow-hidden rounded-full">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={d.photo} alt="" className="h-full w-full object-cover" />
                    </span>
                    <span className="truncate text-sm font-semibold">{d.name}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-1 items-center rounded-2xl bg-white/[0.04] px-1 ring-1 ring-white/10">
              {stats}
            </div>
          </div>
          {/* No name/breed here — the pack name is at the top and the selected
              dog is shown on the toggle. */}
        </>
      ) : (
        <>
          {/* Single dog — Instagram-style: photo left, stats right. */}
          <div className="flex items-center gap-6">
            <span className="h-20 w-20 shrink-0 overflow-hidden rounded-full sm:h-24 sm:w-24">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt={name} className="h-full w-full object-cover" />
            </span>
            {stats}
          </div>

          <div className="mt-4">
            <h1 className="display-heading text-2xl text-paper">{name}</h1>
            {info?.breed && (
              <p className="mt-0.5 text-sm text-paper/70">{info.breed}</p>
            )}
          </div>
        </>
      )}

      {/* Stats & skills — three pillars, each showing how many skills the dog
          has learnt out of the total. The trainer sets these; owners see the
          level only. */}
      <div className="mt-6">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
          Stats &amp; skills
        </h2>
        <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          <div className="space-y-2.5">
            {skills.pillars.map((pillar) => {
              const { learnt: done, total } = pillarProgress(pillar, learnt);
              return (
                <PillarStat
                  key={pillar.id}
                  name={pillar.name}
                  blurb={pillar.blurb}
                  level={pillarLevel(pillar, learnt)}
                  pct={total ? (done / total) * 100 : 0}
                />
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-paper-dim">
            Assessed and marked off by your trainer.
          </p>
        </div>
      </div>

      {/* Reports · Homework · Practice — the three things they do each visit. */}
      <div className="mt-8 grid grid-cols-3 gap-2.5">
        <Link
          href="/profile/reports"
          className="relative flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2.5 text-center text-sm font-semibold leading-tight text-accent-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ReportIcon width={18} height={18} className="shrink-0" />
          Reports
          {unseen > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white">
              {unseen}
            </span>
          )}
        </Link>
        <CompleteHomework dogId={session.dogId} todayISO={todayISO} />
        <Link
          href="/profile/practice"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2.5 text-center text-sm font-semibold leading-tight text-paper transition-colors hover:border-white/35"
        >
          <StarIcon width={18} height={18} className="shrink-0" />
          Practice
        </Link>
      </div>

      {/* Your next session — type + day, any notices (holiday/weather), then
          rescheduling / booking extra sessions. */}
      <div className="mt-10">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
          Your next session
        </h2>
        {next ? (
          <div className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10">
            {/* Session type, with the date (and time for a 1-1) underneath. */}
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-accent">
                <CalendarIcon width={22} height={22} />
              </span>
              <div>
                <p className="font-semibold text-paper">{sessionLabel(next.kind)}</p>
                <p className="text-sm text-paper/70">
                  {sessionIsToday ? "Today · " : ""}
                  {formatSessionDate(sessionDate)}
                  {next.startTime ? ` · ${clockTime(next.startTime)}` : ""}
                </p>
              </div>
            </div>

            {/* Important notices: heat day time change, closure, weather. */}
            <HeatReminder sessionDate={sessionDate} />
            {closed && (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
                <span className="text-2xl leading-none" aria-hidden>🏖️</span>
                <p className="text-sm text-paper/85">
                  <span className="font-semibold text-paper">We&apos;re closed</span> for our
                  holiday ({formatRange(closed)}). {name}&apos;s place is safe and
                  everything starts again as normal once we&apos;re back.
                </p>
              </div>
            )}
            {forecast && !closed && (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-sky-500/10 p-4 ring-1 ring-sky-400/25">
                <span className="text-2xl leading-none" aria-hidden>{forecast.emoji}</span>
                <p className="text-sm text-paper/85">
                  <span className="font-semibold text-sky-200">{forecast.label}</span> for{" "}
                  {sessionIsToday ? "today's session" : formatSessionDate(sessionDate)}. Remember
                  to pack a coat for {name}.
                </p>
              </div>
            )}

            <Link
              href="/profile/sessions"
              className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/[0.02] px-4 py-3 transition-colors hover:border-white/35"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium text-paper">Upcoming sessions</span>
                <span className="block text-xs text-paper-dim">
                  See what&apos;s booked and anything to pay
                </span>
              </span>
              <ArrowRightIcon width={16} height={16} className="shrink-0 text-paper-dim" />
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl bg-white/[0.04] p-5 text-sm text-paper/70 ring-1 ring-white/10">
            No sessions booked yet. Once {name} is booked in, the next one shows here.
          </div>
        )}
      </div>

      {/* Their latest community post, or a nudge to share their first */}
      <LatestCommunityPost />

      {/* Your dogs — quick links to each dog's full record. */}
      <div className="mt-10">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Your dogs</h2>
          <Link href="/profile/dogs/new" className="text-xs text-paper-dim underline underline-offset-2 hover:text-paper">
            + Add a dog
          </Link>
        </div>
        {dogs.length === 0 ? (
          <Link
            href="/profile/dogs/new"
            className="block rounded-2xl border border-white/15 bg-white/[0.02] px-4 py-4 text-sm text-paper-dim transition-colors hover:border-white/35"
          >
            Add your dog to get started →
          </Link>
        ) : (
          <div className="grid gap-2">
            {dogs.map((d) => (
              <Link
                key={d.id}
                href={`/profile/dogs/${d.id}`}
                className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.02] px-4 py-3 transition-colors hover:border-white/35"
              >
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-white/10">
                  {d.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.photo} alt="" className="h-full w-full object-cover" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-paper">{d.name}</span>
                  <span className="block text-sm text-paper-dim">Details, health, vet &amp; documents</span>
                </span>
                <ArrowRightIcon width={18} height={18} className="ml-auto text-paper-dim" />
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Account holder information — the overall account manager. */}
      <div className="mt-4">
        <Link
          href="/profile/account"
          className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.02] px-4 py-4 transition-colors hover:border-white/35"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-paper">
            <UserIcon width={20} height={20} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-paper">
              Account holder information
            </span>
            <span className="block text-sm text-paper-dim">
              Your details, contact info and password
            </span>
          </span>
          <ArrowRightIcon width={18} height={18} className="ml-auto text-paper-dim" />
        </Link>
      </div>

      {/* Log out */}
      <div className="mt-4 flex justify-center">
        <Button variant="ghost" radius="xl" onClick={logout}>
          Log out
        </Button>
      </div>
    </div>
  );
}

/**
 * A new owner with no dog on their account yet. Their enquiry card (above, on
 * the page) carries the dog's name; here we only explain what comes next and
 * keep their account a tap away. No stats, skills or sessions to show yet.
 */
function NoDogYet({ onLogout }: { onLogout: () => void }) {
  return (
    <div className="mt-6">
      <div className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10">
        <h2 className="text-base font-semibold text-paper">Your dog&apos;s profile</h2>
        <p className="mt-2 text-sm text-paper/70">
          Once your dog is on your account, their sessions, homework and report cards
          all show here. Any questions in the meantime, just message us.
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link
            href="/messages"
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-90"
          >
            Message us
          </Link>
          <Link
            href="/profile/dogs/new"
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:border-white/35"
          >
            Register your dog
          </Link>
        </div>
      </div>

      <div className="mt-4">
        <Link
          href="/profile/account"
          className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.02] px-4 py-4 transition-colors hover:border-white/35"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-paper">
            <UserIcon width={20} height={20} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-paper">Account holder information</span>
            <span className="block text-sm text-paper-dim">Your details, contact info and password</span>
          </span>
          <ArrowRightIcon width={18} height={18} className="ml-auto text-paper-dim" />
        </Link>
      </div>

      <div className="mt-4 flex justify-center">
        <Button variant="ghost" radius="xl" onClick={onLogout}>
          Log out
        </Button>
      </div>
    </div>
  );
}

/**
 * One skill pillar — name + a thin progress line. An info icon reveals what the
 * pillar is based on, keeping the row compact. No numeric score is shown.
 */
function PillarStat({
  name,
  blurb,
  level,
  pct,
}: {
  name: string;
  blurb: string;
  level: number;
  pct: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex items-center gap-1.5">
        <span className="text-sm font-medium text-paper">{name}</span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`What is ${name} based on?`}
          aria-expanded={open}
          className="text-paper-dim transition-colors hover:text-paper"
        >
          <HelpCircleIcon width={14} height={14} />
        </button>
        <span className="ml-auto rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
          Level {level}
        </span>
      </div>
      {open && <p className="mt-0.5 text-xs text-paper-dim">{blurb}</p>}
      <div className="mt-1 h-1 rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-accent transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** One stat column in the Instagram-style header — word above, number below. */
function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="text-xs font-medium uppercase tracking-wide text-paper-dim">
        {label}
      </span>
      <span className="text-lg font-bold text-paper sm:text-xl">{value}</span>
    </div>
  );
}
