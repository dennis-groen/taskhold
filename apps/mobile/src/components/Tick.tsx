import { toneFor } from "@taskhold/core/lib/member-tone.ts";
import { StyleSheet, View } from "react-native";

import { MEMBER_TONES } from "@/lib/colours.ts";
import { useTheme } from "@/lib/theme.ts";

import { CheckIcon } from "./icons.tsx";

export function Tick({
  checked,
  by,
  waiting,
}: {
  checked: boolean;
  by: string | null;
  waiting: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.circle,
        checked
          ? { backgroundColor: theme.shopBtn, borderColor: theme.shopBtn }
          : { borderColor: theme.lineStrong },
      ]}
    >
      {checked && <CheckIcon size={16} color={theme.shopBtnOn} />}
      {checked && by !== null && (
        <View
          style={[
            styles.member,
            {
              backgroundColor: MEMBER_TONES[toneFor(by) - 1],
              borderColor: waiting ? theme.foreground : theme.card,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  member: {
    position: "absolute",
    left: -6,
    bottom: -6,
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
  },
});
