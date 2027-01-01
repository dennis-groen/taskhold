import type { ReactNode } from "react";
import { StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { font, useTheme } from "@/lib/theme.ts";

export function AreaHeader({
  title,
  meta,
  back,
}: {
  title: string;
  meta?: string;
  back?: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.slab, { backgroundColor: theme.shopSlab, paddingTop: insets.top + 8 }]}>
      <StatusBar barStyle="light-content" />
      <View style={styles.titleRow}>
        {back}
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[font(back ? 21 : 32, "heavy"), styles.title, { color: theme.shopOn }]}
        >
          {title}
        </Text>
      </View>
      {meta && (
        <Text style={[font(15, "medium"), styles.meta, { color: theme.shopOn }]}>{meta}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  slab: { borderBottomLeftRadius: 28, borderBottomRightRadius: 28, paddingBottom: 14 },
  titleRow: { flexDirection: "row", alignItems: "center", minHeight: 48, paddingRight: 20 },
  title: { flex: 1, paddingLeft: 20 },
  meta: { paddingHorizontal: 20, paddingTop: 2 },
});
