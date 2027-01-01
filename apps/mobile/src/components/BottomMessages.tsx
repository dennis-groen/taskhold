import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConnectionRow } from "./ConnectionRow.tsx";
import { ToastHost } from "./ToastHost.tsx";

export function BottomMessages() {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
      <ToastHost />
      <ConnectionRow />
    </View>
  );
}

const styles = StyleSheet.create({
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 12, gap: 8 },
});
