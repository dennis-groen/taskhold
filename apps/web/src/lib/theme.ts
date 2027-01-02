import { createContext, use } from "react";

export type Theme = "light" | "dark";
export type ThemeChoice = Theme | "system";

export type ThemeContextValue = {
  theme: Theme;
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
};

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const context = use(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}

export type ShellArea = "today" | "shop" | "chores" | "meals" | "todos" | "home";

export const KIND_AREA = {
  item: "shop",
  chore: "chores",
  todo: "todos",
} as const satisfies Record<string, ShellArea>;

export function syncStatusBar() {
  const color = getComputedStyle(document.documentElement).getPropertyValue("--status-bar").trim();
  if (!color) return;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = color;
  }
}

export function applyShellArea(area: ShellArea | null) {
  const root = document.documentElement;
  if (area) root.dataset.area = area;
  else delete root.dataset.area;
  syncStatusBar();
}
