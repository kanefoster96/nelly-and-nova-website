import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";
import { getBunnyHost, getDogSkills, getDrillDetails, getSkillLibrary, type DogSkills, type DrillDetails, type SkillLibrary } from "@/data/skills";

export type SkillsData = {
  lib: SkillLibrary;
  dog: DogSkills | null;
  details: Record<string, DrillDetails>;
  bunnyHost: string | null;
};

/**
 * The library, a dog's state on it (when `dogId` is given), and the drill
 * details the viewer may read (every drill for trainers; an owner's
 * unlocked drills only, which the database enforces). Reloads on focus.
 */
export function useSkills(dogId: string | null, opts: { archived?: boolean } = {}) {
  const { isTrainer } = useAuth();
  const [data, setData] = useState<SkillsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(0);
  const archived = !!opts.archived;

  const load = useCallback(async () => {
    const n = ++live.current;
    try {
      const [lib, dog, details, bunnyHost] = await Promise.all([
        getSkillLibrary({ archived }),
        dogId ? getDogSkills(dogId) : Promise.resolve(null),
        getDrillDetails(),
        getBunnyHost().catch(() => null),
      ]);
      if (n !== live.current) return;
      setData({ lib, dog, details, bunnyHost });
      setError(null);
    } catch {
      if (n === live.current) setError("Couldn't load the drills. Pull down to try again.");
    }
  }, [dogId, archived]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return { data, error, reload: load, isTrainer };
}

/** A dog's name, for a page title. */
export function useDogName(dogId: string | null | undefined): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    if (!dogId) return;
    void supabase
      .from("dogs")
      .select("name")
      .eq("id", dogId)
      .maybeSingle()
      .then(({ data }) => on && setName((data?.name as string | undefined) ?? null));
    return () => {
      on = false;
    };
  }, [dogId]);
  return name;
}
