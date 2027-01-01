import type { ReactNode } from "react";
import { StatusBar, StyleSheet, Text, useColorScheme, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { font, useTheme } from "@/lib/theme.ts";

import { Wordmark } from "./Wordmark.tsx";

export function NoticeScreen({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: theme.canvas,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
        },
      ]}
    >
      <StatusBar barStyle={scheme === "dark" ? "light-content" : "dark-content"} />
      <Wordmark />
      <View style={styles.space} />
      <Text accessibilityRole="header" style={[font(32, "heavy"), { color: theme.foreground }]}>
        {title}
      </Text>
      <Text style={[font(17), styles.text, { color: theme.mutedForeground }]}>{text}</Text>
      <View style={styles.actions}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  space: { flex: 1 },
  text: { marginTop: 10, lineHeight: 23 },
  actions: { marginTop: 24, gap: 10 },
});
