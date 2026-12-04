import { describe, expect, it } from "vitest";
import { CATALOG, findComponent, searchComponents, TIER_ORDER } from "../palette/catalog";
import { mainId } from "../palette/toSkeleton";
import { buildTemplate, edgePoint, layoutTemplate, type Placed } from "./buildTemplate";
import { findTemplate, TEMPLATES } from "./templates";

type Part = { type: string; id?: string; x: number; y: number; start?: { id: string }; end?: { id: string } };
type Point = { x: number; y: number };

const build = (id: string) =>
  buildTemplate(findTemplate(id)!, { x: 0, y: 0 }, "t") as unknown as (Part & Record<string, unknown>)[];

/** Does the segment pass through the box? (Liang–Barsky clipping, with the box shrunk by a pixel.) */
function crosses(a: Point, b: Point, { def, center }: Placed): boolean {
  let enter = 0;
  let leave = 1;
  for (const [start, delta, mid, half] of [
    [a.x, b.x - a.x, center.x, def.w / 2 - 1],
    [a.y, b.y - a.y, center.y, def.h / 2 - 1],
  ] as const) {
    if (delta === 0) {
      if (Math.abs(start - mid) > half) return false;
      continue;
    }
    const t1 = (mid - half - start) / delta;
    const t2 = (mid + half - start) / delta;
    enter = Math.max(enter, Math.min(t1, t2));
    leave = Math.min(leave, Math.max(t1, t2));
    if (enter > leave) return false;
  }
  return true;
}

describe("catalog", () => {
  it("has unique kinds, each in a listed tier", () => {
    expect(new Set(CATALOG.map((d) => d.kind)).size).toBe(CATALOG.length);
    expect(CATALOG.every((d) => TIER_ORDER.includes(d.tier))).toBe(true);
  });

  it("searches by name and tier", () => {
    expect(searchComponents("  VECTOR ").map((d) => d.kind)).toEqual(["vector-db"]);
    expect(searchComponents("operations").every((d) => d.tier === "ops")).toBe(true);
    expect(searchComponents("")).toBe(CATALOG);
    expect(searchComponents("zzzz")).toEqual([]);
  });
});

describe.each(TEMPLATES.map((t) => [t.id, t] as const))("template %s", (id, template) => {
  const placed = layoutTemplate(template, { x: 0, y: 0 });

  it("uses known components and connects only its own nodes", () => {
    const ids = new Set(template.nodes.map((node) => node.id));
    expect(ids.size).toBe(template.nodes.length);
    expect(template.nodes.every((node) => findComponent(node.kind))).toBe(true);
    for (const [from, to] of template.edges) {
      expect(ids.has(from) && ids.has(to)).toBe(true);
      expect(from).not.toBe(to);
    }
  });

  it("never stacks two nodes or draws an arrow through a third one", () => {
    expect(new Set(template.nodes.map((node) => `${node.col},${node.row}`)).size).toBe(template.nodes.length);
    for (const [from, to] of template.edges) {
      const a = placed.get(from)!;
      const b = placed.get(to)!;
      const blocked = template.nodes
        .filter((node) => node.id !== from && node.id !== to)
        .filter((node) => crosses(edgePoint(a, b.center), edgePoint(b, a.center), placed.get(node.id)!))
        .map((node) => node.id);
      expect(blocked, `${from} to ${to}`).toEqual([]);
    }
  });

  it("builds unique elements with every arrow bound at both ends", () => {
    const parts = build(id);
    const ids = parts.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const arrows = parts.filter((p) => p.type === "arrow");
    expect(arrows).toHaveLength(template.edges.length);
    for (const arrow of arrows) {
      expect(ids).toContain(arrow.start!.id);
      expect(ids).toContain(arrow.end!.id);
    }
  });
});

describe("buildTemplate", () => {
  it("applies label overrides and binds to each component's main element", () => {
    const parts = build("three-tier");
    expect(parts.find((p) => p.id === mainId("t-api"))!.label).toMatchObject({ text: "App server" });
    expect(parts.find((p) => p.type === "arrow")).toMatchObject({
      start: { id: mainId("t-client") },
      end: { id: mainId("t-cdn") },
    });
  });

  it("centers the grid on the given point", () => {
    const centers = [...layoutTemplate(findTemplate("three-tier")!, { x: 100, y: 50 }).values()].map((p) => p.center);
    const mid = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
    expect(mid(centers.map((c) => c.x))).toBeCloseTo(100);
    expect(mid(centers.map((c) => c.y))).toBeCloseTo(50);
  });

  it("starts and ends arrows just outside the boxes", () => {
    const box = { def: findComponent("service")!, center: { x: 0, y: 0 } };
    expect(edgePoint(box, { x: 500, y: 0 })).toEqual({ x: box.def.w / 2 + 8, y: 0 });
  });
});
