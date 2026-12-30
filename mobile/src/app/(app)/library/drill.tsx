import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { ScreenHeader } from "@/components/screen-header";
import { useSkills, type SkillsData } from "@/components/skills/use-skills";
import { BigButton, GroupHeading } from "@/components/trainer/cards";
import { FormScrollView, LoadingState } from "@/components/ui";
import { archiveDrill, groupsOf, parseBunnyLink, photoUrl, PILLARS, saveDrill, saveDrillGuide, saveDrillMedia, uploadDrillPhoto } from "@/data/skills";
import { hapticError, hapticSelection, hapticSuccess, hapticWarning } from "@/lib/haptics";
import { useInFlight } from "@/lib/use-in-flight";
import { colors } from "@/theme";

const MAX_PHOTOS = 6;
const MAX_STEPS = 20;
const MAX_TIPS = 10;
const MAX_LINE = 400;
const INPUT = { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, color: colors.foreground, fontSize: 16, backgroundColor: colors.surface } as const;
const LABEL = { color: colors.muted, fontSize: 13, marginBottom: 6, marginTop: 14 } as const;

/** A photo already saved (its storage path) or picked and waiting to upload. */
type Photo = { path: string } | { local: { uri: string; mimeType: string } };

/**
 * Trainer: add or edit a drill. Its name, What it is, the How to do it
 * steps, Good to know notes and Why (lines added, removed and reordered),
 * the subcategories
 * it sits in (one or more, any pillar: one drill, one state per dog), an
 * optional Bunny Stream video (or a direct video link) and up to six
 * photos, and archive. Every save is guarded so a double tap saves once.
 */
export default function DrillEditorScreen() {
  const params = useLocalSearchParams<{ id?: string; group?: string }>();
  const id = params.id ? String(params.id) : null;
  const { data, error, reload } = useSkills(null, { archived: true });
  const drill = id ? data?.lib.drills[id] : undefined;

  if (!data || (id && !drill)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <ScreenHeader title={id ? "Edit drill" : "New drill"} />
        <LoadingState error={data && id && !drill ? "This drill couldn't be found." : error} onRetry={reload} />
      </View>
    );
  }
  return <DrillForm key={id ?? "new"} id={id} presetGroup={params.group ? String(params.group) : null} data={data} reload={reload} />;
}

function DrillForm({ id, presetGroup, data, reload }: { id: string | null; presetGroup: string | null; data: SkillsData; reload: () => Promise<void> }) {
  const router = useRouter();
  const guard = useInFlight();
  const det = id ? data.details[id] : undefined;
  const [busy, setBusy] = useState<null | "save" | "archive">(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Filled once from what's saved (the form is keyed by the drill).
  const [name, setName] = useState(() => (id ? data.lib.drills[id]?.name ?? "" : ""));
  const [description, setDescription] = useState(det?.description ?? "");
  const [steps, setSteps] = useState<string[]>(() => det?.steps ?? []);
  const [tips, setTips] = useState<string[]>(() => det?.tips ?? []);
  const [why, setWhy] = useState(det?.why ?? "");
  const [groups, setGroups] = useState<string[]>(() =>
    id ? data.lib.groups.filter((g) => !g.archived && g.drillIds.includes(id)).map((g) => g.id) : presetGroup ? [presetGroup] : [],
  );
  const [libraryId, setLibraryId] = useState(det?.video.libraryId ?? "");
  const [videoId, setVideoId] = useState(det?.video.videoId ?? "");
  const [videoUrl, setVideoUrl] = useState(det?.video.url ?? "");
  const [link, setLink] = useState("");
  const [photos, setPhotos] = useState<Photo[]>(() => (det?.photos ?? []).map((path) => ({ path })));

  const drill = id ? data.lib.drills[id] : undefined;

  const lib = data.lib;

  function pasteLink(text: string) {
    setLink(text);
    const parsed = parseBunnyLink(text);
    if (parsed) {
      hapticSelection();
      setLibraryId(parsed.libraryId);
      setVideoId(parsed.videoId);
    }
  }

  async function addPhotos() {
    const left = MAX_PHOTOS - photos.length;
    if (left <= 0) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      hapticWarning();
      setProblem("Photo library access is needed to add photos.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: left, quality: 0.7 });
    if (result.canceled) return;
    setPhotos((p) => [...p, ...result.assets.slice(0, left).map((a) => ({ local: { uri: a.uri, mimeType: a.mimeType ?? "image/jpeg" } }))]);
  }

  function check(): string | null {
    if (name.trim().length < 2) return "Give the drill a name.";
    if (description.trim().length < 2) return "Add what it is.";
    if (steps.filter((x) => x.trim()).length > MAX_STEPS) return `Up to ${MAX_STEPS} steps.`;
    if (tips.filter((x) => x.trim()).length > MAX_TIPS) return `Up to ${MAX_TIPS} Good to know notes.`;
    if (groups.length === 0) return "Pick at least one subcategory.";
    if (!!libraryId.trim() !== !!videoId.trim()) return "Add both the Bunny library ID and the video ID, or neither.";
    if (libraryId.trim() && !/^\d+$/.test(libraryId.trim())) return "The Bunny library ID is a number.";
    if (videoId.trim() && !/^[0-9a-fA-F-]{8,64}$/.test(videoId.trim())) return "That Bunny video ID doesn't look right.";
    if (videoUrl.trim() && !/^https:\/\//i.test(videoUrl.trim())) return "A direct video link starts with https://";
    return null;
  }

  function save() {
    const wrong = check();
    if (wrong) {
      hapticWarning();
      setProblem(wrong);
      return;
    }
    void guard(async () => {
      setBusy("save");
      setProblem(null);
      try {
        const savedId = (await saveDrill({ id, name: name.trim(), description: description.trim(), groupIds: groups })) || id;
        if (!savedId) throw new Error("Couldn't save the drill. Please try again.");
        await saveDrillGuide(savedId, {
          steps: steps.map((x) => x.trim()).filter(Boolean),
          tips: tips.map((x) => x.trim()).filter(Boolean),
          why: why.trim(),
        });
        const paths: string[] = [];
        for (const p of photos) paths.push("path" in p ? p.path : await uploadDrillPhoto(savedId, p.local));
        await saveDrillMedia(savedId, { libraryId: libraryId.trim() || null, videoId: videoId.trim() || null, url: videoUrl.trim() || null, photos: paths });
        hapticSuccess();
        router.back();
      } catch (e) {
        hapticError();
        setProblem(e instanceof Error ? e.message : "Couldn't save the drill. Please try again.");
        await reload();
      } finally {
        setBusy(null);
      }
    });
  }

  function toggleArchive() {
    if (!id || !drill) return;
    const go = () =>
      guard(async () => {
        setBusy("archive");
        try {
          await archiveDrill(id, !drill.archived);
          hapticSuccess();
          router.back();
        } catch (e) {
          hapticError();
          Alert.alert(drill.archived ? "Couldn't unarchive it" : "Couldn't archive it", e instanceof Error ? e.message : "Please try again.");
        } finally {
          setBusy(null);
        }
      });
    if (drill.archived) return void go();
    Alert.alert("Archive this drill?", "It's hidden from owners and the bars stop counting it. Dogs keep their progress on it if you bring it back.", [
      { text: "Cancel", style: "cancel" },
      { text: "Archive", style: "destructive", onPress: () => void go() },
    ]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={id ? "Edit drill" : "New drill"} subtitle={drill?.archived ? "Archived" : undefined} />
      <FormScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 56 }}>
        <Text style={[LABEL, { marginTop: 0 }]}>Name</Text>
        <TextInput value={name} onChangeText={setName} maxLength={80} placeholder="e.g. Lead Pressure: Sit" placeholderTextColor={colors.muted} style={INPUT} editable={!busy} />

        <Text style={LABEL}>What it is</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          maxLength={600}
          multiline
          placeholder="A short explanation of the drill."
          placeholderTextColor={colors.muted}
          style={[INPUT, { minHeight: 110, textAlignVertical: "top", lineHeight: 22 }]}
          editable={!busy}
        />
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4, textAlign: "right" }}>{description.length} / 600</Text>

        <LinesEditor
          title="How to do it"
          hint="The step by step, in order. Owners see them numbered."
          noun="step"
          numbered
          max={MAX_STEPS}
          lines={steps}
          onChange={setSteps}
          busy={!!busy}
        />
        <LinesEditor
          title="Good to know"
          hint="Anything else the owner needs to know, and any extra rules."
          noun="note"
          max={MAX_TIPS}
          lines={tips}
          onChange={setTips}
          busy={!!busy}
        />

        <Text style={LABEL}>Why</Text>
        <TextInput
          value={why}
          onChangeText={setWhy}
          maxLength={MAX_LINE}
          multiline
          placeholder="How it helps the dog's training and works towards their goals."
          placeholderTextColor={colors.muted}
          style={[INPUT, { minHeight: 80, textAlignVertical: "top", lineHeight: 22 }]}
          editable={!busy}
        />

        <GroupHeading>Subcategories</GroupHeading>
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: -4, marginBottom: 6 }}>Tick every place it belongs. It&apos;s one drill with one state per dog wherever it shows.</Text>
        {PILLARS.map((p) => (
          <View key={p.id} style={{ marginTop: 8 }}>
            <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "800", marginBottom: 2 }}>{p.name}</Text>
            {groupsOf(lib, p.id).map((g) => {
              const on = groups.includes(g.id);
              return (
                <Pressable
                  key={g.id}
                  disabled={!!busy}
                  onPress={() => (hapticSelection(), setGroups((cur) => (on ? cur.filter((x) => x !== g.id) : [...cur, g.id])))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9 }}
                >
                  <Ionicons name={on ? "checkbox" : "square-outline"} size={20} color={on ? colors.foreground : colors.muted} />
                  <Text style={{ color: colors.foreground, fontSize: 15 }}>{g.name}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}

        <GroupHeading>Video (optional)</GroupHeading>
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: -4 }}>From Bunny Stream. Paste the video&apos;s link, or type its library and video IDs.</Text>
        <Text style={LABEL}>Paste a Bunny link</Text>
        <TextInput value={link} onChangeText={pasteLink} placeholder="https://iframe.mediadelivery.net/embed/…" placeholderTextColor={colors.muted} style={INPUT} autoCapitalize="none" autoCorrect={false} editable={!busy} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 2 }}>
            <Text style={LABEL}>Library ID</Text>
            <TextInput value={libraryId} onChangeText={setLibraryId} keyboardType="number-pad" placeholder="123456" placeholderTextColor={colors.muted} style={INPUT} editable={!busy} />
          </View>
          <View style={{ flex: 3 }}>
            <Text style={LABEL}>Video ID</Text>
            <TextInput value={videoId} onChangeText={setVideoId} placeholder="abcd1234-…" placeholderTextColor={colors.muted} style={INPUT} autoCapitalize="none" autoCorrect={false} editable={!busy} />
          </View>
        </View>
        <Text style={LABEL}>Or a direct video link</Text>
        <TextInput value={videoUrl} onChangeText={setVideoUrl} placeholder="https://…/playlist.m3u8 or .mp4" placeholderTextColor={colors.muted} style={INPUT} autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!busy} />
        {(!!libraryId || !!videoId || !!videoUrl) && (
          <Pressable onPress={() => (setLibraryId(""), setVideoId(""), setVideoUrl(""), setLink(""))} disabled={!!busy} style={{ marginTop: 10, alignSelf: "flex-start" }}>
            <Text style={{ color: colors.danger, fontSize: 14, fontWeight: "600" }}>Remove the video</Text>
          </Pressable>
        )}

        <GroupHeading aside={<Text style={{ color: colors.muted, fontSize: 12 }}>{photos.length} of {MAX_PHOTOS}</Text>}>Photos (optional)</GroupHeading>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {photos.map((p, i) => (
            <View key={"path" in p ? p.path : p.local.uri} style={{ width: 96, height: 96 }}>
              <Image source={"path" in p ? photoUrl(p.path) : p.local.uri} style={{ width: 96, height: 96, borderRadius: 12 }} contentFit="cover" accessibilityLabel={`Photo ${i + 1}`} />
              {!busy && (
                <Pressable onPress={() => setPhotos((cur) => cur.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel={`Remove photo ${i + 1}`} style={{ position: "absolute", top: 4, right: 4 }}>
                  <Ionicons name="close-circle" size={22} color={colors.foreground} />
                </Pressable>
              )}
            </View>
          ))}
          {photos.length < MAX_PHOTOS && (
            <Pressable onPress={() => void addPhotos()} disabled={!!busy} accessibilityLabel="Add photos" style={{ width: 96, height: 96, borderRadius: 12, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed", alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="add" size={26} color={colors.muted} />
            </Pressable>
          )}
        </View>

        {!id && <Text style={{ color: colors.muted, fontSize: 13, marginTop: 20 }}>New drills show a New label for 30 days.</Text>}
        {!!problem && <Text style={{ color: colors.danger, fontSize: 14, marginTop: 16 }}>{problem}</Text>}

        <View style={{ gap: 10, marginTop: 22 }}>
          <BigButton icon="checkmark" label={id ? "Save drill" : "Add drill"} onPress={save} busy={busy === "save"} disabled={busy !== null} />
          {id && drill && (
            <BigButton
              icon={drill.archived ? "arrow-undo-outline" : "archive-outline"}
              label={drill.archived ? "Unarchive drill" : "Archive drill"}
              variant="outline"
              onPress={toggleArchive}
              busy={busy === "archive"}
              disabled={busy !== null}
            />
          )}
        </View>
      </FormScrollView>
    </View>
  );
}

/** A list of lines (steps or notes): edit, add, remove and move up or down. */
function LinesEditor({
  title,
  hint,
  noun,
  numbered,
  max,
  lines,
  onChange,
  busy,
}: {
  title: string;
  hint: string;
  noun: string;
  numbered?: boolean;
  max: number;
  lines: string[];
  onChange: (next: string[]) => void;
  busy: boolean;
}) {
  const set = (i: number, text: string) => onChange(lines.map((x, j) => (j === i ? text : x)));
  const remove = (i: number) => (hapticSelection(), onChange(lines.filter((_, j) => j !== i)));
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= lines.length) return;
    hapticSelection();
    const next = [...lines];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const ICON = { padding: 4 } as const;
  return (
    <>
      <GroupHeading aside={<Text style={{ color: colors.muted, fontSize: 12 }}>{lines.length} of {max}</Text>}>{title}</GroupHeading>
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: -4, marginBottom: 8 }}>{hint}</Text>
      <View style={{ gap: 10 }}>
        {lines.map((line, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <Text style={{ color: colors.muted, fontSize: 15, fontWeight: "700", width: 20, marginTop: 13, textAlign: "right" }}>{numbered ? `${i + 1}.` : "•"}</Text>
            <TextInput
              value={line}
              onChangeText={(t) => set(i, t)}
              maxLength={MAX_LINE}
              multiline
              placeholder={numbered ? `Step ${i + 1}` : "A note for the owner"}
              placeholderTextColor={colors.muted}
              style={[INPUT, { flex: 1, minHeight: 48, textAlignVertical: "top", lineHeight: 21, fontSize: 15 }]}
              editable={!busy}
              accessibilityLabel={`${title}, ${noun} ${i + 1}`}
            />
            <View style={{ alignItems: "center" }}>
              <Pressable onPress={() => move(i, -1)} disabled={busy || i === 0} hitSlop={4} accessibilityLabel={`Move ${noun} ${i + 1} up`} style={ICON}>
                <Ionicons name="chevron-up" size={18} color={i === 0 ? colors.border : colors.foreground} />
              </Pressable>
              <Pressable onPress={() => move(i, 1)} disabled={busy || i === lines.length - 1} hitSlop={4} accessibilityLabel={`Move ${noun} ${i + 1} down`} style={ICON}>
                <Ionicons name="chevron-down" size={18} color={i === lines.length - 1 ? colors.border : colors.foreground} />
              </Pressable>
              <Pressable onPress={() => remove(i)} disabled={busy} hitSlop={4} accessibilityLabel={`Remove ${noun} ${i + 1}`} style={ICON}>
                <Ionicons name="trash-outline" size={17} color={colors.danger} />
              </Pressable>
            </View>
          </View>
        ))}
      </View>
      {lines.length < max && (
        <Pressable
          onPress={() => (hapticSelection(), onChange([...lines, ""]))}
          disabled={busy}
          accessibilityLabel={`Add a ${noun}`}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, alignSelf: "flex-start", paddingVertical: 6 }}
        >
          <Ionicons name="add-circle-outline" size={20} color={colors.foreground} />
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>Add a {noun}</Text>
        </Pressable>
      )}
    </>
  );
}
