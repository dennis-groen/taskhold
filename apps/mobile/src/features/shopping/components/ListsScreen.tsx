import { useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AreaHeader } from "@/components/AreaHeader.tsx";
import { font, useTheme } from "@/lib/theme.ts";
import { listContents } from "@taskhold/core/features/shopping/list-preview.ts";
import { LOAD_AHEAD } from "@taskhold/core/features/shopping/lists-ahead.ts";
import type { ShoppingListSummary } from "@taskhold/core/features/shopping/shopping.api.ts";
import { useListPreview } from "@taskhold/core/features/shopping/shopping.hooks.ts";
import { listsQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";
import { sharedWith, type Housemate, type PersonSummary } from "@taskhold/core/lib/shared-with.ts";

const NO_LISTS: ShoppingListSummary[] = [];

export function ListsScreen({
  viewer,
  householdName,
  otherMembers,
  children,
}: {
  viewer: PersonSummary;
  householdName: string;
  otherMembers: Housemate[];
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { data: lists = NO_LISTS } = useQuery(listsQuery());
  const toGet = lists.reduce((sum, list) => sum + list.openCount, 0);
  return (
    <View style={[styles.screen, { backgroundColor: theme.canvas }]}>
      <AreaHeader
        title="Shopping"
        meta={`${lists.length} ${lists.length === 1 ? "list" : "lists"} · ${toGet} to get`}
      />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={[font(14, "medium"), styles.home, { color: theme.mutedForeground }]}>
          {householdName} · {sharedWith(otherMembers.map(({ name }) => name))}
        </Text>
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          {lists.map((list, index) => (
            <ListRow key={list.id} list={list} index={index} viewerId={viewer.id} />
          ))}
        </View>
        {children}
      </ScrollView>
    </View>
  );
}

function ListRow({
  list,
  index,
  viewerId,
}: {
  list: ShoppingListSummary;
  index: number;
  viewerId: string;
}) {
  const theme = useTheme();
  const preview = useListPreview(list.id, { follow: index < LOAD_AHEAD, viewerId });
  const contents = listContents(list, preview);
  return (
    <Link href={{ pathname: "/lists/[listId]", params: { listId: list.id } }} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${list.name}, ${list.openCount} to get. ${contents}`}
        style={({ pressed }) => [
          styles.row,
          index > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
          pressed && { backgroundColor: theme.muted },
        ]}
      >
        <View style={styles.names}>
          <Text numberOfLines={1} style={[font(20, "bold"), { color: theme.foreground }]}>
            {list.name}
          </Text>
          {preview?.trip && (
            <Text numberOfLines={1} style={[font(14, "semibold"), { color: theme.shopFg }]}>
              {preview.trip}
            </Text>
          )}
          <Text numberOfLines={1} style={[font(14), { color: theme.mutedForeground }]}>
            {contents}
          </Text>
        </View>
        <View style={[styles.count, { backgroundColor: theme.shopTint }]}>
          <Text style={[font(18, "heavy"), { color: theme.shopFg }]}>{list.openCount}</Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 12 },
  home: { paddingHorizontal: 4 },
  card: { borderRadius: 20, borderWidth: 1, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  names: { flex: 1, gap: 2 },
  count: {
    minWidth: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
});
