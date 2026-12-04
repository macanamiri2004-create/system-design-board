import { exportToBlob, getDataURL, getNonDeletedElements, getSceneVersion } from "@excalidraw/excalidraw";
import type { ExcalidrawProps } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useRef } from "react";
import { saveScene, saveThumbnail, saveViewport } from "../storage/boards";
import { toStorageError } from "../storage/errors";
import { emitUsageChange, putFiles } from "../storage/files";
import type { BoardId, BoardMeta, SaveStatus, StoredFile, Viewport } from "../types";
import { imageUsageKey, settingsKey, toSceneData } from "./sceneData";
import type { StatusStore } from "./statusStore";

const SCENE_DEBOUNCE_MS = 400;
const VIEWPORT_DEBOUNCE_MS = 1000;
const THUMBNAIL_INTERVAL_MS = 8000;
const RETRY_MS = 5000;

type OnChange = NonNullable<ExcalidrawProps["onChange"]>;
type Snapshot = { elements: Parameters<OnChange>[0]; appState: Parameters<OnChange>[1]; files: Parameters<OnChange>[2] };

export type SavedEvent = { kind: "scene"; meta: BoardMeta } | { kind: "thumbnail"; boardId: BoardId };

/** Rendering a thumbnail can wait until the main thread has nothing better to do. */
const whenIdle = (run: () => void) =>
  typeof window.requestIdleCallback === "function"
    ? void window.requestIdleCallback(run, { timeout: 2000 })
    : void setTimeout(run, 0);

/**
 * Persists an Excalidraw board as it changes: content after a 400ms pause, viewport after 1s,
 * new image files immediately, and a small thumbnail at most every 8s (the last edit always gets one).
 */
export function useAutosave(boardId: BoardId, onSaved: (event: SavedEvent) => void, statusStore: StatusStore) {
  const latest = useRef<Snapshot | null>(null);
  const loaded = useRef(false);
  const mounted = useRef(true);
  const lastVersion = useRef<number | null>(null);
  const lastSettings = useRef<string | null>(null);
  const lastUsage = useRef<string | null>(null);
  const dirty = useRef(false);
  const sceneTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const viewportTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const thumbTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingThumb = useRef<Snapshot | null>(null);
  const lastViewportKey = useRef("");
  const pendingViewport = useRef<Viewport | null>(null);
  const persistedFileIds = useRef(new Set<string>());
  const lastThumbnailAt = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const retrySave = useRef<() => Promise<void>>(() => Promise.resolve());
  const onSavedRef = useRef(onSaved);

  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);

  /** A board that has been switched away from must not overwrite the next board's status. */
  const setStatus = useCallback(
    (status: SaveStatus) => {
      if (mounted.current) statusStore.set(status);
    },
    [statusStore],
  );

  const report = useCallback(
    (err: unknown, what: string) => {
      console.error(`[sdb] ${what} failed`, { boardId, err });
      setStatus({ kind: "error", error: toStorageError(err) });
    },
    [boardId, setStatus],
  );

  const writeThumbnail = useCallback(async () => {
    clearTimeout(thumbTimer.current);
    thumbTimer.current = undefined;
    const snapshot = pendingThumb.current;
    if (!snapshot) return;
    pendingThumb.current = null;
    lastThumbnailAt.current = Date.now();
    try {
      const visible = getNonDeletedElements(snapshot.elements);
      let dataURL = "";
      if (visible.length > 0) {
        const blob = await exportToBlob({
          elements: visible,
          appState: { ...snapshot.appState, exportBackground: true, exportWithDarkMode: false },
          files: snapshot.files,
          mimeType: "image/webp",
          quality: 0.8,
          maxWidthOrHeight: 320,
        });
        dataURL = await getDataURL(blob);
      }
      await saveThumbnail(boardId, dataURL);
      onSavedRef.current({ kind: "thumbnail", boardId });
    } catch (err) {
      // A missing thumbnail is cosmetic: log it, don't flag the board as unsaved.
      console.warn("[sdb] thumbnail failed", { boardId, err });
    }
  }, [boardId]);

  const scheduleThumbnail = useCallback(
    (snapshot: Snapshot) => {
      pendingThumb.current = snapshot;
      if (thumbTimer.current !== undefined) return;
      const wait = Math.max(0, lastThumbnailAt.current + THUMBNAIL_INTERVAL_MS - Date.now());
      thumbTimer.current = setTimeout(() => whenIdle(() => void writeThumbnail()), wait);
    },
    [writeThumbnail],
  );

  const saveSceneNow = useCallback(async () => {
    const snapshot = latest.current;
    if (!dirty.current || !snapshot) return;
    dirty.current = false;
    setStatus({ kind: "saving" });
    try {
      const meta = await saveScene(boardId, toSceneData(snapshot.elements, snapshot.appState));
      setStatus({ kind: "saved", at: Date.now() });
      if (!meta) return; // deleted while saving
      onSavedRef.current({ kind: "scene", meta });
      const usage = imageUsageKey(snapshot.elements);
      if (usage !== lastUsage.current) {
        lastUsage.current = usage;
        emitUsageChange();
      }
      scheduleThumbnail(snapshot);
    } catch (err) {
      dirty.current = true;
      report(err, "saveScene");
      clearTimeout(sceneTimer.current);
      sceneTimer.current = setTimeout(() => {
        queue.current = queue.current.then(() => retrySave.current());
      }, RETRY_MS);
    }
  }, [boardId, report, scheduleThumbnail, setStatus]);

  useEffect(() => {
    retrySave.current = saveSceneNow;
  }, [saveSceneNow]);

  const saveViewportNow = useCallback(async () => {
    const viewport = pendingViewport.current;
    if (!viewport) return;
    pendingViewport.current = null;
    try {
      await saveViewport(boardId, viewport);
    } catch (err) {
      report(err, "saveViewport");
    }
  }, [boardId, report]);

  /** Runs any pending work now. Saves are queued, so they never overlap or land out of order. */
  const flush = useCallback((): Promise<void> => {
    clearTimeout(sceneTimer.current);
    clearTimeout(viewportTimer.current);
    queue.current = queue.current.then(saveViewportNow).then(saveSceneNow);
    return queue.current;
  }, [saveSceneNow, saveViewportNow]);

  /** Call once the stored scene is in the editor, so loading doesn't count as an edit. */
  const markLoaded = useCallback((version: number, fileIds: readonly string[]) => {
    lastVersion.current = version;
    for (const id of fileIds) persistedFileIds.current.add(id);
    loaded.current = true;
  }, []);

  const onChange = useCallback<OnChange>(
    (elements, appState, files) => {
      if (!loaded.current) return;
      latest.current = { elements, appState, files };

      // The first change after loading only records where things stand.
      const settings = settingsKey(appState);
      if (lastSettings.current === null) {
        lastSettings.current = settings;
        lastUsage.current = imageUsageKey(elements);
      }

      const version = getSceneVersion(elements);
      if (version !== lastVersion.current || settings !== lastSettings.current) {
        lastVersion.current = version;
        lastSettings.current = settings;
        dirty.current = true;
        clearTimeout(sceneTimer.current);
        sceneTimer.current = setTimeout(() => {
          queue.current = queue.current.then(saveSceneNow);
        }, SCENE_DEBOUNCE_MS);
      }

      for (const id in files) {
        if (persistedFileIds.current.has(id)) continue;
        persistedFileIds.current.add(id);
        putFiles([files[id] as StoredFile]).catch((err) => {
          persistedFileIds.current.delete(id);
          report(err, "putFiles");
        });
      }

      const key = `${appState.scrollX}|${appState.scrollY}|${appState.zoom.value}`;
      if (key !== lastViewportKey.current) {
        lastViewportKey.current = key;
        pendingViewport.current = { scrollX: appState.scrollX, scrollY: appState.scrollY, zoom: appState.zoom.value };
        clearTimeout(viewportTimer.current);
        viewportTimer.current = setTimeout(() => {
          queue.current = queue.current.then(saveViewportNow);
        }, VIEWPORT_DEBOUNCE_MS);
      }
    },
    [report, saveSceneNow, saveViewportNow],
  );

  // Flush when the tab is hidden or closed, and when this board unmounts (switching boards).
  useEffect(() => {
    mounted.current = true;
    statusStore.set({ kind: "idle" });
    const onHidden = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    const onPageHide = () => void flush();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
      mounted.current = false;
      void flush().then(writeThumbnail);
    };
  }, [flush, statusStore, writeThumbnail]);

  return { onChange, flush, markLoaded, setStatus };
}
