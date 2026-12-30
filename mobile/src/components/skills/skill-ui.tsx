import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput, View, type StyleProp, type ViewStyle } from "react-native";

import { Pressable } from "@/components/pressable";
import { CARD } from "@/components/ui";
import { barText, type Bar, type Drill, type Practice, type SkillState, type WhatChanged } from "@/data/skills";
import { colors } from "@/theme";

/*
 * The skills look: black and white, with two colour accents only.
 *   In training  an orange paw
 *   Complete     green text
 *   Locked       greyed, with a lock
 * Bars are plain (cream on dark) with "x of y", or "Marker words complete"
 * once full.
 */

export const ORANGE = colors.warning;
export const GREEN = colors.success;

/** A thin bar with its count on the right. */
export function SkillBar({ label, bar, big = false, style }: { label: string; bar: Bar; big?: boolean; style?: StyleProp<ViewStyle> }) {
  const pct = bar.total ? bar.done / bar.total : 0;
  const full = bar.total > 0 && bar.done === bar.total;
  return (
    <View style={style}>
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <Text style={{ color: colors.foreground, fontSize: big ? 17 : 15, fontWeight: big ? "800" : "600", flex: 1 }} numberOfLines={1}>
          {label}
        </Text>
        <Text style={{ color: full ? GREEN : colors.muted, fontSize: 13, fontWeight: full ? "700" : "500" }}>{full ? "Complete" : barText(label, bar)}</Text>
      </View>
      <View style={{ height: big ? 8 : 6, borderRadius: 4, backgroundColor: colors.border, marginTop: 7, overflow: "hidden" }} accessibilityLabel={`${label}: ${barText(label, bar)}`}>
        <View style={{ width: `${Math.round(pct * 100)}%`, height: "100%", backgroundColor: colors.foreground, borderRadius: 4 }} />
      </View>
    </View>
  );
}

/** In training (orange paw), Complete (green) or Locked (grey). */
export function StateBadge({ state, small = false }: { state: SkillState; small?: boolean }) {
  const size = small ? 12 : 13;
  if (state === "complete") return <Text style={{ color: GREEN, fontSize: size, fontWeight: "700" }}>Complete</Text>;
  if (state === "in_training")
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Ionicons name="paw" size={size + 1} color={ORANGE} />
        <Text style={{ color: ORANGE, fontSize: size, fontWeight: "700" }}>In training</Text>
      </View>
    );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Ionicons name="lock-closed" size={size} color={colors.muted} />
      <Text style={{ color: colors.muted, fontSize: size }}>Locked</Text>
    </View>
  );
}

export function NewTag() {
  return (
    <Text style={{ color: colors.accentForeground, backgroundColor: colors.foreground, fontSize: 10, fontWeight: "800", letterSpacing: 0.6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: "hidden" }}>NEW</Text>
  );
}

/**
 * A drill as a card row: its name, where it sits (optional), its state and
 * practice days. Locked drills are greyed. The same card in lists and in
 * search results.
 */
export function DrillCard({
  drill,
  state,
  practice,
  places,
  onPress,
  right,
}: {
  drill: Drill;
  state?: SkillState;
  practice?: Practice;
  places?: string;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  const locked = state === "locked";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${drill.name}${state ? `, ${state === "in_training" ? "In training" : state === "complete" ? "Complete" : "Locked"}` : ""}`}
      style={[CARD, { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, opacity: locked ? 0.5 : 1 }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "700", flexShrink: 1 }} numberOfLines={2}>
            {drill.name}
          </Text>
          {drill.isNew && <NewTag />}
          {drill.archived && <Text style={{ color: colors.muted, fontSize: 11 }}>Archived</Text>}
        </View>
        {!!places && (
          <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
            {places}
          </Text>
        )}
        {(state || practice) && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 2 }}>
            {state && <StateBadge state={state} small />}
            {!!practice?.days && !locked && (
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                Practised {practice.days} {practice.days === 1 ? "day" : "days"}
              </Text>
            )}
          </View>
        )}
      </View>
      {right ?? <Ionicons name={locked ? "lock-closed-outline" : "chevron-forward"} size={18} color={colors.muted} />}
    </Pressable>
  );
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 12, backgroundColor: colors.surface }}>
      <Ionicons name="search" size={17} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
        accessibilityLabel={placeholder}
        style={{ flex: 1, color: colors.foreground, fontSize: 16, paddingVertical: 11 }}
      />
      {!!value && (
        <Pressable onPress={() => onChange("")} hitSlop={10} accessibilityLabel="Clear the search">
          <Ionicons name="close-circle" size={18} color={colors.muted} />
        </Pressable>
      )}
    </View>
  );
}

/** Words for one change. */
function changeWords(from: SkillState, to: SkillState): { text: string; tone: "orange" | "green" | "plain" } {
  if (to === "complete") return { text: "Complete", tone: "green" };
  if (from === "complete" && to === "in_training") return { text: "Back to In training", tone: "plain" };
  if (to === "in_training") return { text: "Unlocked", tone: "orange" };
  return { text: "Changed", tone: "plain" };
}

/**
 * What changed today, on a report card: drills unlocked (orange paw),
 * completed (green, with the bars they moved) and any step back (plain,
 * with the trainer's reason). A first assessment says so.
 */
export function WhatChangedView({ wc, preview = false }: { wc: WhatChanged; preview?: boolean }) {
  if (!wc.lines.length) return null;
  const order = (l: WhatChanged["lines"][number]) => (l.to === "complete" ? 1 : l.from === "complete" ? 2 : 0);
  const lines = [...wc.lines].sort((a, b) => order(a) - order(b));
  return (
    <View style={[CARD, { gap: 12 }]}>
      {wc.baseline && (
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18 }}>
          First assessment: where {preview ? "they're" : "your dog is"} starting from.
        </Text>
      )}
      {lines.map((l) => {
        const w = changeWords(l.from, l.to);
        const color = w.tone === "green" ? GREEN : w.tone === "orange" ? ORANGE : colors.foreground;
        return (
          <View key={l.skillId} style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ width: 20, alignItems: "center", paddingTop: 1 }}>
              <Ionicons name={w.tone === "orange" ? "paw" : w.tone === "green" ? "checkmark-circle" : "arrow-undo"} size={17} color={color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "700" }}>{l.name}</Text>
              <Text style={{ color, fontSize: 13, fontWeight: "600", marginTop: 1 }}>{w.text}</Text>
              {!!l.reason && <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 3 }}>{l.reason}</Text>}
            </View>
          </View>
        );
      })}
      {wc.bars.length > 0 && (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, gap: 6 }}>
          {wc.bars.map((b) => (
            <View key={b.key} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
              <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: b.kind === "pillar" ? "800" : "500", flex: 1 }}>{b.label}</Text>
              <Text style={{ color: colors.muted, fontSize: 14 }}>
                {b.before.done} of {b.before.total} <Text style={{ color: colors.foreground }}>→</Text>{" "}
                <Text style={{ color: b.after.done === b.after.total ? GREEN : colors.foreground, fontWeight: "700" }}>{b.after.done === b.after.total ? "Complete" : `${b.after.done} of ${b.after.total}`}</Text>
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
