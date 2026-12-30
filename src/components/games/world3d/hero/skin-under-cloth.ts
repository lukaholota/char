import type { BufferGeometry } from "three";
import { COSTUME_KINDS } from "./costume-material";

export type SkinShape = { spots: Float32Array; normals: ArrayLike<number>; faces: ArrayLike<number> };
type Vector = [x: number, y: number, z: number];

/// У метрах: запас під тканиною; як глибоко під шкірою і як високо над нею шукаємо тканину; клітинка сітки пошуку і крок по ній; скільки прикритої шкіри лишаємо біля отвору (під вільною тканиною ще й на її висоту: туди видно збоку); довші ребра перевіряємо й посередині.
const [GAP, DEEPEST, HIGHEST, CELL, STRIDE, BORDER, SIDE] = [0.002, 0.015, 0.045, 0.008, 0.002, 0.015, 0.006];
const ROUNDS = 6;
/// Скільки кутів граней обробляємо між зупинками.
const [PROBED, LAID] = [768, 12288];
const CORNERS: readonly Vector[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const SIDES: readonly Vector[] = [[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]];
const MIDDLE: Vector = [1 / 3, 1 / 3, 1 / 3];
/// Роги, ікла й хутро ростуть зі шкіри: під ними вона не осідає.
const ROOTED = new Set(["horn", "hide", "wrinkled", "fur", "pelt", "keratin", "plate", "slime"].map((kind) => COSTUME_KINDS.indexOf(kind as (typeof COSTUME_KINDS)[number])));

/// Шкіра під тканиною опускається нижче за неї; відкрита не змінюється. Повертає вершини, далекі від отворів: їх не видно, тож їхні грані не малюємо. yield — місце для зупинки до наступного кадру.
export function* tuckSkin(skin: SkinShape, cloth: BufferGeometry, deepest = DEEPEST, covered?: Uint8Array): Generator<void, Uint8Array> {
  if (!skin.faces.length) return new Uint8Array(skin.spots.length / 3);
  const findCloth = yield* layClothGrid(cloth, skin, deepest);
  const presses: { corners: Vector; shares: Vector; need: number }[] = [];
  const depths = new Float32Array(skin.spots.length / 3).fill(Infinity);
  const [heights, checked] = [new Float32Array(depths.length), new Uint8Array(depths.length)];
  const mix = (values: ArrayLike<number>, [a, b, c]: Vector, [one, two, three]: Vector, axis: number) => values[a * 3 + axis] * one + values[b * 3 + axis] * two + values[c * 3 + axis] * three;
  const isLong = (one: number, other: number) => findLength(skin.spots, one, other) > SIDE;
  const probe = (corners: Vector, shares: Vector) => {
    const [x, y, z] = [mix(skin.normals, corners, shares, 0), mix(skin.normals, corners, shares, 1), mix(skin.normals, corners, shares, 2)];
    const long = Math.sqrt(x * x + y * y + z * z);
    const height = findCloth([mix(skin.spots, corners, shares, 0), mix(skin.spots, corners, shares, 1), mix(skin.spots, corners, shares, 2)], [x / long, y / long, z / long]);
    if (height === null) { corners.forEach((corner, at) => { if (shares[at]) depths[corner] = 0; }); return false; }
    corners.forEach((corner, at) => { if (shares[at]) heights[corner] = Math.max(heights[corner], height); });
    if (height < GAP) presses.push({ corners, shares, need: GAP - height });
    return true;
  };
  for (let at = 0; at < skin.faces.length; at += 3) {
    if (at % PROBED === 0) yield;
    const corners: Vector = [skin.faces[at], skin.faces[at + 1], skin.faces[at + 2]];
    corners.forEach((corner, by) => {
      /// covered — лише про саму точку: у depths точка біля самого краю вже «відкрита».
      if (!checked[corner] && probe(corners, CORNERS[by]) && covered) covered[corner] = 1;
      checked[corner] = 1;
      // Спільне ребро двох граней перевіряє одна з них.
      if (isLong(corner, corners[(by + 1) % 3]) && corner < corners[(by + 1) % 3]) probe(corners, SIDES[by]);
    });
    if (corners.some((corner, by) => isLong(corner, corners[(by + 1) % 3]))) probe(corners, MIDDLE);
  }
  yield* spreadDepths(depths, skin);
  yield;
  solveSinks(presses, skin.spots.length / 3, deepest).forEach((sink, spot) => {
    if (!sink) return;
    const long = Math.hypot(skin.normals[spot * 3], skin.normals[spot * 3 + 1], skin.normals[spot * 3 + 2]);
    for (let axis = 0; axis < 3; axis += 1) skin.spots[spot * 3 + axis] -= (skin.normals[spot * 3 + axis] / long) * sink;
  });
  return Uint8Array.from(depths, (depth, spot) => (depth > BORDER + heights[spot] ? 1 : 0));
}

/// Math.hypot тут у рази повільніший.
function findLength(spots: Float32Array, one: number, other: number) {
  const x = spots[one * 3] - spots[other * 3], y = spots[one * 3 + 1] - spots[other * 3 + 1], z = spots[one * 3 + 2] - spots[other * 3 + 2];
  return Math.sqrt(x * x + y * y + z * z);
}

/// Відстань від отвору вздовж ребер сітки.
function* spreadDepths(depths: Float32Array, { spots, faces }: SkinShape): Generator<void, void> {
  for (let moved = true; moved; ) {
    moved = false;
    yield;
    for (let at = 0; at < faces.length; at += 1) {
      const [from, to] = [faces[at], faces[at % 3 === 2 ? at - 2 : at + 1]];
      if (depths[from] > BORDER + HIGHEST && depths[to] > BORDER + HIGHEST) continue;
      const long = findLength(spots, from, to);
      for (const [near, far] of [[from, to], [to, from]]) {
        const depth = Math.fround(depths[near] + long);
        if (depth >= depths[far] || depth > BORDER + HIGHEST) continue;
        depths[far] = depth;
        moved = true;
      }
    }
  }
}

/// Найближчі до проби вершини беруть на себе найбільше, тож край відкритої шкіри майже не рухається.
function solveSinks(presses: readonly { corners: Vector; shares: Vector; need: number }[], count: number, deepest: number): Float32Array {
  const sinks = new Float32Array(count);
  for (let round = 0; round < ROUNDS; round += 1) {
    for (const { corners, shares, need } of presses) {
      const lack = need - corners.reduce((sum, corner, at) => sum + sinks[corner] * shares[at], 0);
      if (lack <= 0) continue;
      const weight = shares.reduce((sum, share) => sum + share * share, 0);
      corners.forEach((corner, at) => { sinks[corner] = Math.min(deepest + GAP, sinks[corner] + (lack * shares[at]) / weight); });
    }
  }
  return sinks;
}

/// Шукає найнижчий шар тканини вздовж нормалі шкіри; відʼємна висота — тканина під шкірою.
function* layClothGrid(cloth: BufferGeometry, { spots, faces }: SkinShape, deepest: number): Generator<void, (spot: Vector, way: Vector) => number | null> {
  const [places, kinds, index] = [cloth.getAttribute("position").array, cloth.getAttribute("kind").array, cloth.index!.array];
  const [low, high]: Vector[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let at = 0; at < faces.length; at += 1) for (let axis = 0; axis < 3; axis += 1) {
    const value = spots[faces[at] * 3 + axis];
    low[axis] = Math.min(low[axis], value - HIGHEST - CELL);
    high[axis] = Math.max(high[axis], value + HIGHEST + CELL);
  }
  const [lowX, lowY, lowZ] = low;
  const [wide, tall, deep] = low.map((value, axis) => Math.floor((high[axis] - value) / CELL) + 1);
  const starts = new Int32Array(wide * tall * deep + 1);
  let held = new Int32Array(0);
  // Перший прохід лічить грані в клітинках, другий розкладає їх в один масив: так без сотень тисяч дрібних списків.
  for (const isCounting of [true, false]) {
    for (let at = 0; at < index.length; at += 3) {
      if (at % LAID === 0) yield;
      if (ROOTED.has(kinds[index[at]])) continue;
      const a = index[at] * 3, b = index[at + 1] * 3, c = index[at + 2] * 3;
      const fromY = Math.max(0, Math.floor((Math.min(places[a + 1], places[b + 1], places[c + 1]) - STRIDE / 2 - lowY) / CELL));
      const toY = Math.min(tall - 1, Math.floor((Math.max(places[a + 1], places[b + 1], places[c + 1]) + STRIDE / 2 - lowY) / CELL));
      if (fromY > toY) continue;
      const fromX = Math.max(0, Math.floor((Math.min(places[a], places[b], places[c]) - STRIDE / 2 - lowX) / CELL));
      const toX = Math.min(wide - 1, Math.floor((Math.max(places[a], places[b], places[c]) + STRIDE / 2 - lowX) / CELL));
      const fromZ = Math.max(0, Math.floor((Math.min(places[a + 2], places[b + 2], places[c + 2]) - STRIDE / 2 - lowZ) / CELL));
      const toZ = Math.min(deep - 1, Math.floor((Math.max(places[a + 2], places[b + 2], places[c + 2]) + STRIDE / 2 - lowZ) / CELL));
      for (let x = fromX; x <= toX; x += 1) for (let y = fromY; y <= toY; y += 1) for (let z = fromZ; z <= toZ; z += 1) {
        const cell = (x * tall + y) * deep + z;
        if (isCounting) starts[cell] += 1;
        else held[starts[cell] -= 1] = at;
      }
    }
    if (!isCounting) break;
    for (let cell = 1; cell < starts.length; cell += 1) starts[cell] += starts[cell - 1];
    held = new Int32Array(starts[starts.length - 1]);
  }
  return ([x, y, z], [wx, wy, wz]) => {
    let lowest: number | null = null;
    let last = -1;
    for (let along = STRIDE / 2 - deepest; along < HIGHEST + STRIDE / 2; along += STRIDE) {
      const cell = (Math.floor((x + wx * along - lowX) / CELL) * tall + Math.floor((y + wy * along - lowY) / CELL)) * deep + Math.floor((z + wz * along - lowZ) / CELL);
      if (lowest !== null && lowest <= along - STRIDE / 2) return lowest;
      if (cell === last) continue;
      last = cell;
      for (let link = starts[cell]; link < starts[cell + 1]; link += 1) {
        const at = held[link];
        const height = crossTriangle(places, index[at] * 3, index[at + 1] * 3, index[at + 2] * 3, x, y, z, wx, wy, wz);
        if (height !== null && height >= -deepest && height <= HIGHEST && (lowest === null || height < lowest)) lowest = height;
      }
    }
    return lowest;
  };
}

/// Відстань до перетину прямої з трикутником (Мьоллер — Трумбор).
function crossTriangle(places: ArrayLike<number>, a: number, b: number, c: number, x: number, y: number, z: number, wx: number, wy: number, wz: number): number | null {
  const ux = places[b] - places[a], uy = places[b + 1] - places[a + 1], uz = places[b + 2] - places[a + 2];
  const vx = places[c] - places[a], vy = places[c + 1] - places[a + 1], vz = places[c + 2] - places[a + 2];
  const px = wy * vz - wz * vy, py = wz * vx - wx * vz, pz = wx * vy - wy * vx;
  const area = ux * px + uy * py + uz * pz;
  const sx = x - places[a], sy = y - places[a + 1], sz = z - places[a + 2];
  const first = (sx * px + sy * py + sz * pz) / area;
  if (!(first >= 0 && first <= 1)) return null;
  const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
  const second = (wx * qx + wy * qy + wz * qz) / area;
  return second >= 0 && first + second <= 1 ? (vx * qx + vy * qy + vz * qz) / area : null;
}
