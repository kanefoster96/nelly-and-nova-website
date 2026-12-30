import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Fragment, useMemo, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";

import { NavDivider, NavList } from "@/components/nav-row";
import { PageTitle } from "@/components/page-title";
import { Pressable } from "@/components/pressable";
import { RefreshControl } from "@/components/refresh-control";
import { ScreenHeader } from "@/components/screen-header";
import { DrillCard, SearchField } from "@/components/skills/skill-ui";
import { useSkills } from "@/components/skills/use-skills";
import { BigButton } from "@/components/trainer/cards";
import { LoadingState } from "@/components/ui";
import { archiveDrill, archiveGroup, drillsOf, groupsOf, pillarName, PILLARS, placesOf, saveGroup, searchDrills, setBunnyHost, type PillarId } from "@/data/skills";
import { useBarInset, useBarScroll, useTopBarInset } from "@/lib/floating-bar";
import { hapticError, hapticSelection, hapticSuccess } from "@/lib/haptics";
import { animateListChange } from "@/lib/layout-animation";
import { useInFlight } from "@/lib/use-in-flight";
import { colors } from "@/theme";

const SUBTITLE = "The homework library: every drill by pillar and subcategory. Changes show for every dog straight away.";
const HEADING = { color: colors.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: 1, marginTop: 26, marginBottom: 8, paddingHorizontal: 20 } as const;

/**
 * Trainer: the homework library and its editor. Search the whole library
 * (title matches first, then how to do it); otherwise the three pillars
 * with their subcategories. Add drills and subcategories, open one to edit
 * it, see and unarchive archived ones, and set the Bunny Stream host the
 * drill videos play from. `pushed`: opened from Menu as a page with a back
 * button (app/(app)/library.tsx) rather than as the Homework tab.
 */
export function TrainerLibrary({ pushed = false }: { pushed?: boolean }) {
  const router = useRouter();
  const { data, error, reload } = useSkills(null, { archived: true });
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const guard = useInFlight();
  const barScroll = useBarScroll();
  const barInset = useBarInset();
  const topInset = useTopBarInset();

  const results = useMemo(() => (data && query.trim() ? searchDrills(data.lib, data.details, query) : null), [data, query]);

  async function run(fn: () => Promise<unknown>, failTitle: string) {
    await guard(async () => {
      try {
        await fn();
        hapticSuccess();
        animateListChange();
        await reload();
      } catch (e) {
        hapticError();
        Alert.alert(failTitle, e instanceof Error ? e.message : "Please try again.");
      }
    });
  }

  function addGroup(pillar: PillarId) {
    Alert.prompt(`New ${pillarName(pillar)} subcategory`, "Give it a short name, e.g. Marker words.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Add",
        onPress: (name?: string) => {
          if (!name?.trim()) return;
          void run(() => saveGroup({ pillar, name: name.trim() }), "Couldn't add the subcategory");
        },
      },
    ]);
  }

  function editHost() {
    Alert.prompt(
      "Bunny Stream hostname",
      "The Bunny Stream hostname, e.g. vz-abc123.b-cdn.net. Leave it empty to clear it.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Save", onPress: (host?: string) => void run(() => setBunnyHost(host?.trim() || null), "Couldn't save the hostname") },
      ],
      "plain-text",
      data?.bunnyHost ?? "",
    );
  }

  const title = "Homework";
  const header = pushed ? (
    <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 21, paddingHorizontal: 20 }}>{SUBTITLE}</Text>
  ) : (
    <PageTitle title={title} subtitle={SUBTITLE} style={{ paddingHorizontal: 20 }} />
  );

  const body = !data ? (
    <LoadingState error={error} onRetry={reload} />
  ) : (
    <ScrollView
      {...(pushed ? {} : barScroll)}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: pushed ? 0 : topInset + 8, paddingBottom: pushed ? 56 : barInset }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await reload(), setRefreshing(false))} />}
    >
      {header}
      <View style={{ paddingHorizontal: 20, marginTop: 16, gap: 12 }}>
        <SearchField value={query} onChange={setQuery} placeholder="Search the drill library" />
        {!results && <BigButton icon="add" label="Add drill" onPress={() => (hapticSelection(), router.push("/library/drill"))} />}
      </View>

      {results ? (
        <View style={{ paddingHorizontal: 20, marginTop: 16, gap: 10 }}>
          <Text style={{ color: colors.muted, fontSize: 13 }}>{results.length === 0 ? "No drills match that." : `${results.length} ${results.length === 1 ? "drill" : "drills"}`}</Text>
          {results.map((d) => (
            <DrillCard
              key={d.id}
              drill={d}
              places={placesOf(data.lib, d.id)
                .groups.map((g) => `${pillarName(g.pillar)} · ${g.name}`)
                .join("   ")}
              onPress={() => (hapticSelection(), router.push({ pathname: "/library/drill", params: { id: d.id } }))}
            />
          ))}
        </View>
      ) : (
        <>
          {PILLARS.map((p) => {
            const groups = groupsOf(data.lib, p.id);
            return (
              <View key={p.id}>
                <Text style={HEADING}>
                  {p.name} · {p.blurb}
                </Text>
                <NavList>
                  {groups.map((g, i) => {
                    const n = drillsOf(data.lib, g).length;
                    return (
                      <Fragment key={g.id}>
                        {i > 0 && <NavDivider />}
                        <Row
                          icon="folder-open-outline"
                          title={g.name}
                          sub={`${n} ${n === 1 ? "drill" : "drills"}`}
                          onPress={() => (hapticSelection(), router.push({ pathname: "/library/group", params: { id: g.id } }))}
                        />
                      </Fragment>
                    );
                  })}
                  {groups.length > 0 && <NavDivider />}
                  <Row icon="add" title="Add subcategory" onPress={() => addGroup(p.id)} />
                </NavList>
              </View>
            );
          })}

          <Text style={HEADING}>Settings</Text>
          <NavList>
            <Row icon="videocam-outline" title="Video settings" sub={data.bunnyHost ? `Bunny Stream: ${data.bunnyHost}` : "The Bunny Stream hostname, e.g. vz-abc123.b-cdn.net"} onPress={editHost} />
            <NavDivider />
            <Row
              icon="archive-outline"
              title={showArchived ? "Hide archived" : "Show archived"}
              sub="Archived drills and subcategories are hidden from owners and not counted"
              onPress={() => (hapticSelection(), animateListChange(), setShowArchived((v) => !v))}
            />
          </NavList>

          {showArchived && <ArchivedList data={data} onUnarchiveDrill={(id) => run(() => archiveDrill(id, false), "Couldn't unarchive the drill")} onUnarchiveGroup={(id) => run(() => archiveGroup(id, false), "Couldn't unarchive the subcategory")} onOpenGroup={(id) => router.push({ pathname: "/library/group", params: { id } })} onOpenDrill={(id) => router.push({ pathname: "/library/drill", params: { id } })} />}
        </>
      )}
    </ScrollView>
  );

  if (!pushed) return body;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={title} />
      {body}
    </View>
  );
}

function ArchivedList({
  data,
  onUnarchiveDrill,
  onUnarchiveGroup,
  onOpenGroup,
  onOpenDrill,
}: {
  data: NonNullable<ReturnType<typeof useSkills>["data"]>;
  onUnarchiveDrill: (id: string) => void;
  onUnarchiveGroup: (id: string) => void;
  onOpenGroup: (id: string) => void;
  onOpenDrill: (id: string) => void;
}) {
  const groups = data.lib.groups.filter((g) => g.archived);
  const drills = Object.values(data.lib.drills)
    .filter((d) => d.archived)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <View style={{ paddingHorizontal: 20 }}>
      <Text style={[HEADING, { paddingHorizontal: 0 }]}>Archived subcategories</Text>
      {groups.length === 0 ? (
        <Text style={{ color: colors.muted, fontSize: 14 }}>None.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          {groups.map((g) => (
            <ArchivedRow key={g.id} title={g.name} sub={pillarName(g.pillar)} onOpen={() => onOpenGroup(g.id)} onUnarchive={() => onUnarchiveGroup(g.id)} />
          ))}
        </View>
      )}
      <Text style={[HEADING, { paddingHorizontal: 0 }]}>Archived drills</Text>
      {drills.length === 0 ? (
        <Text style={{ color: colors.muted, fontSize: 14 }}>None.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          {drills.map((d) => (
            <ArchivedRow
              key={d.id}
              title={d.name}
              sub={
                data.lib.groups
                  .filter((g) => g.drillIds.includes(d.id))
                  .map((g) => g.name)
                  .join(", ") || "No subcategory"
              }
              onOpen={() => onOpenDrill(d.id)}
              onUnarchive={() => onUnarchiveDrill(d.id)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function ArchivedRow({ title, sub, onOpen, onUnarchive }: { title: string; sub: string; onOpen: () => void; onUnarchive: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12 }}>
      <Pressable onPress={onOpen} style={{ flex: 1, opacity: 0.6 }} accessibilityRole="button">
        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }}>{title}</Text>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{sub}</Text>
      </Pressable>
      <Pressable onPress={onUnarchive} hitSlop={8} accessibilityRole="button" style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.border }}>
        <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>Unarchive</Text>
      </Pressable>
    </View>
  );
}

function Row({ icon, title, sub, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(245,245,242,0.06)", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={18} color={colors.muted} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "500" }}>{title}</Text>
        {!!sub && (
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }} numberOfLines={2}>
            {sub}
          </Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}
