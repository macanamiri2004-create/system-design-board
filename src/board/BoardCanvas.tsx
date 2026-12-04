import {
  convertToExcalidrawElements,
  Excalidraw,
  exportToBlob,
  getCommonBounds,
  getSceneVersion,
  MainMenu,
  Sidebar,
  viewportCoordsToSceneCoords,
  WelcomeScreen,
} from "@excalidraw/excalidraw";
import type { FileId } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import { ArchiveRestore, Download, FileInput, ImageDown, Shapes } from "lucide-react";
import { downloadBlob, isBoardFile, pngFileName, pngScale } from "../io/boardFiles";
import { nanoid } from "nanoid";
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { fitWithin, sceneCenter, type Point } from "../lib/geometry";
import { readPref, writePref } from "../lib/prefs";
import { findComponent, type ComponentDef } from "../palette/catalog";
import { ComponentPalette } from "../palette/ComponentPalette";
import { mainId, toSkeleton } from "../palette/toSkeleton";
import { measureImage } from "../sketches/importSketch";
import { MAX_PLACED_SIDE } from "../sketches/sketchFile";
import { SketchShelf } from "../sketches/SketchShelf";
import { StorageError } from "../storage/errors";
import { getFiles } from "../storage/files";
import { buildTemplate } from "../templates/buildTemplate";
import { TemplateList } from "../templates/TemplateList";
import type { Template } from "../templates/templates";
import type { BoardId, ResolvedTheme, StoredFile } from "../types";
import { COMPONENT_MIME, insertSkeletons, SKETCH_MIME } from "./insert";
import { loadBoard } from "./loadBoard";
import type { StatusStore } from "./statusStore";
import { useAutosave, type SavedEvent } from "./useAutosave";

export type BoardCanvasHandle = {
  flush(): Promise<void>;
  api(): ExcalidrawImperativeAPI | null;
  /** Downloads the whole board as a PNG. */
  savePng(): void;
};

type Props = {
  boardId: BoardId;
  boardName: string;
  theme: ResolvedTheme;
  statusStore: StatusStore;
  /** Drawn into the board as it opens (used by "new board from template"). */
  initialTemplate?: Template;
  onSaved(event: SavedEvent): void;
  /** Opens a .excalidraw (or scene-embedded PNG/SVG) file as a new board; `file` is set for drops. */
  onImportBoard(file?: File): void;
  onDownloadBackup(): void;
  onRestoreBackup(): void;
};

const SIDEBAR = "sdb";
const DOCKED_KEY = "sdb.sidebarDocked";
const OPEN_KEY = "sdb.sidebarOpen";
const CASCADE_STEP = 28;
const TEMPLATE_MARGIN = 160;

const UI_OPTIONS: ExcalidrawProps["UIOptions"] = {
  canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false },
};

const renderTopRightUI = (isMobile: boolean) => (
  // Icon only on phones, where Excalidraw's tool strip needs the width.
  <Sidebar.Trigger name={SIDEBAR} tab="components" title="Components and templates" icon={<Shapes size={16} aria-hidden />}>
    {isMobile ? null : "Components"}
  </Sidebar.Trigger>
);

const rememberSidebar = (state: { name: string } | null) => writePref(OPEN_KEY, String(state?.name === SIDEBAR));

const isOurDrag = (types: readonly string[]) => types.includes(COMPONENT_MIME) || types.includes(SKETCH_MIME);

const BoardCanvasInner = forwardRef<BoardCanvasHandle, Props>(function BoardCanvas(
  { boardId, boardName, theme, statusStore, initialTemplate, onSaved, onImportBoard, onDownloadBackup, onRestoreBackup },
  ref,
) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [docked, setDocked] = useState(() => readPref(DOCKED_KEY) !== "false");
  const lastInsert = useRef<(Point & { step: number }) | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const autosave = useAutosave(boardId, onSaved, statusStore);
  const { markLoaded, setStatus } = autosave;

  // Created once per mount (the parent keys this component by board id).
  const [initialData] = useState(() =>
    loadBoard(boardId).then(
      (loaded) => {
        markLoaded(loaded.version, loaded.fileIds);
        const openSidebar = readPref(OPEN_KEY) !== "false" && window.innerWidth >= 1024;
        // markLoaded saw only the stored version, so a template added here counts as an edit and is saved.
        const stored = loaded.initialData.elements ?? [];
        const fromTemplate =
          initialTemplate && getSceneVersion(stored) === 0
            ? convertToExcalidrawElements(buildTemplate(initialTemplate, { x: 0, y: 0 }, nanoid(10)), {
                regenerateIds: false,
              })
            : [];
        return {
          ...loaded.initialData,
          ...(fromTemplate.length > 0 ? { elements: [...stored, ...fromTemplate], scrollToContent: true } : {}),
          appState: {
            ...loaded.initialData.appState,
            openSidebar: openSidebar ? { name: SIDEBAR, tab: "components" } : null,
          },
        };
      },
      (err: unknown) => {
        // Never mark as loaded: saving stays off so an empty editor can't overwrite the stored board.
        console.error("[sdb] loadBoard failed", { boardId, err });
        setStatus({ kind: "load-error", error: new StorageError("Couldn't load this board", "unavailable", { cause: err }) });
        return { elements: [] };
      },
    ),
  );

  /**
   * Center of the visible canvas, nudged diagonally when several things are added without moving the view.
   * An undocked sidebar floats over the canvas, so its width is left out.
   */
  const nextInsertPoint = useCallback((): Point | null => {
    if (!api) return null;
    const appState = api.getAppState();
    const overlay = appState.openSidebar && !docked ? wrapperRef.current?.querySelector(".sidebar") : null;
    const covered = overlay ? overlay.getBoundingClientRect().width : 0;
    const center = sceneCenter({ ...appState, width: Math.max(appState.width - covered, appState.width / 3) });
    const prev = lastInsert.current;
    const same = prev && Math.abs(prev.x - center.x) < 1 && Math.abs(prev.y - center.y) < 1;
    const step = same ? (prev.step + 1) % 6 : 0;
    lastInsert.current = { ...center, step };
    return { x: center.x + step * CASCADE_STEP, y: center.y + step * CASCADE_STEP };
  }, [api, docked]);

  const insertComponent = useCallback(
    (def: ComponentDef, at?: Point) => {
      const point = at ?? nextInsertPoint();
      if (!api || !point) return;
      insertSkeletons(api, toSkeleton(def, point, nanoid(10)));
    },
    [api, nextInsertPoint],
  );

  const insertSketch = useCallback(
    async (file: StoredFile, at?: Point) => {
      const point = at ?? nextInsertPoint();
      if (!api || !point) return;
      try {
        // Images pasted straight onto a canvas reach the shelf without a recorded size.
        const natural =
          file.width && file.height ? { width: file.width, height: file.height } : await measureImage(file.dataURL);
        const size = fitWithin(natural.width, natural.height, MAX_PLACED_SIDE);
        const instanceId = nanoid(10);
        // The file must be registered before the element that shows it, or it renders as a broken placeholder.
        api.addFiles([file]);
        insertSkeletons(api, [
          {
            type: "image",
            id: mainId(instanceId),
            fileId: file.id as FileId,
            status: "saved",
            x: point.x - size.width / 2,
            y: point.y - size.height / 2,
            width: size.width,
            height: size.height,
            customData: { sdb: { kind: "sketch", instanceId } },
          },
        ]);
      } catch (err) {
        console.error("[sdb] insertSketch failed", { fileId: file.id, err });
        api.setToast({ message: "Couldn't place that sketch.", closable: true, duration: 4000 });
      }
    },
    [api, nextInsertPoint],
  );

  /** Brings a whole diagram into the part of the canvas the sidebar and toolbars leave free. Never zooms past 100%. */
  const fitView = useCallback(
    (elements: Parameters<ExcalidrawImperativeAPI["scrollToContent"]>[0], justInserted: boolean) => {
      if (!api) return;
      const sidebar = wrapperRef.current?.querySelector(".sidebar")?.getBoundingClientRect().width ?? 0;
      const right = sidebar < api.getAppState().width / 2 ? sidebar : 0;
      // Inserted elements arrive selected, which opens the properties panel on the left of wider canvases.
      const left = justInserted && api.getAppState().width >= 900 ? 232 : 24;
      api.scrollToContent(elements, {
        fitToContent: true,
        canvasOffsets: { top: 72, bottom: 56, left, right: right + 24 },
        ...(justInserted ? { animate: true, duration: 300 } : {}),
      });
    },
    [api],
  );

  // A board opened from a template starts with the whole diagram in view, once the editor has it.
  // Held in a ref: the first save clears initialTemplate, which can happen before a slow frame runs,
  // and that must not cancel the fit.
  const needsFit = useRef(Boolean(initialTemplate));
  useEffect(() => {
    if (!api || !needsFit.current) return;
    const stop = api.onChange((elements) => {
      if (elements.length === 0) return;
      stop();
      needsFit.current = false;
      requestAnimationFrame(() => fitView(api.getSceneElements(), false));
    });
    return stop;
  }, [api, fitView]);

  /**
   * One-click PNG of everything on the board, matching the current theme. The scene is embedded in the file,
   * so the PNG can be imported again as an editable board.
   */
  const savePng = useCallback(async () => {
    if (!api) return;
    const elements = api.getSceneElements();
    if (elements.length === 0) {
      api.setToast({ message: "Nothing to save yet. Draw something first.", closable: true, duration: 4000 });
      return;
    }
    try {
      const blob = await exportToBlob({
        elements,
        files: api.getFiles(),
        appState: {
          ...api.getAppState(),
          exportBackground: true,
          exportEmbedScene: true,
          exportWithDarkMode: theme === "dark",
        },
        mimeType: "image/png",
        exportPadding: 24,
        getDimensions: (width: number, height: number) => {
          const scale = pngScale(width, height);
          return { width: width * scale, height: height * scale, scale };
        },
      });
      downloadBlob(blob, pngFileName(boardName));
    } catch (err) {
      console.error("[sdb] savePng failed", { boardId, err });
      api.setToast({ message: "Couldn't save that PNG.", closable: true, duration: 6000 });
    }
  }, [api, boardId, boardName, theme]);

  const savePngRef = useRef(savePng);
  useEffect(() => {
    savePngRef.current = savePng;
  }, [savePng]);
  // Stable, so renaming a board or switching theme doesn't rebuild the editor's menu.
  const onSavePng = useCallback(() => void savePngRef.current(), []);

  useImperativeHandle(ref, () => ({ flush: autosave.flush, api: () => api, savePng: onSavePng }), [
    autosave.flush,
    api,
    onSavePng,
  ]);

  /** Adds a ready-made diagram: at the center of an empty board, otherwise to the right of what's there. */
  const insertTemplate = useCallback(
    (template: Template) => {
      const center = nextInsertPoint();
      if (!api || !center) return;
      const instanceId = nanoid(10);
      let skeletons = buildTemplate(template, center, instanceId);
      const existing = api.getSceneElements();
      if (existing.length > 0) {
        const [, minY, maxX, maxY] = getCommonBounds(existing);
        const [minX, , right] = getCommonBounds(convertToExcalidrawElements(skeletons, { regenerateIds: false }));
        const beside = { x: maxX + TEMPLATE_MARGIN + (right - minX) / 2, y: (minY + maxY) / 2 };
        skeletons = buildTemplate(template, beside, instanceId);
      }
      const created = insertSkeletons(api, skeletons);
      fitView(created, true);
    },
    [api, fitView, nextInsertPoint],
  );

  const insertAtCenter = useCallback((def: ComponentDef) => insertComponent(def), [insertComponent]);
  const insertSketchAtCenter = useCallback((file: StoredFile) => void insertSketch(file), [insertSketch]);

  const onDock = useCallback((next: boolean) => {
    setDocked(next);
    writePref(DOCKED_KEY, String(next));
  }, []);

  // Excalidraw re-renders the whole editor whenever its children change identity, so keep them stable.
  const children = useMemo(
    () => (
      <>
        <WelcomeScreen>
          <WelcomeScreen.Hints.MenuHint />
          <WelcomeScreen.Hints.ToolbarHint />
          <WelcomeScreen.Center>
            <WelcomeScreen.Center.Heading>
              Drag a component, pick a template, or drop a photo of a paper sketch.
            </WelcomeScreen.Center.Heading>
          </WelcomeScreen.Center>
        </WelcomeScreen>
        <MainMenu>
          <MainMenu.Item icon={<ImageDown size={16} aria-hidden />} onSelect={onSavePng}>
            Save as PNG
          </MainMenu.Item>
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.Export />
          <MainMenu.Item icon={<FileInput size={16} aria-hidden />} onSelect={() => onImportBoard()}>
            Import .excalidraw as new board
          </MainMenu.Item>
          <MainMenu.Separator />
          <MainMenu.Item icon={<Download size={16} aria-hidden />} onSelect={onDownloadBackup}>
            Download backup
          </MainMenu.Item>
          <MainMenu.Item icon={<ArchiveRestore size={16} aria-hidden />} onSelect={onRestoreBackup}>
            Restore from backup
          </MainMenu.Item>
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
        <Sidebar name={SIDEBAR} className="sdb-sidebar" docked={docked} onDock={onDock} onStateChange={rememberSidebar}>
          {/* Same structure as Excalidraw's DefaultSidebar: tab triggers live in the header, above the panels. */}
          <Sidebar.Tabs>
            <Sidebar.Header>
              <Sidebar.TabTriggers>
                <Sidebar.TabTrigger tab="components">Components</Sidebar.TabTrigger>
                <Sidebar.TabTrigger tab="templates">Templates</Sidebar.TabTrigger>
                <Sidebar.TabTrigger tab="sketches">Sketches</Sidebar.TabTrigger>
              </Sidebar.TabTriggers>
            </Sidebar.Header>
            <Sidebar.Tab tab="components">
              <ComponentPalette onInsert={insertAtCenter} />
            </Sidebar.Tab>
            <Sidebar.Tab tab="templates">
              <div className="template-tab">
                <TemplateList onPick={insertTemplate} />
              </div>
            </Sidebar.Tab>
            <Sidebar.Tab tab="sketches">
              <SketchShelf onInsert={insertSketchAtCenter} />
            </Sidebar.Tab>
          </Sidebar.Tabs>
        </Sidebar>
      </>
    ),
    [docked, onDock, onSavePng, insertAtCenter, insertTemplate, insertSketchAtCenter, onImportBoard, onDownloadBackup, onRestoreBackup],
  );

  const onDragOverCapture = (e: DragEvent<HTMLDivElement>) => {
    if (!isOurDrag(e.dataTransfer.types)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  };

  const onDropCapture = (e: DragEvent<HTMLDivElement>) => {
    // Excalidraw would load a dropped .excalidraw file over the current board; open it as a new board instead.
    const boardFile = [...e.dataTransfer.files].find(isBoardFile);
    if (boardFile) {
      e.preventDefault();
      e.stopPropagation();
      onImportBoard(boardFile);
      return;
    }
    if (!isOurDrag(e.dataTransfer.types)) return;
    e.preventDefault();
    e.stopPropagation();
    // Dropped back onto the sidebar: treat as cancelled.
    if (!api || (e.target as HTMLElement).closest(".sidebar")) return;
    const point = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, api.getAppState());
    const def = findComponent(e.dataTransfer.getData(COMPONENT_MIME));
    if (def) insertComponent(def, point);
    const sketchId = e.dataTransfer.getData(SKETCH_MIME);
    if (sketchId) {
      getFiles([sketchId]).then(
        (files) => {
          const file = files[sketchId];
          if (file) void insertSketch(file, point);
        },
        (err: unknown) => console.error("[sdb] getFiles failed", { sketchId, err }),
      );
    }
  };

  return (
    <div
      ref={wrapperRef}
      className="board-canvas"
      onDragOverCapture={onDragOverCapture}
      onDropCapture={onDropCapture}
    >
      <Excalidraw
        excalidrawAPI={setApi}
        initialData={initialData}
        onChange={autosave.onChange}
        theme={theme}
        name={boardName}
        UIOptions={UI_OPTIONS}
        renderTopRightUI={renderTopRightUI}
      >
        {children}
      </Excalidraw>
    </div>
  );
});

export const BoardCanvas = memo(BoardCanvasInner);
