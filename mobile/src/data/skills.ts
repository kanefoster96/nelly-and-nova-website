import { supabase } from "@/lib/supabase";

import { uploadVideo, VIDEO_BUCKET, type PickedVideo } from "./homework/assigned";
import { pushNotices } from "./register";

/*
 * Skills and homework as one library (supabase/migrations/20261230*).
 *
 *   Pillar       Engagement, Skills, Mindset (fixed)
 *   Subcategory  inside one pillar, e.g. Marker words (skill_groups)
 *   Drill        one homework item (skills), linked into one or more
 *                subcategories, possibly in different pillars
 *
 * Each dog has ONE state per drill (dog_skills): no row = Locked, then
 * In training, then Complete. A shared drill is the same row everywhere, so
 * completing it anywhere completes it everywhere.
 *   subcategory bar  its drills, Complete of total
 *   pillar bar       DISTINCT drills across its subcategories, never twice
 * No levels: the order trainers unlock homework, and the bars, are the
 * progression. Archived drills and subcategories are hidden and not counted.
 *
 * Owners read a drill's name for every drill (Locked ones show greyed),
 * but its how to do it and media only once it's unlocked for their dog
 * (nn_skill_details). Trainers read everything.
 *
 * Nothing here is tied to an in person session: a report card is a card for
 * a dog (a day, or an online week), and practice is by dog and drill.
 */

export type PillarId = "engagement" | "skills" | "mindset";
export type SkillState = "locked" | "in_training" | "complete";
export type DogState = Record<string, Exclude<SkillState, "locked">>;

export const PILLARS: { id: PillarId; name: string; blurb: string }[] = [
  { id: "engagement", name: "Engagement", blurb: "Motivation, connection and willingness to work with the handler." },
  { id: "skills", name: "Skills", blurb: "Obedience, commands, positions and practical training behaviours." },
  { id: "mindset", name: "Mindset", blurb: "Emotional regulation, confidence, coping and decision making." },
];

export const pillarName = (id: string) => PILLARS.find((p) => p.id === id)?.name ?? "Skills";

export type Drill = { id: string; name: string; isNew: boolean; archived: boolean; groupIds: string[] };
export type DrillGroup = { id: string; pillar: PillarId; name: string; sortOrder: number; archived: boolean; drillIds: string[] };
export type SkillLibrary = { drills: Record<string, Drill>; groups: DrillGroup[] };

const pillarIndex = (p: string) => PILLARS.findIndex((x) => x.id === p);

/**
 * The library: drills and subcategories, in order. `archived` includes the
 * archived ones (the trainer's editor); otherwise only what's live.
 */
export async function getSkillLibrary(opts: { archived?: boolean } = {}): Promise<SkillLibrary> {
  const [skills, groups, items] = await Promise.all([
    supabase.from("skills").select("id, name, new_until, archived_at, sort_order"),
    supabase.from("skill_groups").select("id, pillar, name, sort_order, archived_at"),
    supabase.from("skill_group_items").select("group_id, skill_id, sort_order"),
  ]);
  if (skills.error) throw skills.error;
  if (groups.error) throw groups.error;
  if (items.error) throw items.error;
  const now = Date.now();
  const drills: Record<string, Drill> = {};
  for (const s of (skills.data ?? []) as { id: string; name: string; new_until: string | null; archived_at: string | null }[]) {
    if (s.archived_at && !opts.archived) continue;
    drills[s.id] = { id: s.id, name: s.name, isNew: !!s.new_until && Date.parse(s.new_until) > now, archived: !!s.archived_at, groupIds: [] };
  }
  const links = ((items.data ?? []) as { group_id: string; skill_id: string; sort_order: number }[]).sort((a, b) => a.sort_order - b.sort_order);
  const list: DrillGroup[] = ((groups.data ?? []) as { id: string; pillar: PillarId; name: string; sort_order: number; archived_at: string | null }[])
    .filter((g) => opts.archived || !g.archived_at)
    .sort((a, b) => pillarIndex(a.pillar) - pillarIndex(b.pillar) || a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((g) => ({ id: g.id, pillar: g.pillar, name: g.name, sortOrder: g.sort_order, archived: !!g.archived_at, drillIds: [] }));
  const byId = new Map(list.map((g) => [g.id, g]));
  for (const l of links) {
    const g = byId.get(l.group_id);
    const d = drills[l.skill_id];
    if (!g || !d) continue;
    g.drillIds.push(d.id);
    d.groupIds.push(g.id);
  }
  return { drills, groups: list };
}

/** Live subcategories of a pillar. */
export function groupsOf(lib: SkillLibrary, pillar: PillarId): DrillGroup[] {
  return lib.groups.filter((g) => g.pillar === pillar && !g.archived);
}

/** A subcategory's live drills, in order. */
export function drillsOf(lib: SkillLibrary, group: DrillGroup): Drill[] {
  return group.drillIds.map((id) => lib.drills[id]).filter((d): d is Drill => !!d && !d.archived);
}

/** Distinct live drills in a pillar. */
export function pillarDrillIds(lib: SkillLibrary, pillar: PillarId): Set<string> {
  const ids = new Set<string>();
  for (const g of groupsOf(lib, pillar)) for (const d of drillsOf(lib, g)) ids.add(d.id);
  return ids;
}

export type Bar = { done: number; inTraining: number; total: number };

function count(ids: Iterable<string>, state: DogState): Bar {
  const bar: Bar = { done: 0, inTraining: 0, total: 0 };
  for (const id of ids) {
    bar.total += 1;
    if (state[id] === "complete") bar.done += 1;
    else if (state[id] === "in_training") bar.inTraining += 1;
  }
  return bar;
}

export const groupBar = (lib: SkillLibrary, group: DrillGroup, state: DogState): Bar => count(new Set(drillsOf(lib, group).map((d) => d.id)), state);
export const pillarBar = (lib: SkillLibrary, pillar: PillarId, state: DogState): Bar => count(pillarDrillIds(lib, pillar), state);

/** The pillars and subcategories a drill sits in (live ones). */
export function placesOf(lib: SkillLibrary, drillId: string): { pillars: PillarId[]; groups: DrillGroup[] } {
  const groups = lib.groups.filter((g) => !g.archived && g.drillIds.includes(drillId));
  return { pillars: [...new Set(groups.map((g) => g.pillar))].sort((a, b) => pillarIndex(a) - pillarIndex(b)), groups };
}

export const stateOf = (state: DogState, id: string): SkillState => state[id] ?? "locked";

// --- A drill's guide and media ---------------------------------------------

export type DrillDetails = {
  description: string; // What it is
  steps: string[]; // How to do it, in order
  tips: string[]; // Good to know
  why: string; // Why
  video: { libraryId: string | null; videoId: string | null; url: string | null };
  photos: string[]; // storage paths in drill-media
};

/** The guide and media for drills the viewer may see (all, for trainers). */
export async function getDrillDetails(ids?: string[]): Promise<Record<string, DrillDetails>> {
  const { data, error } = await supabase.rpc("nn_skill_details", { p_ids: ids ?? null });
  if (error) throw error;
  const out: Record<string, DrillDetails> = {};
  type Row = {
    id: string;
    description: string | null;
    steps?: string[] | null;
    tips?: string[] | null;
    why?: string | null;
    video_library_id: string | null;
    video_id: string | null;
    video_url: string | null;
    photos: string[] | null;
  };
  for (const r of (data ?? []) as Row[]) {
    out[r.id] = {
      description: r.description ?? "",
      steps: r.steps ?? [],
      tips: r.tips ?? [],
      why: r.why ?? "",
      video: { libraryId: r.video_library_id, videoId: r.video_id, url: r.video_url },
      photos: r.photos ?? [],
    };
  }
  return out;
}

export const DRILL_MEDIA_BUCKET = "drill-media";
export const photoUrl = (path: string) => supabase.storage.from(DRILL_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;

/** Bunny Stream's CDN host for the drill videos (one setting, set by trainers). */
export async function getBunnyHost(): Promise<string | null> {
  const { data } = await supabase.from("app_settings").select("value").eq("key", "bunny_cdn_host").maybeSingle();
  return (data?.value as string | null) ?? null;
}

/**
 * The stream to play: a direct link if there is one, else the Bunny video's
 * HLS playlist (https://<host>/<video id>/playlist.m3u8), which expo-video
 * plays natively. Null when there's no video (the section is hidden).
 */
export function drillVideoUrl(d: DrillDetails | undefined, bunnyHost: string | null): string | null {
  if (!d) return null;
  if (d.video.url) return d.video.url;
  if (d.video.videoId && bunnyHost) return `https://${bunnyHost}/${d.video.videoId}/playlist.m3u8`;
  return null;
}

/** "https://iframe.mediadelivery.net/embed/123/abc…" or ".../play/123/abc…" → its IDs. */
export function parseBunnyLink(link: string): { libraryId: string; videoId: string } | null {
  const m = link.trim().match(/mediadelivery\.net\/(?:embed|play)\/(\d+)\/([0-9a-fA-F-]{8,64})/);
  return m ? { libraryId: m[1], videoId: m[2] } : null;
}

// --- A dog's drills ----------------------------------------------------------

export type Practice = { days: number; lastOn: string | null };
export type DogSkills = { dogId: string; state: DogState; practice: Record<string, Practice> };

/** A dog's state on every drill, and how often each has been practised. */
export async function getDogSkills(dogId: string): Promise<DogSkills> {
  const [rows, practice] = await Promise.all([
    supabase.from("dog_skills").select("skill_id, status").eq("dog_id", dogId),
    supabase.from("skill_practice").select("skill_id, practised_on").eq("dog_id", dogId),
  ]);
  if (rows.error) throw rows.error;
  const state: DogState = {};
  for (const r of (rows.data ?? []) as { skill_id: string; status: string | null }[]) {
    state[r.skill_id] = r.status === "in_training" ? "in_training" : "complete";
  }
  const p: Record<string, Practice> = {};
  for (const r of (practice.data ?? []) as { skill_id: string; practised_on: string }[]) {
    const cur = p[r.skill_id] ?? { days: 0, lastOn: null };
    cur.days += 1;
    if (!cur.lastOn || r.practised_on > cur.lastOn) cur.lastOn = r.practised_on;
    p[r.skill_id] = cur;
  }
  return { dogId, state, practice: p };
}

/** Owner: practise an unlocked drill today (once a day), with an optional note and video for the trainers. */
export async function practiseDrill(
  dogId: string,
  skillId: string,
  extras: { note?: string; video?: PickedVideo | null; onStage?: (stage: "uploading" | "saving") => void } = {},
): Promise<{ days: number; date: string }> {
  let videoPath: string | null = null;
  if (extras.video) {
    extras.onStage?.("uploading");
    videoPath = await uploadVideo("practice", extras.video);
  }
  extras.onStage?.("saving");
  const { data, error } = await supabase.rpc("nn_practise_skill", {
    p_dog: dogId,
    p_skill: skillId,
    p_note: extras.note?.trim() || null,
    p_video_path: videoPath,
    p_video_name: extras.video?.name ?? null,
  });
  if (error) {
    if (videoPath) void supabase.storage.from(VIDEO_BUCKET).remove([videoPath]);
    throw new Error(error.message || "Couldn't save today. Please try again.");
  }
  const r = data as { days: number; date: string; notices?: unknown };
  void pushNotices(r.notices);
  return { days: r.days, date: r.date };
}

// --- Search ------------------------------------------------------------------

/**
 * Drills matching a search, best first: the phrase in the title, then every
 * word in the title, then the phrase in how to do it, then every word
 * anywhere. Case insensitive, partial words; more words narrow it.
 * `within`: only these drills (an owner's unlocked ones).
 */
export function searchDrills(lib: SkillLibrary, details: Record<string, DrillDetails>, query: string, within?: Set<string>): Drill[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return [];
  const words = q.split(" ");
  const scored: { d: Drill; score: number }[] = [];
  for (const d of Object.values(lib.drills)) {
    if (d.archived || (within && !within.has(d.id)) || d.groupIds.length === 0) continue;
    const title = d.name.toLowerCase();
    const desc = (details[d.id]?.description ?? "").toLowerCase();
    let score = -1;
    if (title.includes(q)) score = 0;
    else if (words.every((w) => title.includes(w))) score = 1;
    else if (desc.includes(q)) score = 2;
    else if (words.every((w) => title.includes(w) || desc.includes(w))) score = 3;
    if (score >= 0) scored.push({ d, score });
  }
  return scored.sort((a, b) => a.score - b.score || a.d.name.localeCompare(b.d.name)).map((x) => x.d);
}

// --- Trainers: a dog's state, outside a card -----------------------------------

/** In training or Complete (a drill never goes back to Locked). Logged with the reason. */
export async function setDogSkill(dogId: string, skillId: string, status: "in_training" | "complete", reason?: string): Promise<void> {
  const { error } = await supabase.rpc("nn_set_dog_skill", { p_dog: dogId, p_skill: skillId, p_status: status, p_reason: reason?.trim() || null });
  if (error) throw new Error(error.message);
}

// --- Trainers: the library ------------------------------------------------------

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** Trainer: save a drill's How to do it, Good to know and Why (blank lines are dropped). */
export const saveDrillGuide = (id: string, g: { steps: string[]; tips: string[]; why: string }) =>
  rpc<void>("nn_save_skill_guide", { p_id: id, p_why: g.why, p_steps: g.steps, p_tips: g.tips });

export const saveDrill = (d: { id?: string | null; name: string; description: string; groupIds: string[] }) =>
  rpc<string>("nn_save_skill", { p_id: d.id ?? null, p_name: d.name, p_description: d.description, p_groups: d.groupIds });
export const archiveDrill = (id: string, archive: boolean) => rpc<void>("nn_archive_skill", { p_id: id, p_archive: archive });
export const linkDrill = (drillId: string, groupId: string, link: boolean) => rpc<void>("nn_link_skill", { p_skill: drillId, p_group: groupId, p_link: link });
export const moveDrill = (drillId: string, fromGroup: string, toGroup: string) => rpc<void>("nn_move_skill", { p_skill: drillId, p_from: fromGroup, p_to: toGroup });
export const saveGroup = (g: { id?: string | null; pillar: PillarId; name: string }) => rpc<string>("nn_save_skill_group", { p_id: g.id ?? null, p_pillar: g.pillar, p_name: g.name });
export const archiveGroup = (id: string, archive: boolean) => rpc<void>("nn_archive_skill_group", { p_id: id, p_archive: archive });
export const splitGroup = (id: string, name: string, drillIds: string[]) => rpc<string>("nn_split_skill_group", { p_id: id, p_name: name, p_skills: drillIds });
/** The order of a subcategory's drills (`groupId`), or of subcategories (`groupId` null). */
export const orderDrills = (groupId: string | null, ids: string[]) => rpc<void>("nn_order_skills", { p_group: groupId, p_ids: ids });
export const saveDrillMedia = (id: string, m: { libraryId: string | null; videoId: string | null; url: string | null; photos: string[] }) =>
  rpc<void>("nn_save_skill_media", { p_id: id, p_library_id: m.libraryId, p_video_id: m.videoId, p_video_url: m.url, p_photos: m.photos });
export const setBunnyHost = (host: string | null) => rpc<void>("nn_set_app_setting", { p_key: "bunny_cdn_host", p_value: host });

/** Upload a drill photo (trainers) into drill-media/skills/<drill>/…; returns its path. */
export async function uploadDrillPhoto(drillId: string, photo: { uri: string; mimeType?: string | null }): Promise<string> {
  const type = photo.mimeType || "image/jpeg";
  const ext = type.includes("png") ? "png" : type.includes("heic") ? "heic" : "jpg";
  const safe = drillId.replace(/[^A-Za-z0-9_.-]/g, "");
  const path = `skills/${safe}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const bytes = await (await fetch(photo.uri)).arrayBuffer();
  if (bytes.byteLength > 15 * 1024 * 1024) throw new Error("That photo is too big. Please pick a smaller one.");
  const { error } = await supabase.storage.from(DRILL_MEDIA_BUCKET).upload(path, bytes, { contentType: type });
  if (error) throw new Error("Couldn't upload the photo. Please try again.");
  return path;
}

// --- Report cards: Progress today ------------------------------------------------

export type CardChange = { skillId: string; toStatus: "in_training" | "complete"; reason: string | null };

/** A draft card's picked changes, and whether it's the first assessment. */
export async function getCardChanges(cardId: string): Promise<{ changes: CardChange[]; baseline: boolean }> {
  const [rows, card] = await Promise.all([
    supabase.from("report_card_skill_changes").select("skill_id, to_status, reason, sort_order").eq("report_card_id", cardId).order("sort_order"),
    supabase.from("report_cards").select("skills_baseline").eq("id", cardId).maybeSingle(),
  ]);
  if (rows.error) throw rows.error;
  return {
    changes: ((rows.data ?? []) as { skill_id: string; to_status: CardChange["toStatus"]; reason: string | null }[]).map((r) => ({ skillId: r.skill_id, toStatus: r.to_status, reason: r.reason })),
    baseline: !!(card.data as { skills_baseline?: boolean } | null)?.skills_baseline,
  };
}

/** Save a draft card's changes (they reach the dog when it's sent). Drafts only. */
export async function saveCardChanges(cardId: string, changes: CardChange[], baseline: boolean): Promise<void> {
  const del = await supabase.from("report_card_skill_changes").delete().eq("report_card_id", cardId);
  if (del.error) throw new Error("Couldn't save today's progress. Is the card already sent?");
  if (changes.length) {
    const { error } = await supabase
      .from("report_card_skill_changes")
      .insert(changes.map((c, i) => ({ report_card_id: cardId, skill_id: c.skillId, to_status: c.toStatus, reason: c.reason?.trim() || null, sort_order: i })));
    if (error) throw new Error("Couldn't save today's progress. Please try again.");
  }
  const { error } = await supabase.from("report_cards").update({ skills_baseline: baseline }).eq("id", cardId).eq("status", "draft");
  if (error) throw new Error("Couldn't save today's progress. Please try again.");
}

// --- What changed today -------------------------------------------------------

export type ChangeLine = { skillId: string; name: string; from: SkillState; to: SkillState; reason: string | null };
export type BarMove = { key: string; label: string; kind: "pillar" | "group"; before: Bar; after: Bar };
export type WhatChanged = { baseline: boolean; lines: ChangeLine[]; bars: BarMove[] };

/**
 * The bars a set of changes moved: each pillar and subcategory a changed
 * drill sits in, before and after (shared drills counted once per bar).
 */
export function barMoves(lib: SkillLibrary, before: DogState, after: DogState, changed: string[]): BarMove[] {
  const moves: BarMove[] = [];
  const pillars = new Set<PillarId>();
  const groups = new Set<string>();
  for (const id of changed) {
    const p = placesOf(lib, id);
    p.pillars.forEach((x) => pillars.add(x));
    p.groups.forEach((g) => groups.add(g.id));
  }
  for (const g of lib.groups) {
    if (!groups.has(g.id)) continue;
    const b = groupBar(lib, g, before);
    const a = groupBar(lib, g, after);
    if (a.done !== b.done) moves.push({ key: g.id, label: g.name, kind: "group", before: b, after: a });
  }
  for (const p of PILLARS) {
    if (!pillars.has(p.id)) continue;
    const b = pillarBar(lib, p.id, before);
    const a = pillarBar(lib, p.id, after);
    if (a.done !== b.done) moves.push({ key: p.id, label: p.name, kind: "pillar", before: b, after: a });
  }
  return moves;
}

function apply(state: DogState, id: string, to: SkillState) {
  if (to === "locked") delete state[id];
  else state[id] = to;
}

/** A sent card: what it changed, from the dog's history (owners and trainers). */
export async function getWhatChanged(cardId: string, dogId: string, lib: SkillLibrary): Promise<WhatChanged | null> {
  const [events, card] = await Promise.all([
    supabase.from("dog_skill_events").select("seq, skill_id, report_card_id, from_status, to_status, reason").eq("dog_id", dogId).order("seq"),
    supabase.from("report_cards").select("skills_baseline").eq("id", cardId).maybeSingle(),
  ]);
  if (events.error) throw events.error;
  type Ev = { seq: number; skill_id: string; report_card_id: string | null; from_status: SkillState; to_status: SkillState; reason: string | null };
  const all = (events.data ?? []) as Ev[];
  const mine = all.filter((e) => e.report_card_id === cardId);
  if (!mine.length) return null;
  const first = mine[0].seq;
  const last = mine[mine.length - 1].seq;
  const before: DogState = {};
  const after: DogState = {};
  for (const e of all) {
    if (e.seq < first) apply(before, e.skill_id, e.to_status);
    if (e.seq <= last) apply(after, e.skill_id, e.to_status);
  }
  const lines: ChangeLine[] = mine.map((e) => ({ skillId: e.skill_id, name: lib.drills[e.skill_id]?.name ?? "A drill", from: e.from_status, to: e.to_status, reason: e.reason }));
  return { baseline: !!(card.data as { skills_baseline?: boolean } | null)?.skills_baseline, lines, bars: barMoves(lib, before, after, mine.map((e) => e.skill_id)) };
}

/** A draft card: what sending it will change (the trainer's preview). */
export function previewChanges(lib: SkillLibrary, state: DogState, changes: CardChange[], homeworkRefs: string[], baseline: boolean): WhatChanged {
  const after: DogState = { ...state };
  const lines: ChangeLine[] = [];
  for (const c of changes) {
    const from = stateOf(after, c.skillId);
    if (from === c.toStatus) continue;
    after[c.skillId] = c.toStatus;
    lines.push({ skillId: c.skillId, name: lib.drills[c.skillId]?.name ?? "A drill", from, to: c.toStatus, reason: c.reason });
  }
  for (const id of homeworkRefs) {
    if (!lib.drills[id] || after[id]) continue;
    after[id] = "in_training";
    lines.push({ skillId: id, name: lib.drills[id].name, from: "locked", to: "in_training", reason: null });
  }
  return { baseline, lines, bars: barMoves(lib, state, after, lines.map((l) => l.skillId)) };
}

/** "2 of 3", or "Marker words complete" when it's full. */
export function barText(label: string, bar: Bar): string {
  return bar.total > 0 && bar.done === bar.total ? `${label} complete` : `${bar.done} of ${bar.total}`;
}

/** Where a drill sits, for a card: "Skills · Lead communication, Heel foundations · Mindset · …". */
export function placesText(lib: SkillLibrary, drillId: string): string {
  const { pillars, groups } = placesOf(lib, drillId);
  return pillars.map((p) => `${pillarName(p)} · ${groups.filter((g) => g.pillar === p).map((g) => g.name).join(", ")}`).join("; ");
}
