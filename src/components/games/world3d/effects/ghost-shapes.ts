import type { BufferGeometry } from "three";
import { createDice, MeshWriter, PART_MIDDLE } from "../mesh-writer";
import { drawBarrel } from "../prop-parts";

type Point = [side: number, up: number, ahead: number];
type Tint = [number, number, number];

/// Номер форми в шейдері = місце в цьому списку.
export const GHOST_FORMS = ["hand", "barrel", "daggers"] as const;
export type GhostForm = (typeof GHOST_FORMS)[number];

const DRAWS: Record<GhostForm, (writer: MeshWriter) => void> = { hand: drawHand, barrel: (writer) => drawBarrel(writer, createDice(7)), daggers: drawDagger };

/// Усі форми в одній сітці: копія показує лише свою.
export function shapeGhosts(): BufferGeometry {
  const writer = new MeshWriter();
  GHOST_FORMS.forEach((form, index) => {
    writer.part = PART_MIDDLE + index;
    DRAWS[form](writer);
  });
  return writer.build();
}

/// Долоня донизу від пальців, великий палець збоку; довжина кисті — 1.
function drawHand(writer: MeshWriter) {
  writer.use({ layer: "timber" });
  writer.lathe([[0.001, -0.5], [0.13, -0.49], [0.17, -0.42], [0.17, -0.34], [0.21, -0.24], [0.25, -0.1], [0.255, 0.02], [0.22, 0.09], [0.12, 0.13], [0.001, 0.14]], 18, { squash: 0.42 });
  for (const [side, length, up] of [[-0.185, 0.33, 0.03], [-0.063, 0.41, 0.07], [0.063, 0.38, 0.07], [0.185, 0.28, 0.03]]) drawFinger(writer, [side, up, 0], [side * 1.5, up + length, 0.1], 0.06, 0.06);
  drawFinger(writer, [-0.17, -0.26, 0.02], [-0.44, 0.06, 0.12], 0.075, -0.03);
}

/// Палець ледь зігнутий: середина відходить від прямої на bow.
function drawFinger(writer: MeshWriter, from: Point, to: Point, thick: number, bow: number) {
  const place = (share: number): Point => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share * share - bow * Math.sin(share * Math.PI) * 0.4];
  writer.tube([0, 0.25, 0.45, 0.65, 0.84, 0.93, 0.98, 1].map(place), [thick, thick, thick * 0.96, thick * 0.94, thick * 0.86, thick * 0.66, thick * 0.36, 0.001], 10);
}

const RIDGE: Tint = [1, 1, 1];
const BLADE_EDGE: Tint = [0.12, 0.12, 0.12];
const GRIP: Tint = [0.2, 0.2, 0.2];

/// Клинок ромбом із гранню посередині, гарда, руківʼя й навершя; довжина — 1.
function drawDagger(writer: MeshWriter) {
  const [tip, base, wide, thick]: [Point, Point, number, number] = [[0, 0.62, 0], [0, -0.08, 0], 0.075, 0.03];
  for (const face of [-1, 1]) for (const side of [-1, 1]) {
    const [ridgeLow, ridgeHigh, edgeLow, edgeHigh]: Point[] = [[0, base[1], thick * face], [0, 0.42, thick * face], [wide * side, base[1], 0], [wide * 0.8 * side, 0.42, 0]];
    const corners: [Point, Tint][] = [[ridgeLow, RIDGE], [edgeLow, BLADE_EDGE], [edgeHigh, BLADE_EDGE], [ridgeHigh, RIDGE]];
    const point: [Point, Tint][] = [[ridgeHigh, RIDGE], [edgeHigh, BLADE_EDGE], [tip, BLADE_EDGE], [tip, BLADE_EDGE]];
    for (const piece of [corners, point]) {
      const [a, b, c, d] = face * side > 0 ? piece : [piece[1], piece[0], piece[3], piece[2]];
      writer.quad(a[0], b[0], c[0], d[0], { tints: [a[1], b[1], c[1], d[1]] });
    }
  }
  writer.use({ layer: "timber", tint: GRIP });
  writer.box([0, -0.1, 0], [0.26, 0.045, 0.06], 0.01);
  writer.tube([[0, -0.12, 0], [0, -0.22, 0], [0, -0.33, 0]], [0.026, 0.034, 0.028], 8);
  writer.lathe([[0.001, -0.39], [0.04, -0.37], [0.04, -0.34], [0.001, -0.32]], 8);
}
