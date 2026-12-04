import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { ExcalidrawLinearElement } from "@excalidraw/excalidraw/element/types";
import type { Point } from "../lib/geometry";
import { findComponent, type ComponentDef } from "../palette/catalog";
import { EXCALIFONT, mainId, toSkeleton } from "../palette/toSkeleton";
import type { Template } from "./templates";

export const COL_WIDTH = 340;
export const ROW_HEIGHT = 220;
const ARROW_GAP = 8;

export type Placed = { def: ComponentDef; center: Point };

/** Node positions with the whole diagram centered on `center`. */
export function layoutTemplate(template: Template, center: Point): Map<string, Placed> {
  const cols = template.nodes.map((node) => node.col);
  const rows = template.nodes.map((node) => node.row);
  const midCol = (Math.min(...cols) + Math.max(...cols)) / 2;
  const midRow = (Math.min(...rows) + Math.max(...rows)) / 2;
  return new Map(
    template.nodes.map((node) => {
      const def = findComponent(node.kind);
      if (!def) throw new Error(`[sdb] template ${template.id} uses unknown component ${node.kind}`);
      return [
        node.id,
        {
          def: node.label ? { ...def, label: node.label } : def,
          center: {
            x: center.x + (node.col - midCol) * COL_WIDTH,
            y: center.y + (node.row - midRow) * ROW_HEIGHT,
          },
        },
      ];
    }),
  );
}

/** Where the line from a box's center toward `toward` leaves the box, pushed out by a small gap. */
export function edgePoint({ def, center }: Placed, toward: Point): Point {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return center;
  const scale = Math.min(dx ? def.w / 2 / Math.abs(dx) : Infinity, dy ? def.h / 2 / Math.abs(dy) : Infinity);
  const out = scale + ARROW_GAP / length;
  return { x: center.x + dx * out, y: center.y + dy * out };
}

/** Skeletons for a whole template: grouped components joined by arrows bound to them. */
export function buildTemplate(template: Template, center: Point, instanceId: string): ExcalidrawElementSkeleton[] {
  const placed = layoutTemplate(template, center);
  const nodeId = (id: string) => `${instanceId}-${id}`;

  const shapes = template.nodes.flatMap((node) => {
    const { def, center: at } = placed.get(node.id)!;
    return toSkeleton(def, at, nodeId(node.id));
  });

  const arrows = template.edges.map(([from, to, label], i): ExcalidrawElementSkeleton => {
    const a = placed.get(from);
    const b = placed.get(to);
    if (!a || !b) throw new Error(`[sdb] template ${template.id} has an edge to a missing node: ${from} to ${to}`);
    const start = edgePoint(a, b.center);
    const end = edgePoint(b, a.center);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    return {
      type: "arrow",
      id: `${instanceId}-edge-${i}`,
      x: start.x,
      y: start.y,
      width: Math.abs(dx),
      height: Math.abs(dy),
      points: [
        [0, 0],
        [dx, dy],
      ] as unknown as ExcalidrawLinearElement["points"],
      strokeColor: "#1e1e1e",
      strokeWidth: 2,
      roughness: 1,
      start: { id: mainId(nodeId(from)) },
      end: { id: mainId(nodeId(to)) },
      ...(label ? { label: { text: label, fontSize: 16, fontFamily: EXCALIFONT } } : {}),
    };
  });

  return [...shapes, ...arrows];
}
