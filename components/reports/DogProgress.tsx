"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useReports } from "@/lib/reports/client";
import { dogCompletion } from "@/lib/reports/completion";
import { resetAtFor, resetDogHomework } from "@/lib/reports/reset";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { getDog } from "@/lib/records/client";
import { CARD, PILL, QUIET } from "./styles";

/**
 * A dog's homework on their page. Skills, drills and their progress live in
 * the Nelly & Nova app only (the skills homework system), so the website
 * shows homework completion and points to the app. Trainers can still reset
 * homework to 100%.
 */
export function DogProgress({ dogId, mode }: { dogId: string; mode: "owner" | "trainer" }) {
  const [dogName, setDogName] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (mode !== "trainer") return;
    getDog(dogId)
      .then((d) => setDogName(d?.name))
      .catch(() => undefined);
  }, [dogId, mode]);
  return mode === "trainer" ? <TrainerProgress dogId={dogId} dogName={dogName} /> : <OwnerProgress dogId={dogId} />;
}

function useHomeworkPercent(dogId: string) {
  const { cards, progress, resets } = useReports();
  return useMemo(() => {
    const sent = cards.filter((c) => c.status !== "draft" && c.dogId === dogId);
    return { ...dogCompletion(sent, progress, dogId, resetAtFor(resets, dogId)), cards: sent.length };
  }, [cards, progress, resets, dogId]);
}

function OwnerProgress({ dogId }: { dogId: string }) {
  const homework = useHomeworkPercent(dogId);
  return (
    <section className={`${CARD} mt-8 p-5`}>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-paper">
          Homework <span className="text-paper-dim">· {homework.percent}% done</span>
        </span>
        <Link href="/profile/reports" className="text-paper-dim underline underline-offset-2 hover:text-paper">
          Report cards
        </Link>
      </div>
      <p className="mt-3 text-sm text-paper-dim">
        Skills and drills are in the{" "}
        <Link href="/app" className="text-paper underline underline-offset-2 hover:text-accent">
          Nelly &amp; Nova app
        </Link>
        .
      </p>
    </section>
  );
}

function TrainerProgress({ dogId, dogName }: { dogId: string; dogName?: string }) {
  const homework = useHomeworkPercent(dogId);
  const { confirm, dialog } = useConfirm();
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const name = dogName || "this dog";

  async function reset() {
    const ok = await confirm({
      title: `Reset ${name}'s homework to 100%?`,
      message: <>Use this when they book a 1-1. Missed homework before now stops counting{homework.percent < 100 ? ` (it's ${homework.percent}% now)` : ""}.</>,
      confirmLabel: "Reset to 100%",
    });
    if (!ok) return;
    try {
      await resetDogHomework(dogId);
      setMessage({ tone: "ok", text: `${name}'s homework is back to 100%.` });
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Couldn't reset." });
    }
  }

  return (
    <div className="mt-8 flex flex-col gap-6">
      <section className={`${CARD} p-5`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-paper">Homework</h2>
          <span className={`${PILL} ${homework.percent >= 100 ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-300"}`}>
            {homework.percent}%
          </span>
        </div>
        <p className="mt-1 text-sm text-paper-dim">
          {homework.cards === 0
            ? "No report cards sent yet."
            : `${homework.completed} of ${homework.total} report cards practised on 3 days.`}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/admin/reports" className={QUIET}>
            Write a report card
          </Link>
          <button type="button" onClick={reset} className={QUIET}>
            Reset to 100%
          </button>
        </div>
      </section>

      <p className="text-sm text-paper-dim">Skills and drills are set in the app, on the dog&apos;s page and in report cards.</p>
      {message && <p className={`text-sm ${message.tone === "ok" ? "text-emerald-300" : "text-red-300"}`}>{message.text}</p>}
      {dialog}
    </div>
  );
}
