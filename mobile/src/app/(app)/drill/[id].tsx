import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Text, View } from "react-native";

import { VideoTile } from "@/components/community/video-tile";
import { ExtrasSheet } from "@/components/homework/homework-ui";
import { Pressable } from "@/components/pressable";
import { ScreenHeader } from "@/components/screen-header";
import { GREEN, NewTag, ORANGE, StateBadge } from "@/components/skills/skill-ui";
import { useSkills } from "@/components/skills/use-skills";
import { CARD, LoadingState, Tag } from "@/components/ui";
import { getDrill } from "@/data/homework";
import { todayUK } from "@/data/reports";
import { drillVideoUrl, photoUrl, pillarName, placesOf, practiseDrill, setDogSkill, stateOf } from "@/data/skills";
import { hapticError, hapticSelection, hapticSuccess } from "@/lib/haptics";
import { mediaUrl } from "@/lib/media";
import { useInFlight } from "@/lib/use-in-flight";
import { useAsync } from "@/lib/useAsync";
import { colors } from "@/theme";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECTION = { color: colors.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: 1, marginTop: 22, marginBottom: 10 } as const;
const BODY = { color: colors.foreground, fontSize: 16, lineHeight: 24, marginBottom: 10 } as const;
const STEP_NUMBER = { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.foreground, alignItems: "center", justifyContent: "center", marginTop: -1 } as const;

/**
 * A drill. Skills library drills show where they sit, the dog's state, how
 * to do it, and the video and photos when there are any (each section is
 * hidden when empty). Owners practise an unlocked drill once a day;
 * trainers edit it, and set a dog's state (never back to Locked).
 * Drills from the old library (homework set before the skills system) keep
 * their page.
 */
export default function DrillScreen() {
  const { id } = useLocalSearchParams<{ id: string; dog?: string }>();
  return UUID.test(id) ? <OldDrill id={id} /> : <SkillDrill id={id} />;
}

function SkillDrill({ id }: { id: string }) {
  const params = useLocalSearchParams<{ dog?: string }>();
  const dogId = params.dog ? String(params.dog) : null;
  const router = useRouter();
  const { data, error, reload, isTrainer } = useSkills(dogId, { archived: true });
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const guard = useInFlight();

  const drill = data?.lib.drills[id];
  if (!data || !drill) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <ScreenHeader title="Drill" />
        <LoadingState error={data && !drill ? "This drill couldn't be found." : error} onRetry={reload} />
      </View>
    );
  }

  const state = dogId ? stateOf(data.dog?.state ?? {}, id) : null;
  const details = data.details[id];
  const video = drillVideoUrl(details, data.bunnyHost);
  const practice = data.dog?.practice[id];
  const doneToday = practice?.lastOn === todayUK();
  const places = placesOf(data.lib, id).groups;
  const lockedForOwner = !isTrainer && state === "locked";

  function setState(to: "in_training" | "complete") {
    if (!dogId || state === to) return;
    const go = (reason?: string) =>
      guard(async () => {
        setBusy(to);
        try {
          await setDogSkill(dogId, id, to, reason);
          hapticSuccess();
          await reload();
        } catch (e) {
          hapticError();
          Alert.alert("Couldn't save", e instanceof Error ? e.message : "Please try again.");
        } finally {
          setBusy(null);
        }
      });
    if (state === "complete" && to === "in_training") {
      // A step back always says why; the owner sees it.
      Alert.prompt("Back to In training", "Why? Their owner will see this.", [
        { text: "Cancel", style: "cancel" },
        { text: "Save", onPress: (reason?: string) => (reason?.trim() ? void go(reason) : Alert.alert("Add a reason", "Say briefly why it's back in training.")) },
      ]);
      return;
    }
    void go();
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title={drill.name}
        right={
          isTrainer ? (
            <Pressable onPress={() => (hapticSelection(), router.push({ pathname: "/library/drill", params: { id } }))} hitSlop={10} accessibilityLabel="Edit this drill">
              <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>Edit</Text>
            </Pressable>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 56 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          {places.map((g) => (
            <Tag key={g.id} label={`${pillarName(g.pillar)} · ${g.name}`} />
          ))}
          {drill.isNew && <NewTag />}
          {drill.archived && <Tag label="Archived" />}
        </View>

        {state && (
          <View style={{ marginTop: 16 }}>
            <StateBadge state={state} />
            {!!practice?.days && state !== "locked" && (
              <Text style={{ color: colors.muted, fontSize: 13, marginTop: 4 }}>
                Practised {practice.days} {practice.days === 1 ? "day" : "days"}
              </Text>
            )}
          </View>
        )}

        {lockedForOwner ? (
          <View style={[CARD, { marginTop: 18, flexDirection: "row", gap: 10, alignItems: "center" }]}>
            <Ionicons name="lock-closed" size={18} color={colors.muted} />
            <Text style={{ color: colors.muted, fontSize: 15, flex: 1 }}>Your trainer will unlock this.</Text>
          </View>
        ) : (
          <>
            {!isTrainer && dogId && state !== "locked" && (
              <View style={{ marginTop: 18 }}>
                {doneToday ? (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, borderRadius: 25, borderWidth: 1, borderColor: "rgba(34,197,94,0.35)", backgroundColor: "rgba(34,197,94,0.08)" }}>
                    <Ionicons name="checkmark" size={18} color={GREEN} />
                    <Text style={{ color: GREEN, fontSize: 15, fontWeight: "700" }}>Practised today</Text>
                    <Text style={{ color: colors.muted, fontSize: 14 }}>· Come back tomorrow</Text>
                  </View>
                ) : (
                  <Pressable onPress={() => setSheet(true)} style={{ height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }}>
                    <Ionicons name="paw" size={18} color={colors.accentForeground} />
                    <Text style={{ color: colors.accentForeground, fontSize: 16, fontWeight: "700" }}>Practise today</Text>
                  </Pressable>
                )}
              </View>
            )}

            {isTrainer && dogId && (
              <View style={{ marginTop: 18 }}>
                <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 8 }}>Set its state for this dog</Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <StateButton label="In training" icon="paw" color={ORANGE} active={state === "in_training"} busy={busy === "in_training"} disabled={busy !== null} onPress={() => setState("in_training")} />
                  <StateButton label="Complete" icon="checkmark-circle" color={GREEN} active={state === "complete"} busy={busy === "complete"} disabled={busy !== null} onPress={() => setState("complete")} />
                </View>
                <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 8 }}>
                  A drill never goes back to Locked. Changes on a report card reach the owner when it&apos;s sent.
                </Text>
              </View>
            )}

            {!!details?.description.trim() && (
              <>
                <Text style={SECTION}>What it is</Text>
                {details.description.split(/\n{2,}/).map((p, i) => (
                  <Text key={i} style={BODY}>
                    {p.trim()}
                  </Text>
                ))}
              </>
            )}
            {!!details?.steps.length && (
              <>
                <Text style={SECTION}>How to do it</Text>
                <View style={{ gap: 12 }}>
                  {details.steps.map((step, i) => (
                    <View key={i} style={{ flexDirection: "row", gap: 12 }}>
                      <View style={STEP_NUMBER}>
                        <Text style={{ color: colors.background, fontSize: 13, fontWeight: "800" }}>{i + 1}</Text>
                      </View>
                      <Text style={[BODY, { flex: 1, marginBottom: 0 }]}>{step}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}
            {!!details?.tips.length && (
              <>
                <Text style={SECTION}>Good to know</Text>
                <View style={[CARD, { gap: 12 }]}>
                  {details.tips.map((tip, i) => (
                    <View key={i} style={{ flexDirection: "row", gap: 10 }}>
                      <Ionicons name="information-circle-outline" size={20} color={colors.muted} style={{ marginTop: 2 }} />
                      <Text style={[BODY, { flex: 1, marginBottom: 0 }]}>{tip}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}
            {!!details?.why.trim() && (
              <>
                <Text style={SECTION}>Why</Text>
                <Text style={BODY}>{details.why.trim()}</Text>
              </>
            )}
            {!!video && (
              <>
                <Text style={SECTION}>Video</Text>
                <VideoTile uri={video} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: "#000" }} />
              </>
            )}
            {!!details?.photos.length && (
              <>
                <Text style={SECTION}>Photos</Text>
                <View style={{ gap: 10 }}>
                  {details.photos.map((p) => (
                    <Image key={p} source={photoUrl(p)} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 14 }} contentFit="cover" accessibilityLabel={`${drill.name} photo`} />
                  ))}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
      {dogId && (
        <ExtrasSheet
          open={sheet}
          openKey={id}
          subtitle={`${drill.name}${practice?.days ? ` · day ${practice.days + 1}` : ""}`}
          videoNote="Up to 30 seconds, so your trainer can help. Practice videos are deleted after 90 days."
          onClose={() => setSheet(false)}
          run={async (extras) => {
            await practiseDrill(dogId, id, extras);
            setSheet(false);
            await reload();
          }}
        />
      )}
    </View>
  );
}

function StateButton({ label, icon, color, active, busy, disabled, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; active: boolean; busy: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || active}
      accessibilityState={{ selected: active }}
      style={{ flex: 1, height: 48, borderRadius: 14, borderWidth: 1, borderColor: active ? color : colors.border, backgroundColor: active ? "rgba(255,255,255,0.06)" : "transparent", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}
    >
      {busy ? <ActivityIndicator color={color} /> : <Ionicons name={icon} size={16} color={active ? color : colors.muted} />}
      <Text style={{ color: active ? color : colors.foreground, fontSize: 15, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

/** A drill from the old library: its blog-style page. */
function OldDrill({ id }: { id: string }) {
  const { data, loading } = useAsync(() => getDrill(id), [id]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={data?.drill.name ?? "Drill"} />
      {loading ? (
        <LoadingState />
      ) : !data ? (
        <LoadingState error="This drill couldn't be found." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 48, gap: 14 }}>
          <View style={{ flexDirection: "row" }}>
            <Tag label={data.category} />
          </View>
          {data.drill.blocks.length === 0 && <Text style={{ color: colors.muted, fontSize: 14 }}>No how to written for this drill yet.</Text>}
          {data.drill.blocks.map((b) => {
            switch (b.type) {
              case "heading":
                return (
                  <Text key={b.id} style={{ color: colors.foreground, fontSize: 17, fontWeight: "700", marginTop: 6 }}>
                    {b.text}
                  </Text>
                );
              case "paragraph":
                return (
                  <Text key={b.id} style={{ color: colors.foreground, fontSize: 15, lineHeight: 23 }}>
                    {b.text}
                  </Text>
                );
              case "image":
                return <Image key={b.id} source={mediaUrl(b.url)} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 14 }} contentFit="cover" />;
              case "video":
                return <VideoTile key={b.id} uri={mediaUrl(b.url)!} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: "#000" }} />;
            }
          })}
        </ScrollView>
      )}
    </View>
  );
}
