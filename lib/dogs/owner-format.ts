/**
 * Shared shapes and formatting for an owner's real dog details and sessions.
 * Safe to import from client components (no server code here).
 */
export type OwnerSessionKind = "full_day" | "full_day_one_off" | "one_to_one";

export type OwnerSession = {
  date: string;
  kind: OwnerSessionKind;
  /** "14:00:00" for a 1-1, null for a Full Day. */
  startTime: string | null;
};

export type OwnerDogInfo = {
  breed: string | null;
  age: string | null;
  /** Sessions from today on (not cancelled), soonest first. */
  upcoming: OwnerSession[];
  next: OwnerSession | null;
};

/** Today in the UK, as YYYY-MM-DD. */
export function londonToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(now);
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "3 years", "7 months", "10 weeks". Null when there's no date of birth. */
export function ageFrom(dob: string | null, today: string): string | null {
  if (!dob) return null;
  const born = new Date(`${dob.slice(0, 10)}T12:00:00Z`);
  const now = new Date(`${today}T12:00:00Z`);
  if (Number.isNaN(born.getTime()) || born > now) return null;
  let months = (now.getUTCFullYear() - born.getUTCFullYear()) * 12 + (now.getUTCMonth() - born.getUTCMonth());
  if (now.getUTCDate() < born.getUTCDate()) months--;
  if (months >= 24) return `${Math.floor(months / 12)} years`;
  if (months >= 12) return months === 12 ? "1 year" : `1 year ${months - 12} month${months === 13 ? "" : "s"}`;
  if (months >= 3) return `${months} months`;
  const weeks = Math.floor((now.getTime() - born.getTime()) / (7 * 86_400_000));
  return `${weeks} week${weeks === 1 ? "" : "s"}`;
}

/** "Full Day Training" or "1-1 Training". */
export function sessionLabel(kind: OwnerSessionKind): string {
  return kind === "one_to_one" ? "1-1 Training" : "Full Day Training";
}

/** "14:00:00" → "2pm", "09:30:00" → "9:30am". */
export function clockTime(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 || 12;
  return m ? `${hour}:${String(m).padStart(2, "0")}${suffix}` : `${hour}${suffix}`;
}

