import type { RowPhase } from "@taskhold/core/lib/connection-row.ts";
import { useConnectionStatus } from "@taskhold/core/lib/use-connection-status.ts";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import type { Theme } from "@/lib/colours.ts";
import { font, useTheme } from "@/lib/theme.ts";

import { CheckIcon, ClockIcon, CloudSlashIcon } from "./icons.tsx";

export function ConnectionRow() {
  const theme = useTheme();
  const { shown, text, phase, retry } = useConnectionStatus();
  if (!shown || !text) return null;
  const good = phase === "sending" || phase === "synced";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text.label}
      accessibilityHint="Tries again now"
      accessibilityLiveRegion="polite"
      onPress={retry}
      style={[
        styles.row,
        { backgroundColor: good ? theme.shopTint : theme.warnTint, borderColor: theme.border },
      ]}
    >
      <View style={styles.icon}>
        <PhaseIcon phase={phase} theme={theme} />
      </View>
      <Text style={[font(15, "medium"), styles.words, { color: theme.mutedForeground }]}>
        <Text style={[font(15, "bold"), { color: theme.foreground }]}>{text.title}</Text>
        {` · ${text.detail}`}
      </Text>
    </Pressable>
  );
}

function PhaseIcon({ phase, theme }: { phase: RowPhase; theme: Theme }) {
  switch (phase) {
    case "sending":
      return <ActivityIndicator size="small" color={theme.shopFg} />;
    case "synced":
      return <CheckIcon size={20} color={theme.shopFg} />;
    case "stuck":
      return <ClockIcon size={20} color={theme.mutedForeground} />;
    case "offline":
    case "pending":
    case "hidden":
      return <CloudSlashIcon size={20} color={theme.warn} />;
  }
}

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 16,
  },
  icon: { width: 48, alignItems: "center" },
  words: { flex: 1 },
});
