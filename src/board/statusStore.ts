import type { SaveStatus } from "../types";

/**
 * Save status lives outside React state so a save re-renders only the status label, never the editor.
 * Read it with useSyncExternalStore.
 */
export function createStatusStore() {
  let status: SaveStatus = { kind: "idle" };
  const listeners = new Set<() => void>();
  return {
    get: () => status,
    set(next: SaveStatus) {
      if (next.kind === status.kind && next.kind === "idle") return;
      status = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type StatusStore = ReturnType<typeof createStatusStore>;
