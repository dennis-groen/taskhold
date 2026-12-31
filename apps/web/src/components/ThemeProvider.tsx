import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { readStorage, removeStorage, writeStorage } from "@taskhold/core/lib/device-storage.ts";
import { syncStatusBar, ThemeContext, type Theme, type ThemeChoice } from "@/lib/theme.ts";

const STORAGE_KEY = "taskhold-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<Theme | null>(readChoice);
  const systemTheme = useSyncExternalStore(subscribeToSystem, readSystemTheme);
  const theme = chosen ?? systemTheme;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  function setChoice(next: ThemeChoice) {
    setChosen(next === "system" ? null : next);
    if (next === "system") removeStorage(STORAGE_KEY);
    else writeStorage(STORAGE_KEY, next);
  }

  return (
    <ThemeContext value={{ theme, choice: chosen ?? "system", setChoice }}>{children}</ThemeContext>
  );
}

function readChoice(): Theme | null {
  const stored = readStorage(STORAGE_KEY);
  return stored === "light" || stored === "dark" ? stored : null;
}

function readSystemTheme(): Theme {
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function subscribeToSystem(onChange: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  syncStatusBar();
}
