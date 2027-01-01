import { useQuery } from "@tanstack/react-query";
import { cartPreview } from "@taskhold/core/features/shopping/list-cart.ts";
import { useListCard } from "@taskhold/core/features/shopping/list-card.hooks.ts";
import type { ShoppingItem } from "@taskhold/core/features/shopping/shopping.api.ts";
import {
  useListAisles,
  usePendingToggleIds,
  useShoppingList,
} from "@taskhold/core/features/shopping/shopping.hooks.ts";
import {
  isListGone,
  listQuery,
  listsQuery,
} from "@taskhold/core/features/shopping/shopping.queries.ts";
import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AreaHeader } from "@/components/AreaHeader.tsx";
import { Button } from "@/components/Button.tsx";
import { CaretDownIcon, CaretLeftIcon } from "@/components/icons.tsx";
import { NoticeScreen } from "@/components/NoticeScreen.tsx";
import { font, useTheme } from "@/lib/theme.ts";
import { useSettlingRows } from "@/lib/use-settling-rows.ts";

import { ItemRow } from "./ItemRow.tsx";

export function ListScreen({ listId, viewer }: { listId: string; viewer: PersonSummary }) {
  const { data: list, error, errorUpdateCount, fetchStatus, refetch } = useQuery(listQuery(listId));
  const { data: name } = useQuery({
    ...listsQuery(),
    select: (lists) => lists.find(({ id }) => id === listId)?.name,
  });
  const theme = useTheme();
  if (isListGone(error)) return <ListGone />;
  if (list) return <OpenList listId={listId} viewer={viewer} />;
  if (fetchStatus === "fetching" && errorUpdateCount === 0) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.canvas }]}>
        <AreaHeader title={name ?? "Opening the list"} back={<BackButton />} />
      </View>
    );
  }
  return (
    <NoticeScreen
      title="Can't open this list"
      text="This list isn't on your phone yet. It will open once taskhold can be reached again."
    >
      <Button label="Try again" onPress={() => void refetch()} />
      <Button label="Back to your lists" variant="outline" onPress={backToLists} />
    </NoticeScreen>
  );
}

function ListGone() {
  return (
    <NoticeScreen
      title="This list isn't here anymore"
      text="Someone in your household may have deleted it."
    >
      <Button label="Back to your lists" onPress={backToLists} />
    </NoticeScreen>
  );
}

function OpenList({ listId, viewer }: { listId: string; viewer: PersonSummary }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { list, toggle } = useShoppingList(listId, viewer);
  const waiting = usePendingToggleIds();
  const { stir, ...rows } = useSettlingRows();
  const aisles = useListAisles(list);
  const { board, announcement, tapped } = useListCard(list, { aisles, viewerId: viewer.id, rows });

  const row = (item: ShoppingItem, index: number) => (
    <ItemRow
      key={item.id}
      item={item}
      viewerId={viewer.id}
      waiting={waiting.has(item.id)}
      first={index === 0}
      onToggle={(checked) => {
        tapped(item, checked);
        toggle(item.id, checked);
      }}
    />
  );

  return (
    <View style={[styles.screen, { backgroundColor: theme.canvas }]}>
      <AreaHeader
        title={list.name}
        meta={`${board.left} to get · ${board.ticked.length} ticked`}
        back={<BackButton />}
      />
      <Text accessibilityLiveRegion="polite" style={styles.spoken}>
        {announcement}
      </Text>
      <ScrollView
        onTouchStart={stir}
        onScroll={stir}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
      >
        {list.items.length === 0 && (
          <Text style={[font(17), styles.empty, { color: theme.mutedForeground }]}>
            Nothing on it yet. Add things in your browser, and they'll show up here.
          </Text>
        )}
        {board.sections.length > 0 && (
          <Card>
            {board.sections.map(({ category, items, left }) => (
              <View key={category ?? "all"}>
                {category !== null && (
                  <Text
                    accessibilityRole="header"
                    accessibilityLabel={`${category}, ${left} to get`}
                    style={[
                      font(14, "bold"),
                      styles.aisle,
                      { backgroundColor: theme.muted, color: theme.foreground },
                    ]}
                  >
                    {category} · {left} left
                  </Text>
                )}
                {items.map(row)}
              </View>
            ))}
          </Card>
        )}
        {board.cart.length > 0 && (
          <InCart
            count={board.cart.length}
            last={cartPreview(board.cart, viewer.id, board.shopping)}
          >
            {board.cart.map(row)}
          </InCart>
        )}
      </ScrollView>
    </View>
  );
}

function InCart({
  count,
  last,
  children,
}: {
  count: number;
  last: { name: string; by: string | null } | null;
  children: ReactNode;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`In cart, ${count} ${count === 1 ? "item" : "items"}${open ? "" : ", open to untick"}`}
        onPress={() => setOpen(!open)}
        android_ripple={{ color: theme.muted }}
        style={styles.cart}
      >
        <View style={styles.cartWords}>
          <Text style={[font(15, "bold"), { color: theme.foreground }]}>In cart · {count}</Text>
          {last && !open && (
            <Text numberOfLines={1} style={[font(13), { color: theme.mutedForeground }]}>
              Last in: {last.name}
              {last.by && ` (${last.by})`}
            </Text>
          )}
        </View>
        <View style={open && styles.flipped}>
          <CaretDownIcon size={14} color={theme.mutedForeground} />
        </View>
      </Pressable>
      {open && <View style={[styles.cartRows, { borderTopColor: theme.border }]}>{children}</View>}
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      {children}
    </View>
  );
}

function BackButton() {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back to your lists"
      onPress={backToLists}
      style={styles.back}
    >
      <CaretLeftIcon size={22} color={theme.shopOn} />
    </Pressable>
  );
}

function backToLists() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 12 },
  empty: { paddingHorizontal: 4, lineHeight: 24 },
  spoken: { position: "absolute", width: 1, height: 1, opacity: 0 },
  card: { borderRadius: 20, borderWidth: 1, overflow: "hidden" },
  aisle: { paddingHorizontal: 16, paddingVertical: 6 },
  cart: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  cartWords: { flex: 1 },
  cartRows: { borderTopWidth: 1 },
  flipped: { transform: [{ rotate: "180deg" }] },
  back: { width: 48, height: 48, alignItems: "center", justifyContent: "center", marginRight: -16 },
});
