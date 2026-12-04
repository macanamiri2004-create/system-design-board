import { describe, expect, it } from "vitest";
import { imageUsageKey, settingsKey, toSceneData } from "./sceneData";
import { createStatusStore } from "./statusStore";

const element = (id: string, type = "rectangle", extra: object = {}) => ({ id, type, isDeleted: false, ...extra });

describe("toSceneData", () => {
  it("drops deleted elements and in-progress line points, and keeps only canvas settings", () => {
    const appState = { viewBackgroundColor: "#fff", gridModeEnabled: true, gridSize: 20, gridStep: 5, zoom: 2 };
    const data = toSceneData(
      [element("a"), element("b", "rectangle", { isDeleted: true }), element("c", "arrow", { lastCommittedPoint: [1, 1] })],
      appState,
    );
    expect(data.elements?.map((el) => el.id)).toEqual(["a", "c"]);
    expect(data.elements?.[1]).toMatchObject({ lastCommittedPoint: null });
    expect(data.appState).toEqual({ viewBackgroundColor: "#fff", gridModeEnabled: true, gridSize: 20, gridStep: 5 });
    expect(data).toMatchObject({ type: "excalidraw", version: 2 });
  });
});

describe("change keys", () => {
  it("notices a background or grid change", () => {
    expect(settingsKey({ viewBackgroundColor: "#fff" })).not.toBe(settingsKey({ viewBackgroundColor: "#000" }));
    expect(settingsKey({ gridModeEnabled: false })).not.toBe(settingsKey({ gridModeEnabled: true }));
  });

  it("tracks which images are on the board, not how they are arranged", () => {
    const one = [element("1", "image", { fileId: "f1" }), element("2", "image", { fileId: "f2" })];
    expect(imageUsageKey(one)).toBe(imageUsageKey([one[1]!, one[0]!, element("3", "image", { fileId: "f1" })]));
    expect(imageUsageKey([one[0]!])).not.toBe(imageUsageKey(one));
    expect(imageUsageKey([element("1", "image", { fileId: "f1", isDeleted: true })])).toBe("");
  });
});

describe("createStatusStore", () => {
  it("notifies subscribers until they leave", () => {
    const store = createStatusStore();
    let calls = 0;
    const leave = store.subscribe(() => calls++);
    store.set({ kind: "idle" });
    expect(calls).toBe(0);
    store.set({ kind: "saving" });
    expect(store.get()).toEqual({ kind: "saving" });
    leave();
    store.set({ kind: "saved", at: 1 });
    expect(calls).toBe(1);
  });
});
