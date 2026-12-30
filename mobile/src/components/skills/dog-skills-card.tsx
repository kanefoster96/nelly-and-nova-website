import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { CARD } from "@/components/ui";
import { pillarBar, PILLARS } from "@/data/skills";
import { hapticSelection } from "@/lib/haptics";
import { colors } from "@/theme";

import { SkillBar } from "./skill-ui";
import { useSkills } from "./use-skills";

/**
 * A dog's skills at a glance: the three pillar bars ("x of y", counting
 * every drill in the pillar once). Tapping a pillar opens it; the button
 * opens all their drills with search. For owners (Dog tab, Profile) and
 * trainers (the dog's page).
 */
export function DogSkillsCard({ dogId, dogName }: { dogId: string; dogName?: string }) {
  const router = useRouter();
  const { data, error } = useSkills(dogId);

  const open = (pillar?: string) => {
    hapticSelection();
    router.push(pillar ? { pathname: "/skills/[dogId]/[pillar]", params: { dogId, pillar } } : { pathname: "/skills/[dogId]", params: { dogId } });
  };

  return (
    <View style={CARD}>
      <Text style={{ color: colors.foreground, fontSize: 17, fontWeight: "700" }}>{dogName ? `${dogName}'s skills` : "Skills"}</Text>
      {!data ? (
        <Text style={{ color: colors.muted, fontSize: 14, marginTop: 12 }}>{error ?? "Loading…"}</Text>
      ) : (
        PILLARS.map((p) => (
          <Pressable key={p.id} onPress={() => open(p.id)} accessibilityRole="button" style={{ marginTop: 16, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <SkillBar label={p.name} bar={pillarBar(data.lib, p.id, data.dog?.state ?? {})} style={{ flex: 1 }} />
            <Ionicons name="chevron-forward" size={16} color={colors.muted} style={{ marginTop: 2 }} />
          </Pressable>
        ))
      )}
      <Pressable onPress={() => open()} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 18 }} accessibilityRole="button">
        <Ionicons name="search" size={15} color={colors.foreground} />
        <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "600" }}>All drills and search</Text>
      </Pressable>
    </View>
  );
}
