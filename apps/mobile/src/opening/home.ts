import { createContext, useContext } from "react";

import type { Home } from "./open-app.ts";
import type { Reopen } from "./opening.hooks.ts";

export const HomeContext = createContext<(Home & { reopen: Reopen }) | null>(null);

export function useHome(): Home & { reopen: Reopen } {
  const home = useContext(HomeContext);
  if (!home) throw new Error("useHome() needs an open household");
  return home;
}
