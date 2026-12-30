import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassButton } from "@/components/glass-button";
import { PageTitle } from "@/components/page-title";
import { Pressable } from "@/components/pressable";
import { BigButton, GroupHeading } from "@/components/trainer/cards";
import { CARD, LoadingState, Tag, TextField } from "@/components/ui";
import { deleteCard, drillCount, findDraft, getCard, homeworkTitle, publishCards, saveCardHomework, saveDraftCard, type EditCategory, type TrainerCard } from "@/data/trainer-reports";
import { NewTag, SearchField, StateBadge, WhatChangedView } from "@/components/skills/skill-ui";
import {
  drillsOf,
  getCardChanges,
  getDogSkills,
  getDrillDetails,
  getSkillLibrary,
  getWhatChanged,
  groupsOf,
  PILLARS,
  placesOf,
  previewChanges,
  saveCardChanges,
  searchDrills,
  stateOf,
  type CardChange,
  type DogState,
  type Drill,
  type DrillDetails,
  type DrillGroup,
  type SkillLibrary,
  type WhatChanged,
} from "@/data/skills";
import { supabase } from "@/lib/supabase";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { animateListChange } from "@/lib/layout-animation";
import { colors } from "@/theme";

/*
 * Writing a report card, shared by the report card page (report-card.tsx:
 * one dog, from its page) and the end-of-day reports (write-reports.tsx: a
 * step for each dog who came). useReportDraft holds the card — loaded from
 * a card, or the dog's draft for the date, or new — and saves it the
 * website's way (data/trainer-reports.ts); ReportDetails and
 * ReportHomework are its two halves.
 */

const MULTILINE = { minHeight: 90, textAlignVertical: "top", borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: colors.foreground, fontSize: 16, backgroundColor: colors.surface, marginBottom: 12 } as const;

type Picked = { key: string; category: string; name: string; ref: string; pillar: string };

/**
 * The skills library as a sheet: search, or pillar, subcategory (tap to
 * open), drills with a tick and, when there's a dog, its state on each.
 * Done adds the ticked drills. For homework each goes under its
 * subcategory, linked to its how to; sending the card unlocks it.
 */
export function LibraryPicker({
  visible,
  onClose,
  onAdd,
  already,
  dogId,
  title = "Drill library",
  subtitle = "Tick the drills to set. They link to their how to for the owner, and unlock when the card is sent.",
}: {
  visible: boolean;
  onClose: () => void;
  onAdd: (picked: Picked[]) => void;
  already: Set<string>;
  dogId?: string | null;
  title?: string;
  subtitle?: string;
}) {
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<{ lib: SkillLibrary; state: DogState; details: Record<string, DrillDetails> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Map<string, Picked>>(new Map());

  useEffect(() => {
    if (!visible) return;
    setPicked(new Map());
    setQuery("");
    let live = true;
    Promise.all([getSkillLibrary(), dogId ? getDogSkills(dogId) : Promise.resolve(null), getDrillDetails().catch(() => ({}) as Record<string, DrillDetails>)])
      .then(([lib, dog, details]) => live && setData({ lib, state: dog?.state ?? {}, details }))
      .catch(() => live && setError("Couldn't load the drill library."));
    return () => {
      live = false;
    };
  }, [visible, dogId]);

  function toggle(p: Picked) {
    hapticSelection();
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(p.key)) next.delete(p.key);
      else next.set(p.key, p);
      return next;
    });
  }

  function row(d: Drill, group: DrillGroup | null) {
    if (!data) return null;
    const g = group ?? placesOf(data.lib, d.id).groups[0];
    if (!g) return null;
    const on = picked.has(d.id);
    const set = already.has(d.id);
    return (
      <Pressable
        key={`${g.id}-${d.id}`}
        disabled={set}
        onPress={() => toggle({ key: d.id, category: g.name, name: d.name, ref: d.id, pillar: g.pillar })}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on || set, disabled: set }}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, opacity: set ? 0.5 : 1 }}
      >
        <Ionicons name={on || set ? "checkbox" : "square-outline"} size={20} color={on ? colors.foreground : colors.muted} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.foreground, fontSize: 15 }}>{d.name}</Text>
          {dogId && <StateBadge state={stateOf(data.state, d.id)} small />}
        </View>
        {d.isNew && <NewTag />}
        {set && <Tag label="On the card" />}
      </Pressable>
    );
  }

  const results = data && query.trim() ? searchDrills(data.lib, data.details, query) : null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 10 }}>
          <GlassButton onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={colors.foreground} />
          </GlassButton>
          <View style={{ flex: 1 }} />
          <BigButton
            label={picked.size ? `Add ${picked.size} drill${picked.size === 1 ? "" : "s"}` : "Add"}
            disabled={picked.size === 0}
            onPress={() => {
              onAdd([...picked.values()]);
              onClose();
            }}
            style={{ minHeight: 44 }}
          />
        </View>
        <PageTitle title={title} subtitle={subtitle} style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 }} />
        {!data ? (
          <LoadingState error={error} />
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 }}>
            <SearchField value={query} onChange={setQuery} placeholder="Search the drill library" />
            {results ? (
              <View style={[CARD, { marginTop: 14, paddingVertical: 6 }]}>
                {results.length === 0 ? <Text style={{ color: colors.muted, paddingVertical: 8 }}>No drills match that.</Text> : results.map((d) => row(d, null))}
              </View>
            ) : (
              PILLARS.map((pillar) => (
                <View key={pillar.id}>
                  <GroupHeading>{pillar.name}</GroupHeading>
                  <View style={[CARD, { padding: 0, overflow: "hidden" }]}>
                    {groupsOf(data.lib, pillar.id).map((g, gi) => {
                      const expanded = open === g.id;
                      return (
                        <View key={g.id} style={{ borderTopWidth: gi === 0 ? 0 : 1, borderTopColor: colors.border }}>
                          <Pressable
                            onPress={() => {
                              hapticSelection();
                              animateListChange();
                              setOpen(expanded ? null : g.id);
                            }}
                            accessibilityState={{ expanded }}
                            style={{ flexDirection: "row", alignItems: "center", padding: 14, gap: 8 }}
                          >
                            <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600", flex: 1 }}>{g.name}</Text>
                            <Text style={{ color: colors.muted, fontSize: 13 }}>{drillsOf(data.lib, g).length}</Text>
                            <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
                          </Pressable>
                          {expanded && <View style={{ paddingHorizontal: 14, paddingBottom: 8 }}>{drillsOf(data.lib, g).map((d) => row(d, g))}</View>}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

export type ReportDraft = ReturnType<typeof useReportDraft>;

/**
 * One dog's report card being written: the card (from `cardId`, else the
 * dog's draft for `date`, else new), its fields, and saving it.
 */
export function useReportDraft({ dogId, date, cardId }: { dogId: string; date: string; cardId?: string | null }) {
  const [dog, setDog] = useState<{ name: string; photoUrl: string | null; accountId: string | null } | null>(null);
  const [card, setCard] = useState<TrainerCard | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  const [wins, setWins] = useState(["", "", ""]);
  const [strength, setStrength] = useState("");
  const [toImprove, setToImprove] = useState("");
  const [homework, setHomework] = useState<EditCategory[]>([]);
  const [touched, setTouched] = useState(false);
  // Progress today: drill state changes that reach the dog when the card is sent.
  const [changes, setChanges] = useState<CardChange[]>([]);
  const [baseline, setBaseline] = useState(false);
  const [skills, setSkills] = useState<{ lib: SkillLibrary; state: DogState } | null>(null);
  const [changed, setChanged] = useState<WhatChanged | null>(null);

  useEffect(() => {
    let live = true;
    setLoaded(false);
    setError(null);
    setCard(null);
    setSummary("");
    setWins(["", "", ""]);
    setStrength("");
    setToImprove("");
    setHomework([]);
    setTouched(false);
    setChanges([]);
    setBaseline(false);
    setChanged(null);
    (async () => {
      try {
        const [d, existing, lib, dogSkills] = await Promise.all([
          supabase.from("dogs").select("name, photo_url, account_id").eq("id", dogId).maybeSingle(),
          cardId ? getCard(cardId) : findDraft(dogId, date),
          getSkillLibrary(),
          getDogSkills(dogId),
        ]);
        if (!live) return;
        const row = d.data as { name: string; photo_url: string | null; account_id: string | null } | null;
        setDog(row ? { name: row.name, photoUrl: row.photo_url, accountId: row.account_id } : null);
        if (existing) {
          setCard(existing);
          setSummary(existing.summary);
          const w = [...existing.wins];
          while (w.length < 3) w.push("");
          setWins(w);
          setStrength(existing.strength);
          setToImprove(existing.toImprove);
          setHomework(existing.homework);
          if (existing.status === "published") {
            setChanged(await getWhatChanged(existing.id, dogId, lib).catch(() => null));
          } else {
            const c = await getCardChanges(existing.id);
            setChanges(c.changes);
            setBaseline(c.baseline);
          }
        }
        if (!live) return;
        setSkills({ lib, state: dogSkills.state });
        setLoaded(true);
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : "Couldn't load the report card.");
      }
    })();
    return () => {
      live = false;
    };
  }, [dogId, date, cardId]);

  const sent = card?.status === "published";
  const drills = drillCount(homework);
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    setTouched(true);
    set(v);
  };

  /** What's missing before it can go: homework always; a summary and a win unless it's homework only. */
  function problem(homeworkOnly = false): string | null {
    if (drills === 0) return "Add some homework: a category with at least one drill.";
    if (homework.some((c) => c.drills.length > 0 && !c.name.trim())) return "Give each homework category a name.";
    if (!sent && changes.some((c) => c.toStatus === "in_training" && skills?.state[c.skillId] === "complete" && !c.reason?.trim()))
      return "Say why for each drill going back to In training.";
    if (!homeworkOnly && !sent) {
      if (!summary.trim()) return "Add a summary of the day.";
      if (!wins.some((w) => w.trim())) return "Add at least one thing they did well.";
    }
    return null;
  }

  /** Is there anything written? (Skipping an empty card saves nothing.) */
  const hasContent = !!(summary.trim() || wins.some((w) => w.trim()) || strength.trim() || toImprove.trim() || drills > 0 || changes.length > 0);

  /** Save as a draft (owners can't see drafts). Returns the card id. */
  async function saveDraft(): Promise<string> {
    const id = await saveDraftCard({ dogId, date: card?.date ?? date, summary, wins, strength, toImprove, homework }, card?.id);
    // Progress today goes with the draft; it reaches the dog when the card is sent.
    if (card?.status !== "published") await saveCardChanges(id, changes, baseline);
    if (!card) setCard({ id, dogId, status: "draft", date, title: homeworkTitle(homework), summary, wins, strength, toImprove, homework, practisedDays: 0, comments: 0 });
    setTouched(false);
    return id;
  }

  /** Save and send to the owner (an email and an app notification). */
  async function send(): Promise<{ notified: number }> {
    const id = await saveDraft();
    const res = await publishCards([id]);
    setCard((c) => (c ? { ...c, id, status: "published" } : c));
    return { notified: res.notified };
  }

  /** A card that's been sent: only its homework changes. */
  async function saveHomework(): Promise<void> {
    if (!card) return;
    await saveCardHomework(card.id, homework);
    setTouched(false);
  }

  async function remove(): Promise<void> {
    if (card) await deleteCard(card.id);
  }

  return {
    dogId,
    date: card?.date ?? date,
    dog,
    card,
    loaded,
    error,
    sent,
    drills,
    touched,
    hasContent,
    summary,
    setSummary: edit(setSummary),
    wins,
    setWin: (i: number, v: string) => {
      setTouched(true);
      setWins((prev) => prev.map((x, j) => (j === i ? v : x)));
    },
    strength,
    setStrength: edit(setStrength),
    toImprove,
    setToImprove: edit(setToImprove),
    skills,
    changes,
    setChanges: (next: CardChange[] | ((prev: CardChange[]) => CardChange[])) => {
      setTouched(true);
      setChanges(next);
    },
    baseline,
    setBaseline: edit(setBaseline),
    changed,
    homework,
    setHomework: (next: EditCategory[] | ((prev: EditCategory[]) => EditCategory[])) => {
      setTouched(true);
      setHomework(next);
    },
    problem,
    saveDraft,
    send,
    saveHomework,
    remove,
  };
}

/** While a card loads (or can't). */
export function ReportLoading({ draft }: { draft: ReportDraft }) {
  return <LoadingState error={draft.loaded && !draft.dog ? "This dog isn't on file any more." : draft.error} />;
}

/** The day: a summary, three wins, biggest strength and area to improve. A sent card shows its summary. */
export function ReportDetails({ draft, optional = false }: { draft: ReportDraft; optional?: boolean }) {
  if (draft.sent) {
    return draft.card?.summary ? (
      <View style={[CARD, { marginTop: 14 }]}>
        <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 4 }}>Summary (sent)</Text>
        <Text style={{ color: colors.foreground, fontSize: 14, lineHeight: 20 }}>{draft.card.summary}</Text>
      </View>
    ) : null;
  }
  return (
    <>
      <GroupHeading>Summary of the day{optional ? " (optional)" : ""}</GroupHeading>
      <TextField value={draft.summary} onChangeText={draft.setSummary} placeholder="How the day went…" autoCapitalize="sentences" autoCorrect multiline style={MULTILINE} />
      <GroupHeading style={{ marginTop: 8 }}>Three things they did well</GroupHeading>
      {draft.wins.map((w, i) => (
        <TextField key={i} value={w} onChangeText={(v) => draft.setWin(i, v)} placeholder={`Win ${i + 1}`} autoCapitalize="sentences" autoCorrect />
      ))}
      <GroupHeading style={{ marginTop: 8 }}>Biggest strength</GroupHeading>
      <TextField value={draft.strength} onChangeText={draft.setStrength} placeholder="e.g. Loose-lead walking" autoCapitalize="sentences" maxLength={200} />
      <GroupHeading style={{ marginTop: 8 }}>Biggest area to improve</GroupHeading>
      <TextField value={draft.toImprove} onChangeText={draft.setToImprove} placeholder="e.g. Settling in the crate" autoCapitalize="sentences" maxLength={200} />
    </>
  );
}

/** The homework: categories with drills, from the drill library or typed. */
export function ReportHomework({ draft }: { draft: ReportDraft }) {
  const [picking, setPicking] = useState(false);
  const { homework, setHomework } = draft;
  const title = homeworkTitle(homework);
  const already = new Set(homework.flatMap((c) => c.drills.map((d) => d.ref).filter((x): x is string => !!x)));

  function addPicked(list: Picked[]) {
    hapticSuccess();
    animateListChange();
    setHomework((prev) => {
      const next = prev.map((c) => ({ ...c, drills: [...c.drills] }));
      for (const p of list) {
        let cat = next.find((c) => c.name.trim().toLowerCase() === p.category.toLowerCase());
        if (!cat) {
          cat = { name: p.category, drills: [] };
          next.push(cat);
        }
        cat.drills.push({ name: p.name, ref: p.ref, pillar: p.pillar });
      }
      return next;
    });
  }

  const setCat = (ci: number, patch: Partial<EditCategory>) => setHomework((prev) => prev.map((c, i) => (i === ci ? { ...c, ...patch } : c)));
  const setDrill = (ci: number, di: number, name: string) =>
    setHomework((prev) => prev.map((c, i) => (i === ci ? { ...c, drills: c.drills.map((d, j) => (j === di ? { ...d, name, ref: d.name === name ? d.ref : null } : d)) } : c)));
  const removeDrill = (ci: number, di: number) => {
    animateListChange();
    setHomework((prev) => prev.map((c, i) => (i === ci ? { ...c, drills: c.drills.filter((_, j) => j !== di) } : c)).filter((c) => c.drills.length > 0 || c.name.trim()));
  };
  const removeCat = (ci: number) => {
    animateListChange();
    setHomework((prev) => prev.filter((_, i) => i !== ci));
  };

  return (
    <>
      <GroupHeading>Homework</GroupHeading>
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginBottom: 10 }}>
        Pick drills from the library, or add a category (e.g. Recall) and type your own. The card is titled from the categories{title ? `: ${title}` : ""}.
      </Text>
      <View style={{ gap: 10 }}>
        {homework.map((cat, ci) => (
          <View key={ci} style={CARD}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <TextField value={cat.name} onChangeText={(v) => setCat(ci, { name: v })} placeholder="Category, e.g. Recall" autoCapitalize="words" style={{ marginBottom: 0, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, color: colors.foreground, fontSize: 16, fontWeight: "700", backgroundColor: colors.background }} />
              </View>
              <Pressable onPress={() => removeCat(ci)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${cat.name || "category"}`}>
                <Ionicons name="trash-outline" size={18} color={colors.muted} />
              </Pressable>
            </View>
            {cat.drills.map((d, di) => (
              <View key={di} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
                <Ionicons name={d.ref ? "library-outline" : "create-outline"} size={16} color={colors.muted} />
                <View style={{ flex: 1 }}>
                  <TextField value={d.name} onChangeText={(v) => setDrill(ci, di, v)} placeholder={`Drill ${di + 1}`} autoCapitalize="sentences" autoCorrect style={{ marginBottom: 0, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, color: colors.foreground, fontSize: 15, backgroundColor: colors.background }} />
                </View>
                <Pressable onPress={() => removeDrill(ci, di)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove drill">
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
            ))}
            <Pressable
              onPress={() => {
                animateListChange();
                setCat(ci, { drills: [...cat.drills, { name: "" }] });
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}
            >
              <Ionicons name="add" size={16} color={colors.foreground} />
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "600" }}>Add a drill</Text>
            </Pressable>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
        <BigButton icon="library-outline" label="From the library" onPress={() => setPicking(true)} style={{ flex: 1 }} />
        <BigButton
          icon="add"
          label="Own category"
          variant="outline"
          onPress={() => {
            animateListChange();
            setHomework((prev) => [...prev, { name: "", drills: [{ name: "" }] }]);
          }}
          style={{ flex: 1 }}
        />
      </View>
      <LibraryPicker visible={picking} onClose={() => setPicking(false)} onAdd={addPicked} already={already} dogId={draft.dogId} />
    </>
  );
}

/**
 * Progress today: the drills that moved on, set on the card and applied to
 * the dog when it's sent (shared drills move everywhere at once). In
 * training or Complete; a step back from Complete needs a reason, which
 * the owner sees. Nothing goes back to Locked. Undo by removing a change
 * while the card's a draft. First assessment marks a baseline card.
 */
export function ReportProgress({ draft }: { draft: ReportDraft }) {
  const [picking, setPicking] = useState(false);
  const { skills, changes, setChanges } = draft;

  if (draft.sent) {
    return draft.changed ? (
      <>
        <GroupHeading>What changed today</GroupHeading>
        <WhatChangedView wc={draft.changed} preview />
      </>
    ) : null;
  }
  if (!skills) return null;

  const homeworkRefs = draft.homework.flatMap((c) => c.drills.map((d) => d.ref).filter((x): x is string => !!x));
  const preview = previewChanges(skills.lib, skills.state, changes, homeworkRefs, draft.baseline);
  const set = (skillId: string, patch: Partial<CardChange>) => setChanges((prev) => prev.map((c) => (c.skillId === skillId ? { ...c, ...patch } : c)));

  function add(list: Picked[]) {
    hapticSuccess();
    animateListChange();
    setChanges((prev) => [
      ...prev,
      ...list.filter((p) => !prev.some((c) => c.skillId === p.ref)).map((p): CardChange => ({ skillId: p.ref, toStatus: skills!.state[p.ref] === "complete" ? "in_training" : "complete", reason: null })),
    ]);
  }

  return (
    <>
      <GroupHeading>Progress today</GroupHeading>
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginBottom: 10 }}>
        Mark drills In training or Complete. Their owner sees it when the card is sent. Homework you set unlocks by itself.
      </Text>
      <Pressable
        onPress={() => (hapticSelection(), draft.setBaseline(!draft.baseline))}
        accessibilityRole="switch"
        accessibilityState={{ checked: draft.baseline }}
        style={[CARD, { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }]}
      >
        <Ionicons name={draft.baseline ? "checkbox" : "square-outline"} size={20} color={draft.baseline ? colors.foreground : colors.muted} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>First assessment</Text>
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Mark what they can already do, so the bars start in the right place.</Text>
        </View>
      </Pressable>
      <View style={{ gap: 10 }}>
        {changes.map((c) => {
          const drill = skills.lib.drills[c.skillId];
          const from = stateOf(skills.state, c.skillId);
          const stepBack = from === "complete" && c.toStatus === "in_training";
          return (
            <View key={c.skillId} style={CARD}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "700" }}>{drill?.name ?? "A drill"}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 }}>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>Now</Text>
                    <StateBadge state={from} small />
                  </View>
                </View>
                <Pressable
                  onPress={() => (animateListChange(), setChanges((prev) => prev.filter((x) => x.skillId !== c.skillId)))}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Undo ${drill?.name ?? "this change"}`}
                >
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                {(["in_training", "complete"] as const).map((to) => {
                  const on = c.toStatus === to;
                  const tone = to === "complete" ? colors.success : colors.warning;
                  return (
                    <Pressable
                      key={to}
                      onPress={() => (hapticSelection(), set(c.skillId, { toStatus: to }))}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      style={{ flex: 1, height: 40, borderRadius: 12, borderWidth: 1, borderColor: on ? tone : colors.border, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 }}
                    >
                      <Ionicons name={to === "complete" ? "checkmark-circle" : "paw"} size={15} color={on ? tone : colors.muted} />
                      <Text style={{ color: on ? tone : colors.foreground, fontSize: 14, fontWeight: "700" }}>{to === "complete" ? "Complete" : "In training"}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {from === c.toStatus && <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8 }}>No change: it&apos;s already {c.toStatus === "complete" ? "Complete" : "In training"}.</Text>}
              {stepBack && (
                <TextField
                  value={c.reason ?? ""}
                  onChangeText={(v) => set(c.skillId, { reason: v })}
                  placeholder="Why it's back in training (the owner sees this)"
                  autoCapitalize="sentences"
                  autoCorrect
                  maxLength={300}
                  style={{ marginTop: 10, marginBottom: 0, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: colors.foreground, fontSize: 15, backgroundColor: colors.background }}
                />
              )}
            </View>
          );
        })}
      </View>
      <BigButton icon="trending-up" label="Add progress" variant="outline" onPress={() => setPicking(true)} style={{ marginTop: 12 }} />
      {preview.lines.length > 0 && (
        <>
          <GroupHeading style={{ marginTop: 18 }}>What changed today (preview)</GroupHeading>
          <WhatChangedView wc={preview} preview />
        </>
      )}
      <LibraryPicker
        visible={picking}
        onClose={() => setPicking(false)}
        onAdd={add}
        already={new Set(changes.map((c) => c.skillId))}
        dogId={draft.dogId}
        title="Progress today"
        subtitle="Tick the drills that moved on today. Then pick In training or Complete for each."
      />
    </>
  );
}
