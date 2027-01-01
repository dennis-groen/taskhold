import type { ShoppingItem } from "@taskhold/core/features/shopping/shopping.api.ts";
import { tickedByline } from "@taskhold/core/features/shopping/shopping-items.ts";
import { youOrFirstName } from "@taskhold/core/lib/shared-with.ts";
import { Pressable, StyleSheet, Text } from "react-native";

import { Tick } from "@/components/Tick.tsx";
import { font, useTheme } from "@/lib/theme.ts";

export function ItemRow({
  item,
  viewerId,
  waiting,
  first,
  onToggle,
}: {
  item: ShoppingItem;
  viewerId: string;
  waiting: boolean;
  first: boolean;
  onToggle: (checked: boolean) => void;
}) {
  const theme = useTheme();
  const { name, quantity, checked, checkedBy } = item;
  const byline = tickedByline(item, viewerId, { unsynced: waiting });
  const label = quantity ? `${name}, ${quantity}` : name;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={byline ? `${label}. ${byline}` : label}
      onPress={() => onToggle(!checked)}
      android_ripple={{ color: theme.muted }}
      style={[styles.row, !first && { borderTopWidth: 1, borderTopColor: theme.border }]}
    >
      <Text
        numberOfLines={2}
        style={[
          font(17, "medium"),
          styles.name,
          { color: checked ? theme.mutedForeground : theme.foreground },
          checked && styles.done,
        ]}
      >
        {name}
      </Text>
      {quantity && (
        <Text
          numberOfLines={1}
          style={[font(15, "semibold"), styles.quantity, { color: theme.mutedForeground }]}
        >
          {quantity}
        </Text>
      )}
      {checkedBy && (
        <Text style={[font(12, "semibold"), { color: theme.mutedForeground }]}>
          {youOrFirstName(checkedBy, viewerId)}
        </Text>
      )}
      <Tick checked={checked} by={checkedBy?.name ?? null} waiting={waiting} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  name: { flex: 1, lineHeight: 24 },
  quantity: { maxWidth: 128 },
  done: { textDecorationLine: "line-through" },
});
