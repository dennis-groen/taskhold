import { useColorScheme } from "react-native";

import { DARK, LIGHT, type Theme } from "./colours.ts";

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? DARK : LIGHT;
}

const WEIGHTS = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
  heavy: "800",
} as const;

export function font(size: number, weight: keyof typeof WEIGHTS = "regular") {
  return { fontFamily: "Archivo", fontSize: size, fontWeight: WEIGHTS[weight] };
}
