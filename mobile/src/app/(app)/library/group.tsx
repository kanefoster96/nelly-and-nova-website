import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActionSheetIOS, Alert, Modal, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { RefreshControl } from "@/components/refresh-control";
import { ScreenHeader } from "@/components/screen-header";
import { GroupPicker } from "@/components/skills/group-picker";
import { NewTag } from "@/components/skills/skill-ui";
import { useSkills } from "@/components/skills/use-skills";
import { BigButton, GroupHeading } from "@/components/trainer/cards";
import { CARD, LoadingState } from "@/components/ui";
import { archiveGroup, drillsOf, groupsOf, linkDrill, moveDrill, orderDrills, pillarName, saveGroup, splitGroup, type Drill } from "@/data/skills";
import { hapticError, hapticSelection, hapticSuccess } from "@/lib/haptics";
import { animateListChange } from "@/lib/layout-animation";
import { useInFlight } from "@/lib/use-in-flight";
import { colors, GLASS_BORDER } from "@/theme";

type Picking = { drill: Drill; mode: "move" | "link" } | null;

/**
 * Trainer: one subcategory. Rename it, order its drills, open a drill to
 * edit it, add a drill here, move or link a drill to another subcategory
 * (in any pillar) or take it out of this one, split some drills into a new
 * subcategory, and archive it. A drill's state for each dog belongs to the
 * drill, so none of this changes a dog's progress; the bars recount.
 */
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, error, reload } = useSkills(null, { archived: true });
  const guard = useInFlight();
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<Picking>(null);
  const [splitting, setSplitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const group = data?.lib.groups.find((g) => g.id === id);
  if (!data || !group) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <ScreenHeader title="Subcategory" />
        <LoadingState error={data && !group ? "This subcategory couldn't be found." : error} onRetry={reload} />
      </View>
    );
  }
  const lib = data.lib;
  const drills = drillsOf(lib, group);
  const siblings = groupsOf(lib, group.pillar);
  const at = siblings.findIndex((g) => g.id === group.id);

  async function run(fn: () => Promise<unknown>, failTitle: string): Promise<boolean> {
    const ok = await guard(async () => {
      setBusy(true);
      try {
        await fn();
        hapticSuccess();
        animateListChange();
        await reload();
        return true;
      } catch (e) {
        hapticError();
        Alert.alert(failTitle, e instanceof Error ? e.message : "Please try again.");
        return false;
      } finally {
        setBusy(false);
      }
    });
    return !!ok;
  }

  function rename() {
    Alert.prompt(
      "Rename subcategory",
      undefined,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Save", onPress: (name?: string) => (name?.trim() && name.trim() !== group!.name ? void run(() => saveGroup({ id: group!.id, pillar: group!.pillar, name: name.trim() }), "Couldn't rename it") : undefined) },
      ],
      "plain-text",
      group!.name,
    );
  }

  function moveDrillInList(index: number, by: -1 | 1) {
    const ids = drills.map((d) => d.id);
    const j = index + by;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    // Archived drills still linked here keep their place at the end.
    const rest = group!.drillIds.filter((x) => !ids.includes(x));
    hapticSelection();
    void run(() => orderDrills(group!.id, [...ids, ...rest]), "Couldn't reorder");
  }

  function moveGroup(by: -1 | 1) {
    const ids = siblings.map((g) => g.id);
    const j = at + by;
    if (at < 0 || j < 0 || j >= ids.length) return;
    [ids[at], ids[j]] = [ids[j], ids[at]];
    void run(() => orderDrills(null, ids), "Couldn't reorder");
  }

  function drillMenu(d: Drill) {
    hapticSelection();
    const choices: { label: string; go: () => void; destructive?: boolean }[] = [
      { label: "Edit drill", go: () => router.push({ pathname: "/library/drill", params: { id: d.id } }) },
      { label: "Move to another subcategory", go: () => setPicking({ drill: d, mode: "move" }) },
      { label: "Also add to another subcategory", go: () => setPicking({ drill: d, mode: "link" }) },
      {
        label: "Remove from here",
        destructive: true,
        go: () => void run(() => linkDrill(d.id, group!.id, false), "Couldn't remove it"),
      },
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: d.name, options: [...choices.map((c) => c.label), "Cancel"], cancelButtonIndex: choices.length, destructiveButtonIndex: choices.findIndex((c) => c.destructive) },
      (i) => choices[i]?.go(),
    );
  }

  function toggleArchive() {
    if (group!.archived) {
      void run(() => archiveGroup(group!.id, false), "Couldn't unarchive it");
      return;
    }
    Alert.alert("Archive this subcategory?", "It's hidden from owners and its bar goes. Move or archive its drills first.", [
      { text: "Cancel", style: "cancel" },
      { text: "Archive", style: "destructive", onPress: () => void run(() => archiveGroup(group!.id, true), "Couldn't archive it") },
    ]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title={group.name}
        subtitle={`${pillarName(group.pillar)}${group.archived ? " · Archived" : ""}`}
        right={
          <Pressable onPress={rename} hitSlop={10} accessibilityLabel="Rename this subcategory">
            <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>Rename</Text>
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 56 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await reload(), setRefreshing(false))} />}
      >
        <GroupHeading style={{ marginTop: 4 }} aside={<Text style={{ color: colors.muted, fontSize: 12 }}>{drills.length} {drills.length === 1 ? "drill" : "drills"}</Text>}>
          Drills
        </GroupHeading>
        {drills.length === 0 && <Text style={{ color: colors.muted, fontSize: 14, marginBottom: 8 }}>No drills here yet.</Text>}
        <View style={{ gap: 8 }}>
          {drills.map((d, i) => {
            const elsewhere = lib.groups.filter((g) => g.id !== group.id && !g.archived && g.drillIds.includes(d.id));
            return (
              <View key={d.id} style={[CARD, { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingRight: 8 }]}>
                <View style={{ gap: 2 }}>
                  <ArrowButton icon="chevron-up" disabled={busy || i === 0} onPress={() => moveDrillInList(i, -1)} label={`Move ${d.name} up`} />
                  <ArrowButton icon="chevron-down" disabled={busy || i === drills.length - 1} onPress={() => moveDrillInList(i, 1)} label={`Move ${d.name} down`} />
                </View>
                <Pressable onPress={() => (hapticSelection(), router.push({ pathname: "/library/drill", params: { id: d.id } }))} style={{ flex: 1, gap: 3 }} accessibilityRole="button">
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "700", flexShrink: 1 }}>{d.name}</Text>
                    {d.isNew && <NewTag />}
                  </View>
                  {elsewhere.length > 0 && (
                    <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={2}>
                      Also in {elsewhere.map((g) => g.name).join(", ")}
                    </Text>
                  )}
                </Pressable>
                <Pressable onPress={() => drillMenu(d)} disabled={busy} hitSlop={8} accessibilityLabel={`More for ${d.name}`} style={{ padding: 8 }}>
                  <Ionicons name="ellipsis-horizontal" size={20} color={colors.foreground} />
                </Pressable>
              </View>
            );
          })}
        </View>

        <View style={{ gap: 10, marginTop: 20 }}>
          <BigButton icon="add" label="Add drill here" onPress={() => router.push({ pathname: "/library/drill", params: { group: group.id } })} disabled={busy} />
          {drills.length > 1 && <BigButton icon="git-branch-outline" label="Split into a new subcategory" variant="outline" onPress={() => setSplitting(true)} disabled={busy} />}
          {siblings.length > 1 && at >= 0 && (
            <View style={{ flexDirection: "row", gap: 10 }}>
              <BigButton icon="arrow-up" label="Earlier" variant="outline" onPress={() => moveGroup(-1)} disabled={busy || at === 0} style={{ flex: 1 }} />
              <BigButton icon="arrow-down" label="Later" variant="outline" onPress={() => moveGroup(1)} disabled={busy || at === siblings.length - 1} style={{ flex: 1 }} />
            </View>
          )}
          <BigButton icon={group.archived ? "arrow-undo-outline" : "archive-outline"} label={group.archived ? "Unarchive subcategory" : "Archive subcategory"} variant="outline" onPress={toggleArchive} disabled={busy} />
        </View>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 12 }}>
          Moving or linking a drill keeps every dog&apos;s progress on it. The bars recount straight away.
        </Text>
      </ScrollView>

      <GroupPicker
        lib={lib}
        open={!!picking}
        title={picking?.mode === "move" ? `Move ${picking.drill.name} to` : `Also add ${picking?.drill.name ?? ""} to`}
        exclude={picking ? lib.groups.filter((g) => g.drillIds.includes(picking.drill.id)).map((g) => g.id) : []}
        onClose={() => setPicking(null)}
        onPick={(to) => {
          const p = picking;
          setPicking(null);
          if (!p) return;
          void run(() => (p.mode === "move" ? moveDrill(p.drill.id, group.id, to) : linkDrill(p.drill.id, to, true)), p.mode === "move" ? "Couldn't move it" : "Couldn't add it");
        }}
      />
      <SplitSheet
        open={splitting}
        drills={drills}
        busy={busy}
        onClose={() => setSplitting(false)}
        onSplit={async (name, ids) => {
          const ok = await run(() => splitGroup(group.id, name, ids), "Couldn't split it");
          if (ok) setSplitting(false);
        }}
      />
    </View>
  );
}

function ArrowButton({ icon, disabled, onPress, label }: { icon: "chevron-up" | "chevron-down"; disabled: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={4} accessibilityLabel={label} style={{ opacity: disabled ? 0.25 : 1, padding: 2 }}>
      <Ionicons name={icon} size={18} color={colors.foreground} />
    </Pressable>
  );
}

/** Pick drills and a name: they move to a new subcategory in the same pillar. */
function SplitSheet({ open, drills, busy, onClose, onSplit }: { open: boolean; drills: Drill[]; busy: boolean; onClose: () => void; onSplit: (name: string, ids: string[]) => void }) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const ready = !!name.trim() && picked.length > 0 && picked.length < drills.length;
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} onShow={() => (setName(""), setPicked([]))}>
      <Pressable backdrop onPress={busy ? undefined : onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" }}>
        <Pressable
          backdrop
          onPress={() => {}}
          style={{ maxHeight: "85%", backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, ...GLASS_BORDER, padding: 20, paddingBottom: insets.bottom + 16 }}
        >
          <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "800" }}>Split into a new subcategory</Text>
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 4 }}>The drills you tick move to the new one. Leave at least one here.</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="New subcategory name"
            placeholderTextColor={colors.muted}
            maxLength={60}
            style={{ marginTop: 14, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, color: colors.foreground, fontSize: 16, backgroundColor: colors.background }}
          />
          <ScrollView style={{ marginTop: 12 }}>
            {drills.map((d) => {
              const on = picked.includes(d.id);
              return (
                <Pressable
                  key={d.id}
                  onPress={() => (hapticSelection(), setPicked((p) => (on ? p.filter((x) => x !== d.id) : [...p, d.id])))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border }}
                >
                  <Ionicons name={on ? "checkbox" : "square-outline"} size={20} color={on ? colors.foreground : colors.muted} />
                  <Text style={{ color: colors.foreground, fontSize: 15, flex: 1 }}>{d.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <BigButton icon="git-branch-outline" label="Split" onPress={() => onSplit(name.trim(), picked)} disabled={!ready} busy={busy} style={{ marginTop: 16 }} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}
