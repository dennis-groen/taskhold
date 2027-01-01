import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Wordmark } from "@/components/Wordmark.tsx";
import { font, useTheme } from "@/lib/theme.ts";

const QUIET_FOR = Temporal.Duration.from({ milliseconds: 600 });

export function Connecting() {
  const theme = useTheme();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), QUIET_FOR.total("milliseconds"));
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={[styles.screen, { backgroundColor: theme.canvas }]}>
      {slow && (
        <>
          <Wordmark />
          <Text style={[font(16), { color: theme.mutedForeground }]}>Connecting…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
});
