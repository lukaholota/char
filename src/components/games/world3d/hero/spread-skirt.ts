import { MathUtils } from "three";
import { COSTUME_KINDS } from "./costume-material";

/// Поли довкола ніг у метрах зразка: ряди за висотою, сектори довкола осі тіла.
const RING = { low: 0.15, high: 1.14, row: 0.03, sectors: 32, axisZ: 0.02 } as const;
const ROWS = Math.ceil((RING.high - RING.low) / RING.row);
const SKIRT_ROOM = 0.014;
const WIDEST_PUSH = 0.07;

/// Клітка рухає далеку від тіла тканину слабше за тіло, тож у повного героя штани й халяви протикають поли.
export function spreadSkirt(skirt: Float32Array, under: readonly Float32Array[]) {
  const pushes = findPushes(skirt, under);
  for (let at = 0; at < skirt.length; at += 3) {
    if (skirt[at + 1] < RING.low || skirt[at + 1] > RING.high) continue;
    const radius = Math.hypot(skirt[at], skirt[at + 2] - RING.axisZ);
    const push = radius && samplePush(pushes, skirt[at], skirt[at + 1], skirt[at + 2]);
    if (!push) continue;
    skirt[at] += (skirt[at] / radius) * push;
    skirt[at + 2] += ((skirt[at + 2] - RING.axisZ) / radius) * push;
  }
}

const findRow = (y: number) => (y - RING.low) / RING.row;
const findSector = (x: number, z: number) => (Math.atan2(x, z - RING.axisZ) / (2 * Math.PI) + 0.5) * RING.sectors;
const findCell = (row: number, sector: number) => Math.max(0, Math.min(ROWS - 1, row)) * RING.sectors + ((sector + RING.sectors) % RING.sectors);

function measureRadii(spots: Float32Array, radii: Float32Array, pick: (a: number, b: number) => number) {
  for (let at = 0; at < spots.length; at += 3) {
    if (spots[at + 1] < RING.low || spots[at + 1] > RING.high) continue;
    const cell = findCell(Math.floor(findRow(spots[at + 1])), Math.floor(findSector(spots[at], spots[at + 2])));
    radii[cell] = pick(radii[cell], Math.hypot(spots[at], spots[at + 2] - RING.axisZ));
  }
}

/// Уся клітинка зсувається разом, тож шари полотна не злипаються; сусіди беруть те саме, щоб не було сходинок.
function findPushes(skirt: Float32Array, under: readonly Float32Array[]): Float32Array {
  const inner = new Float32Array(ROWS * RING.sectors).fill(Infinity);
  const outer = new Float32Array(ROWS * RING.sectors);
  measureRadii(skirt, inner, Math.min);
  for (const spots of under) measureRadii(spots, outer, Math.max);
  const lacks = outer.map((radius, cell) => (radius && inner[cell] < Infinity ? Math.min(WIDEST_PUSH, Math.max(0, radius + SKIRT_ROOM - inner[cell])) : 0));
  return lacks.map((_, cell) => {
    const [row, sector] = [Math.floor(cell / RING.sectors), cell % RING.sectors];
    let widest = 0;
    for (let up = -1; up <= 1; up += 1) for (let around = -1; around <= 1; around += 1) widest = Math.max(widest, lacks[findCell(row + up, sector + around)]);
    return widest;
  });
}

function samplePush(pushes: Float32Array, x: number, y: number, z: number): number {
  const [row, sector] = [findRow(y) - 0.5, findSector(x, z) - 0.5];
  const [low, left] = [Math.floor(row), Math.floor(sector)];
  const [up, along] = [row - low, sector - left];
  const blend = (at: number) => pushes[findCell(at, left)] * (1 - along) + pushes[findCell(at, left + 1)] * along;
  return blend(low) * (1 - up) + blend(low + 1) * up;
}

/// Смуги зразка, у метрах: пояс із пряжкою й заклепками та кольчужний поділ.
const OVERLAYS = [
  { kinds: findKinds("velvet", "braid", "satin", "leather", "brass", "gut"), from: 0.98, low: 1, high: 1.075, to: 1.095, lift: 0.019 },
  { kinds: findKinds("mail"), from: 0.5, low: 0.55, high: 0.9, to: 0.95, lift: 0.007 },
];

function findKinds(...names: (typeof COSTUME_KINDS)[number][]): ReadonlySet<number> {
  return new Set(names.map((name) => COSTUME_KINDS.indexOf(name)));
}

/// Великі сідниці розтягують шари по-різному, тож нижній виходить крізь верхній.
export function liftOverlays(spots: Float32Array, rests: ArrayLike<number>, kinds: ArrayLike<number>, butt: number) {
  for (let spot = 0; spot < kinds.length; spot += 1) {
    const [at, y] = [spot * 3, rests[spot * 3 + 1]];
    const overlay = OVERLAYS.find((band) => y > band.from && y < band.to && band.kinds.has(kinds[spot]));
    const radius = Math.hypot(spots[at], spots[at + 2] - RING.axisZ);
    if (!overlay || !radius) continue;
    const lift = overlay.lift * butt * MathUtils.smoothstep(y, overlay.from, overlay.low) * (1 - MathUtils.smoothstep(y, overlay.high, overlay.to));
    spots[at] += (spots[at] / radius) * lift;
    spots[at + 2] += ((spots[at + 2] - RING.axisZ) / radius) * lift;
  }
}
