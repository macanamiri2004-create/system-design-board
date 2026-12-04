import { delMany, get, getMany, promisifyRequest, setMany } from "idb-keyval";
import { nanoid } from "nanoid";
import { nextBoardName } from "../lib/naming";
import type { BoardId, BoardMeta, StoredScene, Viewport } from "../types";
import { boardsStore } from "./db";
import { guard } from "./errors";

const metaKey = (id: BoardId) => `meta:${id}`;
const sceneKey = (id: BoardId) => `scene:${id}`;
const thumbKey = (id: BoardId) => `thumb:${id}`;
// Scroll and zoom live apart from the scene, so panning never rewrites the drawing.
// Boards saved by earlier versions keep theirs inside the scene until the next pan.
const viewKey = (id: BoardId) => `view:${id}`;

const range = (prefix: string) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);

const withViewport = (scene: StoredScene, viewport: Viewport | undefined): StoredScene =>
  viewport ? { ...scene, viewport } : scene;

/** Runs `write` only if the board still exists, in the same transaction, so a deleted board stays deleted. */
function writeIfBoardExists(id: BoardId, write: (store: IDBObjectStore, meta: BoardMeta) => void): Promise<void> {
  return boardsStore()("readwrite", (store) => {
    const request = store.get(metaKey(id));
    request.onsuccess = () => {
      const meta = request.result as BoardMeta | undefined;
      if (meta) write(store, meta);
    };
    return promisifyRequest(store.transaction);
  });
}

// Strictly increasing timestamps, so boards created in the same millisecond still sort deterministically.
let lastStamp = 0;
function stamp(): number {
  const t = Date.now();
  lastStamp = t > lastStamp ? t : lastStamp + 1;
  return lastStamp;
}

/** All boards, most recently updated first. */
export function listBoards(): Promise<BoardMeta[]> {
  return guard(async () => {
    const metas = await boardsStore()("readonly", (store) =>
      promisifyRequest<BoardMeta[]>(store.getAll(range("meta:"))),
    );
    return metas.sort((a, b) => b.updatedAt - a.updatedAt);
  });
}

export function getBoard(id: BoardId): Promise<BoardMeta | undefined> {
  return guard(() => get<BoardMeta>(metaKey(id), boardsStore()));
}

export function createBoard(opts: { name?: string; scene?: StoredScene } = {}): Promise<BoardMeta> {
  return guard(async () => {
    const name = opts.name?.trim() || nextBoardName((await listBoards()).map((m) => m.name), new Date());
    const t = stamp();
    const meta: BoardMeta = { id: nanoid(), name, createdAt: t, updatedAt: t };
    await setMany(
      [
        [metaKey(meta.id), meta],
        [sceneKey(meta.id), opts.scene ?? { data: null }],
      ],
      boardsStore(),
    );
    return meta;
  });
}

/** Writes a board exactly as given (used by backup restore). Overwrites any board with the same id. */
export function putBoard(meta: BoardMeta, scene: StoredScene): Promise<void> {
  return guard(() =>
    setMany(
      [
        [metaKey(meta.id), meta],
        [sceneKey(meta.id), scene],
      ],
      boardsStore(),
    ),
  );
}

export function loadScene(id: BoardId): Promise<StoredScene | undefined> {
  return guard(async () => {
    const [scene, viewport] = await getMany<unknown>([sceneKey(id), viewKey(id)], boardsStore());
    if (!scene) return undefined;
    return withViewport(scene as StoredScene, viewport as Viewport | undefined);
  });
}

/** Every stored scene, keyed by board id. */
export function loadAllScenes(): Promise<Map<BoardId, StoredScene>> {
  return guard(() =>
    boardsStore()("readonly", async (store) => {
      const [sceneKeys, scenes, viewKeys, views] = await Promise.all([
        promisifyRequest(store.getAllKeys(range("scene:"))),
        promisifyRequest<StoredScene[]>(store.getAll(range("scene:"))),
        promisifyRequest(store.getAllKeys(range("view:"))),
        promisifyRequest<Viewport[]>(store.getAll(range("view:"))),
      ]);
      const viewports = new Map(viewKeys.map((key, i) => [String(key).slice("view:".length), views[i]]));
      return new Map(
        sceneKeys.map((key, i) => {
          const id = String(key).slice("scene:".length);
          return [id, withViewport(scenes[i]!, viewports.get(id))] as const;
        }),
      );
    }),
  );
}

/** Saves drawing content and bumps updatedAt. Returns the new meta, or undefined if the board is gone. */
export function saveScene(id: BoardId, data: StoredScene["data"]): Promise<BoardMeta | undefined> {
  return guard(async () => {
    let saved: BoardMeta | undefined;
    await writeIfBoardExists(id, (store, meta) => {
      saved = { ...meta, updatedAt: stamp() };
      store.put({ data } satisfies StoredScene, sceneKey(id));
      store.put(saved, metaKey(id));
    });
    return saved;
  });
}

/** Saves scroll and zoom only. Doesn't count as an edit, so updatedAt is unchanged. */
export function saveViewport(id: BoardId, viewport: Viewport): Promise<void> {
  return guard(() => writeIfBoardExists(id, (store) => void store.put(viewport, viewKey(id))));
}

export function renameBoard(id: BoardId, name: string): Promise<BoardMeta | undefined> {
  return guard(async () => {
    const store = boardsStore();
    const meta = await get<BoardMeta>(metaKey(id), store);
    const trimmed = name.trim();
    if (!meta || !trimmed || trimmed === meta.name) return meta;
    const next = { ...meta, name: trimmed };
    await setMany([[metaKey(id), next]], store);
    return next;
  });
}

export function duplicateBoard(id: BoardId): Promise<BoardMeta | undefined> {
  return guard(async () => {
    const store = boardsStore();
    const [meta, thumb] = await getMany<unknown>([metaKey(id), thumbKey(id)], store);
    if (!meta) return undefined;
    const scene = await loadScene(id);
    const copy = await createBoard({
      name: `${(meta as BoardMeta).name} copy`,
      scene: scene ?? { data: null },
    });
    if (typeof thumb === "string") await setMany([[thumbKey(copy.id), thumb]], store);
    return copy;
  });
}

export function deleteBoard(id: BoardId): Promise<void> {
  return guard(() => delMany([metaKey(id), sceneKey(id), thumbKey(id), viewKey(id)], boardsStore()));
}

/** An empty string clears the thumbnail. */
export function saveThumbnail(id: BoardId, dataURL: string): Promise<void> {
  return guard(() => writeIfBoardExists(id, (store) => void store.put(dataURL, thumbKey(id))));
}

export function getThumbnails(ids: readonly BoardId[]): Promise<Record<BoardId, string>> {
  return guard(async () => {
    const thumbs = await getMany<string | undefined>(ids.map(thumbKey), boardsStore());
    const out: Record<BoardId, string> = {};
    ids.forEach((id, i) => {
      const t = thumbs[i];
      if (t) out[id] = t;
    });
    return out;
  });
}
