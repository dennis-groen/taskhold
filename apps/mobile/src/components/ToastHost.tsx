import { useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { font, useTheme } from "@/lib/theme.ts";
import { toasts } from "@/lib/toasts.ts";

export function ToastHost() {
  const theme = useTheme();
  const toast = useSyncExternalStore(toasts.subscribe, toasts.current);
  if (!toast) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.toast, { backgroundColor: theme.toastBg }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[toast.message, toast.detail].filter(Boolean).join(". ")}
        accessibilityHint="Closes this message"
        onPress={toasts.close}
        style={styles.words}
      >
        <Text style={[font(15, "semibold"), { color: theme.toastFg }]}>{toast.message}</Text>
        {toast.detail && <Text style={[font(13), { color: theme.toastFg }]}>{toast.detail}</Text>}
      </Pressable>
      {toast.action && (
        <Pressable accessibilityRole="button" onPress={toasts.act} style={styles.action}>
          <Text style={[font(15, "bold"), { color: theme.toastAct }]}>{toast.action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  toast: { borderRadius: 18, flexDirection: "row", alignItems: "center", minHeight: 48 },
  words: { flex: 1, paddingHorizontal: 18, paddingVertical: 13, gap: 2 },
  action: { minWidth: 48, minHeight: 48, paddingHorizontal: 18, justifyContent: "center" },
});
