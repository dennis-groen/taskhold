import { AppState } from "react-native";

export function followFront(listener: (inFront: boolean) => void): () => void {
  const subscription = AppState.addEventListener("change", (state) => listener(state === "active"));
  return () => subscription.remove();
}
