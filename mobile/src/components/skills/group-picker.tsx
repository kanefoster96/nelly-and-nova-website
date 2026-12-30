import { Ionicons } from "@expo/vector-icons";
import { Modal, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { groupsOf, PILLARS, type SkillLibrary } from "@/data/skills";
import { hapticSelection } from "@/lib/haptics";
import { colors, GLASS_BORDER } from "@/theme";

/**
 * Pick one subcategory, in any pillar (trainers: moving or linking a
 * drill). `exclude`: subcategories that can't be picked (e.g. where the
 * drill already is), shown greyed.
 */
export function GroupPicker({
  lib,
  title,
  open,
  exclude = [],
  onPick,
  onClose,
}: {
  lib: SkillLibrary;
  title: string;
  open: boolean;
  exclude?: string[];
  onPick: (groupId: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable backdrop onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" }}>
        <Pressable
          backdrop
          onPress={() => {}}
          style={{ maxHeight: "80%", backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, ...GLASS_BORDER, paddingTop: 14, paddingBottom: insets.bottom + 10 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, marginBottom: 6 }}>
            <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "800", flex: 1 }}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}>
            {PILLARS.map((p) => (
              <View key={p.id}>
                <Text style={{ color: colors.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: 1, marginTop: 16, marginBottom: 6 }}>{p.name}</Text>
                {groupsOf(lib, p.id).map((g) => {
                  const off = exclude.includes(g.id);
                  return (
                    <Pressable
                      key={g.id}
                      disabled={off}
                      onPress={() => (hapticSelection(), onPick(g.id))}
                      accessibilityRole="button"
                      style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: off ? 0.4 : 1 }}
                    >
                      <Text style={{ color: colors.foreground, fontSize: 16, flex: 1 }}>{g.name}</Text>
                      {off ? <Text style={{ color: colors.muted, fontSize: 12 }}>Already here</Text> : <Ionicons name="chevron-forward" size={16} color={colors.muted} />}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
