import { describe, expect, it } from "vitest";
import { MAX_PNG_SIDE, pngFileName, pngScale } from "./boardFiles";

describe("pngFileName", () => {
  it.each([
    ["Chat system", "Chat system.png"],
    ['CI/CD: "v2" <draft>?', "CI CD v2 draft.png"],
    ["  ..notes..  ", "notes.png"],
    ["///", "board.png"],
    ["طراحی سیستم", "طراحی سیستم.png"],
  ])("turns %j into %j", (name, expected) => {
    expect(pngFileName(name)).toBe(expected);
  });
});

describe("pngScale", () => {
  it("doubles ordinary boards", () => {
    expect(pngScale(1200, 800)).toBe(2);
    expect(pngScale(0, 0)).toBe(2);
  });

  it("keeps very large boards within what a browser can encode", () => {
    expect(20000 * pngScale(20000, 500)).toBeCloseTo(MAX_PNG_SIDE);
  });
});
