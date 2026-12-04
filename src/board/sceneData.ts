// What gets stored for a board. Mirrors serializeAsJSON(…, "local") without printing and re-parsing JSON:
// IndexedDB clones objects itself. No Excalidraw imports, so this runs in Node tests.
import type { ImportedDataState } from "@excalidraw/excalidraw/data/types";

type Element = { id: string; type: string; isDeleted: boolean; fileId?: string | null };
type Settings = {
  viewBackgroundColor?: string;
  gridModeEnabled?: boolean | null;
  gridSize?: number | null;
  gridStep?: number | null;
};

export function toSceneData(elements: readonly Element[], appState: Settings): ImportedDataState {
  const { viewBackgroundColor, gridModeEnabled, gridSize, gridStep } = appState;
  return {
    type: "excalidraw",
    version: 2,
    elements: elements
      .filter((el) => !el.isDeleted)
      .map((el) => (el.type === "line" || el.type === "arrow" ? { ...el, lastCommittedPoint: null } : el)),
    appState: { viewBackgroundColor, gridModeEnabled, gridSize, gridStep },
    files: {},
  } as unknown as ImportedDataState;
}

/** Changes here must be saved even though no element version moved. */
export function settingsKey({ viewBackgroundColor, gridModeEnabled, gridSize, gridStep }: Settings): string {
  return `${viewBackgroundColor}|${gridModeEnabled}|${gridSize}|${gridStep}`;
}

/** Which images a drawing uses. The sketch shelf only needs to hear about saves that change this. */
export function imageUsageKey(elements: readonly Element[]): string {
  const ids: string[] = [];
  for (const el of elements) if (el.type === "image" && !el.isDeleted && el.fileId) ids.push(el.fileId);
  return [...new Set(ids)].sort().join(",");
}
