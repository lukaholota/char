import { DataArrayTexture, LinearFilter, RedFormat, Vector3, type BufferGeometry, type Matrix4 } from "three";
import type { PropModel } from "@/rules/world3d/props";
import type { PackedModel } from "./assets/model-pack";
import { findPropDraw } from "./draw-props";
import { createDice, MeshWriter } from "./mesh-writer";
import { findPackedModel } from "./prop-models";

/// На стільки метрів пляма виходить за тіло. Частина речі, піднята вище, підлоги вже не темнить.
export const PROP_SPREAD_METERS = 0.24;
const SIDE = 32;
const STEP_METERS = 0.04;
const MIDDLE_LEVEL = 1;

/// Слід речі на підлозі в метрах моделі. shade: 255 — тіло торкається землі, 0 — до нього далі за розмиття; тайл ширший за слід на розмиття з кожного боку.
export type PropPrint = { x: number; z: number; halfX: number; halfZ: number; shade: Uint8Array<ArrayBuffer> };

/// Модель приїжджає пізніше за світ, тож слід замінника живе лише до неї.
const known = new Map<string, { packed: PackedModel | null; print: PropPrint | null }>();

/// null — річ підлоги не торкається: висить або прибита до стіни.
export function findPropPrint(model: PropModel): PropPrint | null {
  const packed = findPackedModel(model);
  const before = known.get(model);
  if (before && before.packed === packed) return before.print;
  const print = measurePrint(listLowSpots(model));
  known.set(model, { packed, print });
  return print;
}

export function packPrints(prints: readonly PropPrint[]): DataArrayTexture {
  const texels = new Uint8Array(SIDE * SIDE * Math.max(1, prints.length));
  prints.forEach(({ shade }, layer) => texels.set(shade, layer * SIDE * SIDE));
  const texture = new DataArrayTexture(texels, SIDE, SIDE, Math.max(1, prints.length));
  texture.format = RedFormat;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/// spots — точки тіла поспіль: x, y, z.
export function measurePrint(spots: readonly number[]): PropPrint | null {
  if (!spots.length) return null;
  const [least, most] = [[Infinity, 0, Infinity], [-Infinity, 0, -Infinity]];
  spots.forEach((value, index) => { least[index % 3] = Math.min(least[index % 3], value); most[index % 3] = Math.max(most[index % 3], value); });
  const [halfX, halfZ] = [0, 2].map((axis) => (most[axis] - least[axis]) / 2);
  const [cellX, cellZ] = [halfX, halfZ].map((half) => (2 * (half + PROP_SPREAD_METERS)) / SIDE);
  const lifts = new Float32Array(SIDE * SIDE).fill(Infinity);
  for (let at = 0; at < spots.length; at += 3) {
    const cell = Math.floor((spots[at + 2] - least[2] + PROP_SPREAD_METERS) / cellZ) * SIDE + Math.floor((spots[at] - least[0] + PROP_SPREAD_METERS) / cellX);
    lifts[cell] = Math.min(lifts[cell], Math.max(0, spots[at + 1]));
  }
  return { x: (least[0] + most[0]) / 2, z: (least[2] + most[2]) / 2, halfX, halfZ, shade: spreadShade(lifts, cellX, cellZ) };
}

function spreadShade(lifts: Float32Array, cellX: number, cellZ: number): Uint8Array<ArrayBuffer> {
  const shade = new Uint8Array(lifts.length);
  const [reachX, reachZ] = [cellX, cellZ].map((cell) => Math.ceil(PROP_SPREAD_METERS / cell));
  for (let row = -reachZ; row <= reachZ; row += 1) for (let column = -reachX; column <= reachX; column += 1) {
    const away = Math.hypot(column * cellX, row * cellZ);
    if (away >= PROP_SPREAD_METERS) continue;
    for (let z = Math.max(0, -row); z < Math.min(SIDE, SIDE - row); z += 1) for (let x = Math.max(0, -column); x < Math.min(SIDE, SIDE - column); x += 1) {
      const near = 255 * (1 - (lifts[z * SIDE + x] + away) / PROP_SPREAD_METERS);
      const to = (z + row) * SIDE + x + column;
      if (near > shade[to]) shade[to] = near;
    }
  }
  return shade;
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
