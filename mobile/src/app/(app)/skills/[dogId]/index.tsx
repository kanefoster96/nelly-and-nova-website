import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { RefreshControl } from "@/components/refresh-control";
import { ScreenHeader } from "@/components/screen-header";
import { DrillCard, SearchField, SkillBar } from "@/components/skills/skill-ui";
import { useDogName, useSkills } from "@/components/skills/use-skills";
import { CARD, LoadingState } from "@/components/ui";
import { groupBar, groupsOf, pillarBar, PILLARS, placesOf, searchDrills, stateOf, pillarName } from "@/data/skills";
import { hapticSelection } from "@/lib/haptics";
import { colors } from "@/theme";

/**
 * A dog's drills: search at the top, then each pillar with its bar and its
 * subcategories' bars. Owners search their own unlocked homework; trainers
 * search the whole library (each drill shown with this dog's state).
 */
export default function DogSkillsScreen() {
  const { dogId } = useLocalSearchParams<{ dogId: string }>();
  const router = useRouter();
  const dogName = useDogName(dogId);
  const { data, error, reload, isTrainer } = useSkills(dogId);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const results = useMemo(() => {
    if (!data || !query.trim()) return null;
    // Owners: only drills unlocked for this dog. Locked drills never show
    // here (their details aren't even readable until unlocked).
    const within = isTrainer ? undefined : new Set(Object.keys(data.dog?.state ?? {}));
    return searchDrills(data.lib, data.details, query, within);
  }, [data, query, isTrainer]);

  const openDrill = (id: string) => {
    hapticSelection();
    router.push({ pathname: "/drill/[id]", params: { id, dog: dogId } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={dogName ? `${dogName}'s drills` : "Drills"} />
      {!data ? (
        <LoadingState error={error} onRetry={reload} />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 56 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await reload(), setRefreshing(false))} />}
        >
          <SearchField value={query} onChange={setQuery} placeholder={isTrainer ? "Search the drill library" : "Search your homework"} />

          {results ? (
            <View style={{ gap: 10, marginTop: 16 }}>
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                {results.length === 0 ? (isTrainer ? "No drills match that." : "None of your homework matches that yet.") : `${results.length} ${results.length === 1 ? "drill" : "drills"}`}
              </Text>
              {results.map((d) => {
                const p = placesOf(data.lib, d.id);
                return (
                  <DrillCard
                    key={d.id}
                    drill={d}
                    state={stateOf(data.dog?.state ?? {}, d.id)}
                    practice={data.dog?.practice[d.id]}
                    places={p.groups.map((g) => `${pillarName(g.pillar)} · ${g.name}`).join("   ")}
                    onPress={() => openDrill(d.id)}
                  />
                );
              })}
            </View>
          ) : (
            PILLARS.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => (hapticSelection(), router.push({ pathname: "/skills/[dogId]/[pillar]", params: { dogId, pillar: p.id } }))}
                accessibilityRole="button"
                style={[CARD, { marginTop: 14, gap: 4 }]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <SkillBar label={p.name} bar={pillarBar(data.lib, p.id, data.dog?.state ?? {})} big style={{ flex: 1 }} />
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} style={{ marginTop: 2 }} />
                </View>
                <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 6 }}>{p.blurb}</Text>
                <View style={{ gap: 12, marginTop: 10 }}>
                  {groupsOf(data.lib, p.id).map((g) => (
                    <SkillBar key={g.id} label={g.name} bar={groupBar(data.lib, g, data.dog?.state ?? {})} />
                  ))}
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}
