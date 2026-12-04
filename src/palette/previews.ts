// Previews are the real hand-drawn rendering of each component, generated once per session.
import { convertToExcalidrawElements, exportToSvg } from "@excalidraw/excalidraw";
import { CATALOG } from "./catalog";
import { toSkeleton } from "./toSkeleton";

/** Previews rendered between pauses, so opening the palette never blocks drawing. */
const BATCH = 4;

const cache = new Map<string, string>();
const listeners = new Set<() => void>();
let version = 0;
let building = false;

function publish() {
  version++;
  for (const listener of listeners) listener();
}

async function build(): Promise<void> {
  let done = 0;
  for (const def of CATALOG) {
    if (cache.has(def.kind)) continue;
    try {
      const elements = convertToExcalidrawElements(toSkeleton(def, { x: 0, y: 0 }, `preview-${def.kind}`), {
        regenerateIds: false,
      });
      const svg = await exportToSvg({
        elements,
        appState: { exportBackground: false, exportWithDarkMode: false, viewBackgroundColor: "transparent" },
        files: null,
        exportPadding: 6,
        // The page already has Excalifont loaded; embedding it in every preview costs far more than the drawing.
        skipInliningFonts: true,
      });
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      cache.set(def.kind, svg.outerHTML);
    } catch (err) {
      console.warn("[sdb] palette preview failed", { kind: def.kind, err });
    }
    if (++done % BATCH === 0) {
      publish();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  publish();
}

export const previewStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    if (!building && cache.size < CATALOG.length) {
      building = true;
      void build().finally(() => {
        building = false;
      });
    }
    return () => void listeners.delete(listener);
  },
  version: () => version,
  get: (kind: string) => cache.get(kind),
};
