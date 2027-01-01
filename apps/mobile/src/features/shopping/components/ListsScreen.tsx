import { useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AreaHeader } from "@/components/AreaHeader.tsx";
import { Button } from "@/components/Button.tsx";
import { font, useTheme } from "@/lib/theme.ts";
import { listContents } from "@taskhold/core/features/shopping/list-preview.ts";
import { LOAD_AHEAD } from "@taskhold/core/features/shopping/lists-ahead.ts";
import type { ShoppingListSummary } from "@taskhold/core/features/shopping/shopping.api.ts";
import { useListPreview } from "@taskhold/core/features/shopping/shopping.hooks.ts";
import { listsQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";
import { sharedWith, type Housemate, type PersonSummary } from "@taskhold/core/lib/shared-with.ts";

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
  const { data: lists } = useQuery(listsQuery());
  return (
    <View style={[styles.screen, { backgroundColor: theme.canvas }]}>
      <AreaHeader title="Shopping" meta={lists && countsOf(lists)} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={[font(14, "medium"), styles.home, { color: theme.mutedForeground }]}>
          {householdName} · {sharedWith(otherMembers.map(({ name }) => name))}
        </Text>
        {lists && lists.length > 0 ? (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            {lists.map((list, index) => (
              <ListRow key={list.id} list={list} index={index} viewerId={viewer.id} />
            ))}
          </View>
        ) : (
          <NoLists loaded={lists !== undefined} />
        )}
        {children}
      </ScrollView>
    </View>
  );
}

function countsOf(lists: ShoppingListSummary[]): string {
  const toGet = lists.reduce((sum, list) => sum + list.openCount, 0);
  return `${lists.length} ${lists.length === 1 ? "list" : "lists"} · ${toGet} to get`;
}

function NoLists({ loaded }: { loaded: boolean }) {
  const theme = useTheme();
  const { errorUpdateCount, fetchStatus, refetch } = useQuery(listsQuery());
  const failed = !loaded && (errorUpdateCount > 0 || fetchStatus === "paused");
  return (
    <View style={styles.noLists}>
      <Text style={[font(17), styles.noListsText, { color: theme.mutedForeground }]}>
        {loaded && "No lists yet. Start one in your browser, and it shows up here."}
        {failed && "Couldn't load your lists."}
        {!loaded && !failed && "Loading your lists…"}
      </Text>
      {failed && <Button label="Try again" variant="outline" onPress={() => void refetch()} />}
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
  noLists: { paddingHorizontal: 4, gap: 12 },
  noListsText: { lineHeight: 24 },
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
