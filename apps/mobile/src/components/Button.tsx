import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { font, useTheme } from "@/lib/theme.ts";

export function Button({
  label,
  onPress,
  variant = "primary",
  pending = false,
  disabled = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "outline";
  pending?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  const theme = useTheme();
  const primary = variant === "primary";
  const color = primary ? theme.canvas : theme.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: pending, disabled: disabled || pending }}
      disabled={disabled || pending}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: theme.foreground }
          : { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1 },
        (pressed || disabled) && styles.faded,
      ]}
    >
      {pending ? <ActivityIndicator color={color} /> : icon}
      <Text style={[font(17, "bold"), { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 56,
    borderRadius: 17,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  faded: { opacity: 0.6 },
});
