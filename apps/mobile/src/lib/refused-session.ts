const listeners = new Set<() => void>();

export function sessionRefused() {
  for (const listener of listeners) listener();
}

export function onSessionRefused(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
