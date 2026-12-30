import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";

import { RefreshControl } from "@/components/refresh-control";
import { ScreenHeader } from "@/components/screen-header";
import { DrillCard, SkillBar } from "@/components/skills/skill-ui";
import { useDogName, useSkills } from "@/components/skills/use-skills";
import { LoadingState } from "@/components/ui";
import { drillsOf, groupBar, groupsOf, pillarBar, PILLARS, stateOf, type PillarId } from "@/data/skills";
import { hapticSelection } from "@/lib/haptics";
import { colors } from "@/theme";

const LABEL = { color: colors.muted, fontSize: 11, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase" } as const;

/**
 * One pillar for a dog, by subcategory: each with its own bar, its
 * unlocked drills (In training, Complete) and then its locked ones, greyed.
 * A shared drill shows in each subcategory it sits in, with the same state.
 * Owners tapping a locked drill are told their trainer will unlock it.
 */
export default function PillarScreen() {
  const { dogId, pillar } = useLocalSearchParams<{ dogId: string; pillar: PillarId }>();
  const router = useRouter();
  const dogName = useDogName(dogId);
  const { data, error, reload, isTrainer } = useSkills(dogId);
  const [refreshing, setRefreshing] = useState(false);
  const p = PILLARS.find((x) => x.id === pillar) ?? PILLARS[0];

  const open = (id: string, locked: boolean) => {
    hapticSelection();
    if (locked && !isTrainer) {
      Alert.alert("Locked", "Your trainer will unlock this.");
      return;
    }
    router.push({ pathname: "/drill/[id]", params: { id, dog: dogId } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={p.name} subtitle={dogName ?? undefined} />
      {!data ? (
        <LoadingState error={error} onRetry={reload} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 56 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await reload(), setRefreshing(false))} />}
        >
          <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>{p.blurb}</Text>
          <SkillBar label={p.name} bar={pillarBar(data.lib, p.id, data.dog?.state ?? {})} big style={{ marginTop: 16 }} />

          {groupsOf(data.lib, p.id).map((g) => {
            const state = data.dog?.state ?? {};
            const drills = drillsOf(data.lib, g);
            const unlocked = drills.filter((d) => stateOf(state, d.id) !== "locked");
            const locked = drills.filter((d) => stateOf(state, d.id) === "locked");
            return (
              <View key={g.id} style={{ marginTop: 30 }}>
                <SkillBar label={g.name} bar={groupBar(data.lib, g, state)} />
                {unlocked.length > 0 && (
                  <>
                    <Text style={[LABEL, { marginTop: 14, marginBottom: 8 }]}>Unlocked</Text>
                    <View style={{ gap: 8 }}>
                      {unlocked.map((d) => (
                        <DrillCard key={d.id} drill={d} state={stateOf(state, d.id)} practice={data.dog?.practice[d.id]} onPress={() => open(d.id, false)} />
                      ))}
                    </View>
                  </>
                )}
                {locked.length > 0 && (
                  <>
                    <Text style={[LABEL, { marginTop: 14, marginBottom: 8 }]}>Locked</Text>
                    <View style={{ gap: 8 }}>
                      {locked.map((d) => (
                        <DrillCard key={d.id} drill={d} state="locked" onPress={() => open(d.id, true)} />
                      ))}
                    </View>
                  </>
                )}
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
