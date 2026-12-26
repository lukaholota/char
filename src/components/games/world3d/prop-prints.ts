import { DataArrayTexture, LinearFilter, RedFormat } from "three";
import type { PropModel } from "@/rules/world3d/props";

/// На стільки метрів пляма виходить за тіло. Частина речі, піднята вище, підлоги вже не темнить.
export const PROP_SPREAD_METERS = 0.24;
export const PRINT_SIDE = 32;

/// Слід речі на підлозі в метрах моделі. shade: 255 — тіло торкається землі, 0 — до нього далі за розмиття; тайл ширший за слід на розмиття з кожного боку.
export type PropPrint = { x: number; z: number; halfX: number; halfZ: number; shade: Uint8Array<ArrayBuffer> };
/// place — x, z, halfX, halfZ; touch — base64: наскільки близько до підлоги тіло в кожній клітинці, 255 — торкається.
export type PropFoot = { place: number[]; touch: string };

let feet: Partial<Record<string, PropFoot>> | null = null;
const known = new Map<string, PropPrint>();

export const hasPropFeet = () => feet !== null;
export const loadPropFeet = async () => { feet = (await import("./prop-feet.json")).default; };

/// null — річ підлоги не торкається (висить або прибита до стіни) або сліди ще не приїхали.
export function findPropPrint(model: PropModel): PropPrint | null {
  const foot = feet?.[model];
  if (!foot) return null;
  const print = known.get(model) ?? readPrint(foot);
  known.set(model, print);
  return print;
}

export function packPrints(prints: readonly PropPrint[]): DataArrayTexture {
  const texels = new Uint8Array(PRINT_SIDE * PRINT_SIDE * Math.max(1, prints.length));
  prints.forEach(({ shade }, layer) => texels.set(shade, layer * PRINT_SIDE * PRINT_SIDE));
  const texture = new DataArrayTexture(texels, PRINT_SIDE, PRINT_SIDE, Math.max(1, prints.length));
  texture.format = RedFormat;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function readPrint({ place: [x, z, halfX, halfZ], touch }: PropFoot): PropPrint {
  const near = Uint8Array.from(atob(touch), (letter) => letter.charCodeAt(0));
  return { x, z, halfX, halfZ, shade: spreadTouch(near, halfX, halfZ) };
}

function spreadTouch(near: Uint8Array<ArrayBuffer>, halfX: number, halfZ: number): Uint8Array<ArrayBuffer> {
  const shade = near.slice();
  const [cellX, cellZ] = [halfX, halfZ].map((half) => (2 * (half + PROP_SPREAD_METERS)) / PRINT_SIDE);
  const [reachX, reachZ] = [cellX, cellZ].map((cell) => Math.ceil(PROP_SPREAD_METERS / cell));
  const edge = listEdge(near);
  for (let row = -reachZ; row <= reachZ; row += 1) for (let column = -reachX; column <= reachX; column += 1) {
    const loss = (255 * Math.hypot(column * cellX, row * cellZ)) / PROP_SPREAD_METERS;
    if (loss >= 255) continue;
    for (let at = 0; at < edge.length; at += 1) {
      const cell = edge[at], left = near[cell] - loss, x = (cell % PRINT_SIDE) + column, to = cell + row * PRINT_SIDE + column;
      if (left > 0 && x >= 0 && x < PRINT_SIDE && to >= 0 && to < shade.length && left > shade[to]) shade[to] = left;
    }
  }
  return shade;
}

/// Для будь-якої точки збоку сусід ближчий за клітинку, тож серед рівних пляму розносить лише край.
function listEdge(near: Uint8Array): number[] {
  const edge: number[] = [];
  for (let cell = 0; cell < near.length; cell += 1) {
    const own = near[cell];
    if (own && !(near[cell - 1] >= own && near[cell + 1] >= own && near[cell - PRINT_SIDE] >= own && near[cell + PRINT_SIDE] >= own)) edge.push(cell);
  }
  return edge;
}
