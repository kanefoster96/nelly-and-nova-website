/**
 * Sample dog profile (training plan) so the profile renders until the
 * schedule is live. Report cards are real now (lib/reports/client.ts).
 */
import type { DogProfile } from "./types";

export const sampleDog: DogProfile = {
  name: "Nova",
  photo: "/placeholders/dog-avatar-01.svg",
  breed: "Fox Red Labrador",
  age: "2 yrs",
  sessions: 8,
  level: 2,
  plan: {
    service: "Full Day Training",
    day: "Thursdays",
    dayId: "thu",
    cadence: "weekly",
    note: "Collection 7:30 to 9:00am · Drop off 4:00 to 5:30pm",
  },
  skills: [
    { label: "Engagement", level: 4, of: 5 },
    { label: "Loose lead", level: 3, of: 5 },
    { label: "Recall", level: 3, of: 5 },
    { label: "Settling", level: 2, of: 5 },
  ],
};
