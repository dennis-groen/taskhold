export const LIGHT = {
  canvas: "#f6f5f2",
  foreground: "#18191c",
  card: "#ffffff",
  muted: "#ecebe5",
  mutedForeground: "#5c5e64",
  destructive: "#c42b1f",
  border: "#e2e0da",
  lineStrong: "#8a8984",
  warn: "#7f5c00",
  warnTint: "#fbf2dc",
  toastBg: "#1e2024",
  toastFg: "#f2f2f0",
  toastAct: "#a9b6ff",
  shopSlab: "#0b7f4b",
  shopOn: "#ffffff",
  shopFg: "#0a7646",
  shopTint: "#e2f0e7",
  shopBtn: "#0b7f4b",
  shopBtnOn: "#ffffff",
  choSlab: "#2f4cf2",
  homeSlab: "#ffc21a",
};

export type Theme = typeof LIGHT;

export const DARK: Theme = {
  ...LIGHT,
  canvas: "#0d0e10",
  foreground: "#f2f2f0",
  card: "#17191c",
  muted: "#24262b",
  mutedForeground: "#a3a6ad",
  destructive: "#ff7b6e",
  border: "#26282d",
  lineStrong: "#71747b",
  warn: "#f0c454",
  warnTint: "#241e10",
  toastBg: "#34363d",
  shopSlab: "#1f5c41",
  shopFg: "#4fd18e",
  shopTint: "#13261c",
  shopBtn: "#2a7a55",
  choSlab: "#3a4cb0",
  homeSlab: "#d49a1e",
};

export const MEMBER_TONES = ["#69cee6", "#d9a9e8", "#b3c87f", "#f0a3c4", "#f3b489", "#9fc3f5"];
