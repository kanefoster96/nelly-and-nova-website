/**
 * The logged-in owner's real dog details and sessions, read on the server with
 * their own session (Row Level Security: their dogs only). Nothing here is
 * sample data: an owner with no dog row gets an empty map, and a dog with no
 * booked sessions gets `next: null`.
 */
import { createClient } from "@/lib/supabase/server";
import { addDays, ageFrom, londonToday, type OwnerDogInfo, type OwnerSessionKind } from "./owner-format";

export type { OwnerDogInfo, OwnerSession, OwnerSessionKind } from "./owner-format";
export { londonToday } from "./owner-format";

/**
 * Every dog on the logged-in account, keyed by dog id, with real breed, age
 * and sessions for the next `days` days. Empty when logged out or on any error.
 */
export async function getOwnerDogInfo(days = 56): Promise<Record<string, OwnerDogInfo>> {
  const out: Record<string, OwnerDogInfo> = {};
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return out;

    const { data: dogs, error } = await supabase
      .from("dogs")
      .select("id, breed, date_of_birth")
      .eq("account_id", user.id);
    if (error || !dogs?.length) return out;

    const today = londonToday();
    const to = addDays(today, days);
    await Promise.all(
      (dogs as { id: string; breed: string | null; date_of_birth: string | null }[]).map(async (d) => {
        const { data } = await supabase.rpc("nn_dog_sessions", { p_dog_id: d.id, p_from: today, p_to: to });
        const upcoming = ((data ?? []) as { on_date: string; kind: string; start_time: string | null; cancelled: boolean }[])
          .filter((r) => !r.cancelled && ["full_day", "full_day_one_off", "one_to_one"].includes(r.kind))
          .map((r) => ({
            date: String(r.on_date).slice(0, 10),
            kind: r.kind as OwnerSessionKind,
            startTime: r.start_time ?? null,
          }))
          .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? "").localeCompare(b.startTime ?? ""));
        out[d.id] = {
          breed: d.breed?.trim() || null,
          age: ageFrom(d.date_of_birth, today),
          upcoming,
          next: upcoming[0] ?? null,
        };
      }),
    );
  } catch {
    // Fall through with whatever was read; never invent data.
  }
  return out;
}
