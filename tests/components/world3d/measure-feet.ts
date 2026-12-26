import { Vector3, type BufferGeometry, type Matrix4 } from "three";
import { findPropDraw } from "@/components/games/world3d/draw-props";
import { createDice, MeshWriter } from "@/components/games/world3d/mesh-writer";
import { PRINT_SIDE, PROP_SPREAD_METERS, type PropFoot } from "@/components/games/world3d/prop-prints";
import type { PropModel } from "@/rules/world3d/props";

const STEP_METERS = 0.04;
const MIDDLE_LEVEL = 1;
const round = (value: number) => Math.round(value * 1e4) / 1e4;

export const measureFoot = (model: PropModel) => measureTouch(listLowSpots(model));

/// spots — точки тіла поспіль: x, y, z. null — підлоги ніщо не торкається.
export function measureTouch(spots: readonly number[]): PropFoot | null {
  if (!spots.length) return null;
  const [least, most] = [[Infinity, 0, Infinity], [-Infinity, 0, -Infinity]];
  spots.forEach((value, index) => { least[index % 3] = Math.min(least[index % 3], value); most[index % 3] = Math.max(most[index % 3], value); });
  const [halfX, halfZ] = [0, 2].map((axis) => (most[axis] - least[axis]) / 2);
  const [cellX, cellZ] = [halfX, halfZ].map((half) => (2 * (half + PROP_SPREAD_METERS)) / PRINT_SIDE);
  const near = new Float64Array(PRINT_SIDE * PRINT_SIDE);
  for (let at = 0; at < spots.length; at += 3) {
    const cell = Math.floor((spots[at + 2] - least[2] + PROP_SPREAD_METERS) / cellZ) * PRINT_SIDE + Math.floor((spots[at] - least[0] + PROP_SPREAD_METERS) / cellX);
    near[cell] = Math.max(near[cell], 255 * (1 - Math.max(0, spots[at + 1]) / PROP_SPREAD_METERS));
  }
  const place = [(least[0] + most[0]) / 2, (least[2] + most[2]) / 2, halfX, halfZ].map(round);
  return { place, touch: Buffer.from(dropShaded(near, cellX, cellZ)).toString("base64") };
}

/// Клітинка, яку сусід затінює сильніше за неї саму, на пляму не впливає — без неї файл утричі легший.
function dropShaded(near: Float64Array, cellX: number, cellZ: number): Uint8Array {
  const findSpot = (cell: number) => [(cell % PRINT_SIDE) * cellX, Math.floor(cell / PRINT_SIDE) * cellZ];
  const isShaded = (own: number, cell: number) => near.some((other, from) => {
    if (other <= own) return false;
    const [[x, z], [fromX, fromZ]] = [findSpot(cell), findSpot(from)];
    return other - (255 * Math.hypot(x - fromX, z - fromZ)) / PROP_SPREAD_METERS >= own;
  });
  return Uint8Array.from(near, (own, cell) => (own && !isShaded(own, cell) ? Math.round(own) : 0));
}

function listLowSpots(model: PropModel): number[] {
  const writer = new MeshWriter(true);
  findPropDraw(model)(writer, createDice(1), null, "green");
  const own = writer.build();
  const spots: number[] = [];
  pushLowFaces(spots, own);
  writer.models.forEach(({ model: { levels }, place }) => pushLowFaces(spots, levels[MIDDLE_LEVEL], place));
  own.dispose();
  return spots;
}

function pushLowFaces(spots: number[], geometry: BufferGeometry, place?: Matrix4) {
  const [position, index] = [geometry.getAttribute("position"), geometry.getIndex()];
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const [a, b, c] = corners;
  for (let corner = 0; corner < (index ?? position).count; corner += 3) {
    corners.forEach((spot, step) => {
      spot.fromBufferAttribute(position, index ? index.getX(corner + step) : corner + step);
      if (place) spot.applyMatrix4(place);
    });
    if (Math.min(a.y, b.y, c.y) >= PROP_SPREAD_METERS) continue;
    const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / STEP_METERS));
    for (let first = 0; first <= steps; first += 1) for (let second = 0; second <= steps - first; second += 1) {
      const [shareB, shareC] = [first / steps, second / steps];
      const shareA = 1 - shareB - shareC;
      const y = a.y * shareA + b.y * shareB + c.y * shareC;
      if (y < PROP_SPREAD_METERS) spots.push(a.x * shareA + b.x * shareB + c.x * shareC, y, a.z * shareA + b.z * shareB + c.z * shareC);
    }
  }
}
