import { useId } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { ClipPath, Defs, G, Path, Rect } from "react-native-svg";

import { font, useTheme } from "@/lib/theme.ts";

export function Wordmark() {
  const theme = useTheme();
  const house = useId();
  return (
    <View style={styles.row} accessible accessibilityLabel="taskhold">
      <Svg width={32} height={32} viewBox="0 0 32 32">
        <Defs>
          <ClipPath id={house}>
            <Path d="M16 2.4c.7 0 1.3.2 1.8.7l10.4 8.6c.6.5.9 1.2.9 2V27c0 1.2-.9 2.1-2.1 2.1H5c-1.2 0-2.1-.9-2.1-2.1V13.7c0-.8.3-1.5.9-2L14.2 3.1c.5-.5 1.1-.7 1.8-.7z" />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${house})`}>
          <Rect width={32} height={13.1} fill={theme.homeSlab} />
          <Rect y={14.8} width={32} height={5.9} fill={theme.choSlab} />
          <Rect y={22.4} width={32} height={8} fill={theme.shopSlab} />
        </G>
      </Svg>
      <Text style={[font(22, "heavy"), { color: theme.foreground }]}>taskhold</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
});
