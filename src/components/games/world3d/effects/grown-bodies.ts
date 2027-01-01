import { Vector3 } from "three";
import type { CreatureFacts } from "../creatures/creature-pack";

export type Corner = { spot: Vector3; normal: Vector3; dye: readonly number[]; bones: readonly number[]; weights: readonly number[]; thin?: number; piece?: number };
export type GrownBody = { bones: CreatureFacts["bones"]; corners: Corner[] };
export type Spot = readonly [x: number, y: number, z: number];
export type Ring = { at: Spot; wide: number; deep: number; bone: number; next?: number; share?: number; bump?: number; dye?: Dye };
/// Як у моделей істот: світле, темне, край, тон. Тон 1..2 — мокре й слизьке, 3 — око.
export type Dye = readonly [light: number, dark: number, edge: number, tone: number];
/// isBoxy — тесаний переріз зі збитими кутами замість круглого; piece — уся річ є одним шматком.
type LoftLook = { dye: Dye; sides?: number; across?: Spot; isFlat?: boolean; isBoxy?: boolean; piece?: number };
export type BoneSeed = readonly [name: string, parent: string | null, at: Spot];

const TURN = Math.PI * 2;
export const mix = (from: number, to: number, share: number) => from + (to - from) * share;

/// Шкіра, натягнута на низку кілець; across — куди дивиться ширина кільця.
export function loft(rings: readonly Ring[], { dye, sides = 10, across = [1, 0, 0], isFlat = false, isBoxy = false, piece }: LoftLook): Corner[] {
  const middles = rings.map(({ at }) => new Vector3(...at));
  const spots = rings.flatMap(({ wide, deep, bump = 0 }, row) => {
    const way = middles[Math.min(row + 1, rings.length - 1)].clone().sub(middles[Math.max(row - 1, 0)]).normalize();
    const side = new Vector3(...across).addScaledVector(way, -way.dot(new Vector3(...across))).normalize();
    const front = way.clone().cross(side);
    return Array.from({ length: sides }, (_, at) => {
      const turn = ((at + (isBoxy ? 0.5 : 0)) / sides) * TURN;
      const cut = (value: number) => (isBoxy ? Math.max(-1, Math.min(1, value * 1.55)) : value);
      const swell = 1 + bump * Math.max(0, Math.cos(turn));
      return middles[row].clone().addScaledVector(side, cut(Math.cos(turn)) * wide * swell).addScaledVector(front, cut(Math.sin(turn)) * deep);
    });
  });
  const faces = rings.slice(1).flatMap((_, row) => Array.from({ length: sides }, (_, at) => {
    const [a, b] = [row * sides + at, row * sides + ((at + 1) % sides)];
    return [[a, b, a + sides], [b, b + sides, a + sides]];
  }).flat());
  const smooth = sumNormals(faces, (vertex) => spots[vertex]);
  return faces.flatMap((face) => {
    const flat = isFlat ? sumNormals([face], (vertex) => spots[vertex]) : smooth;
    return face.map((vertex): Corner => {
      const { bone, next = 0, share = 0, dye: own = dye } = rings[Math.floor(vertex / sides)];
      return { spot: spots[vertex], normal: flat.get(vertex)!, dye: own, bones: [bone, next, 0, 0], weights: [1 - share, share, 0, 0], piece };
    });
  });
}

export function sumNormals(faces: number[][], read: (vertex: number) => Vector3): Map<number, Vector3> {
  const sums = new Map<number, Vector3>();
  for (const face of faces) {
    const [a, b, c] = face.map(read);
    const way = b.clone().sub(a).cross(c.clone().sub(a));
    face.forEach((vertex) => sums.set(vertex, (sums.get(vertex) ?? new Vector3()).add(way)));
  }
  sums.forEach((sum) => sum.normalize());
  return sums;
}

/// Кістки описують у метрах, а готове тіло — одиниця заввишки.
export function finish(seeds: readonly BoneSeed[], corners: Corner[], tall: number): GrownBody {
  const names = seeds.map(([name]) => name);
  /// Сусідні трикутники ділять ту саму точку, тож кожну міряють один раз.
  new Set(corners.map(({ spot }) => spot)).forEach((spot) => spot.divideScalar(tall));
  return { bones: seeds.map(([name, parent, [x, y, z]]) => ({ name, parent: parent === null ? -1 : names.indexOf(parent), at: [x / tall, y / tall, z / tall] })), corners };
}

export const TENTACLES = 5;
export const TENTACLE_JOINTS = 8;
/// Куди від середини росте щупальце.
export const findTentacleTurn = (at: number) => (at / TENTACLES) * TURN + 0.4;

/// Пʼять товстих щупалець із присосками, що ростуть з одного місця.
export function growTentacles(): GrownBody {
  const seeds: BoneSeed[] = [["root", null, [0, 0, 0]]];
  const corners = Array.from({ length: TENTACLES }, (_, at) => {
    const [turn, long] = [findTentacleTurn(at), [1, 0.78, 0.9, 0.7, 0.84][at]];
    const place = (share: number): Spot => {
      const [reach, slip] = [0.15 + 0.13 * share + 0.09 * share * share, Math.sin(share * 5 + at) * 0.035];
      return [Math.sin(turn) * reach + Math.cos(turn) * slip, long * share, Math.cos(turn) * reach - Math.sin(turn) * slip];
    };
    const first = seeds.length;
    for (let joint = 0; joint < TENTACLE_JOINTS; joint += 1) seeds.push([`arm${at}.${joint}`, joint ? `arm${at}.${joint - 1}` : "root", place(joint / TENTACLE_JOINTS)]);
    const rows = 34;
    const rings = Array.from({ length: rows }, (_, row): Ring => {
      const share = row / (rows - 1);
      const along = Math.max(0, share * TENTACLE_JOINTS - 0.5);
      const joint = Math.min(TENTACLE_JOINTS - 1, Math.floor(along));
      const thick = mix(0.066, 0.009, share ** 0.8) * (share > 0.985 ? 0.3 : 1);
      const isSucker = row % 2 === 1 && share < 0.94;
      return { at: place(share), wide: thick, deep: thick, bone: first + joint, next: first + Math.min(TENTACLE_JOINTS - 1, joint + 1), share: Math.min(1, along - joint), bump: isSucker ? 0.42 : -0.1, dye: isSucker ? [0.35, 0, 0.5, 1.75] : [0, 0.25, 0.15, 1.5] };
    });
    return loft(rings, { dye: [0, 0, 0, 1.5], sides: 12, across: [-Math.sin(turn), 0, -Math.cos(turn)] });
  }).flat();
  return finish(seeds, corners, 1);
}

const HORSE_TALL = 2.2;
/// Кінь мордою вздовж +Z; грива й хвіст — окремі пасма, що відлітають назад.
export function growHorse(): GrownBody {
  const legs = [["foreL", 0.15, true], ["foreR", -0.15, true], ["hindL", 0.17, false], ["hindR", -0.17, false]] as const;
  const seeds: BoneSeed[] = [
    ["root", null, [0, 1.2, -0.5]], ["spine", "root", [0, 1.24, -0.05]], ["chest", "spine", [0, 1.24, 0.36]], ["neck", "chest", [0, 1.4, 0.5]], ["crest", "neck", [0, 1.72, 0.76]], ["head", "crest", [0, 2.0, 0.98]],
    ["tail1", "root", [0, 1.42, -0.78]], ["tail2", "tail1", [0, 1.36, -1.0]], ["tail3", "tail2", [0, 1.02, -1.18]],
    ...legs.flatMap(([name, x, isFore]): BoneSeed[] => isFore
      ? [[`${name}1`, "chest", [x, 1.04, 0.44]], [`${name}2`, `${name}1`, [x, 0.55, 0.46]], [`${name}3`, `${name}2`, [x, 0.17, 0.44]]]
      : [[`${name}1`, "root", [x, 1.12, -0.5]], [`${name}2`, `${name}1`, [x, 0.58, -0.7]], [`${name}3`, `${name}2`, [x, 0.18, -0.6]]]),
  ];
  const find = (name: string) => seeds.findIndex(([own]) => own === name);
  const coat: Dye = [0, 0, 0, 0.75];
  const hair: Dye = [0.6, 0, 0.5, 0.85];
  const ring = (at: Spot, wide: number, deep: number, bone: string, next?: string, share = 0): Ring => ({ at, wide, deep, bone: find(bone), next: next ? find(next) : 0, share });
  const trunk = loft([
    ring([0, 1.27, -0.86], 0.02, 0.03, "root"), ring([0, 1.26, -0.82], 0.15, 0.17, "root"), ring([0, 1.25, -0.68], 0.25, 0.28, "root"), ring([0, 1.25, -0.48], 0.29, 0.32, "root"), ring([0, 1.21, -0.22], 0.28, 0.3, "root", "spine", 0.5),
    ring([0, 1.17, 0.02], 0.29, 0.31, "spine"), ring([0, 1.18, 0.24], 0.27, 0.33, "spine", "chest", 0.6), ring([0, 1.22, 0.44], 0.24, 0.34, "chest"), ring([0, 1.26, 0.6], 0.18, 0.27, "chest"), ring([0, 1.28, 0.7], 0.09, 0.15, "chest"), ring([0, 1.28, 0.73], 0.01, 0.02, "chest"),
  ], { dye: coat, sides: 16 });
  const neck = loft([
    ring([0, 1.3, 0.38], 0.15, 0.3, "chest"), ring([0, 1.46, 0.56], 0.125, 0.24, "neck", "chest", 0.35), ring([0, 1.64, 0.7], 0.1, 0.185, "neck", "crest", 0.4), ring([0, 1.83, 0.82], 0.08, 0.145, "crest"), ring([0, 1.98, 0.92], 0.072, 0.12, "crest", "head", 0.5), ring([0, 2.05, 1.0], 0.05, 0.08, "head"),
  ], { dye: coat, sides: 12 });
  const face = loft([
    ring([0, 2.1, 0.93], 0.03, 0.03, "head"), ring([0, 2.03, 1.0], 0.082, 0.105, "head"), ring([0, 1.93, 1.1], 0.088, 0.13, "head"), ring([0, 1.81, 1.21], 0.066, 0.095, "head"), { ...ring([0, 1.7, 1.31], 0.054, 0.07, "head"), dye: [0, 0.3, 0, 0.7] }, { ...ring([0, 1.62, 1.385], 0.056, 0.064, "head"), dye: [0, 0.62, 0, 0.6] }, { ...ring([0, 1.58, 1.42], 0.02, 0.025, "head"), dye: [0, 0.7, 0, 0.55] },
  ], { dye: coat, sides: 12 });
  const marks = [1, -1].flatMap((side) => [
    ...loft([ring([side * 0.05, 2.08, 0.94], 0.034, 0.02, "head"), ring([side * 0.062, 2.16, 0.95], 0.03, 0.016, "head"), ring([side * 0.06, 2.25, 0.97], 0.003, 0.003, "head")], { dye: coat, sides: 6 }),
    ...loft([ring([side * 0.074, 1.955, 1.115], 0.002, 0.002, "head"), ring([side * 0.082, 1.955, 1.115], 0.019, 0.015, "head"), ring([side * 0.092, 1.955, 1.115], 0.002, 0.002, "head")], { dye: [0, 0, 0, 3], sides: 8, across: [0, 0, 1] }),
    ...loft([0.022, 0.044, 0.05].map((x, at) => ring([side * x, 1.655, 1.395], at < 2 ? 0.02 : 0.002, at < 2 ? 0.014 : 0.002, "head")), { dye: [0, 1, 0, 0], sides: 7, across: [0, 0, 1] }),
  ]);
  const mane = Array.from({ length: 11 }, (_, at) => {
    const share = at / 10;
    const [y, z, lean] = [mix(2.12, 1.5, share), mix(0.93, 0.36, share), at % 2 ? 1 : -1];
    const [near, far] = share < 0.2 ? ["head", "crest"] : share < 0.65 ? ["crest", "neck"] : ["neck", "chest"];
    return loft([ring([0, y - 0.05, z + 0.02], 0.035, 0.07, near), ring([lean * 0.045, y + 0.035, z - 0.1], 0.036, 0.062, near), ring([lean * 0.085, y - 0.03, z - 0.24], 0.028, 0.045, near, far, 0.4), ring([lean * 0.1, y - 0.15, z - 0.36], 0.004, 0.006, near, far, 0.6)], { dye: hair, sides: 7 });
  }).flat();
  const tail = [[0, 1], [0.05, 0.86], [-0.05, 0.92]].flatMap(([x, long]) => loft([
    ring([0, 1.42, -0.76], 0.04, 0.04, "tail1"), ring([x * 0.6, 1.45, -0.92], 0.055, 0.055, "tail1", "tail2", 0.4), ring([x, 1.32, -1.08], 0.07, 0.075, "tail2"), ring([x * 1.6, 1.32 - 0.28 * long, -1.18], 0.072, 0.085, "tail2", "tail3", 0.7), ring([x * 2, 1.32 - 0.56 * long, -1.24], 0.05, 0.065, "tail3"), ring([x * 2.4, 1.32 - 0.82 * long, -1.32], 0.004, 0.006, "tail3"),
  ], { dye: hair, sides: 8 }));
  const limbs = legs.flatMap(([name, x, isFore]) => {
    const own = (at: Spot, thick: number, joint: number, share = 0): Ring => ({ ...ring(at, thick, thick * 1.12, `${name}${joint}`, `${name}${Math.min(3, joint + 1)}`, share), dye: [0, Math.min(0.6, Math.max(0, 0.75 - at[1])), 0, 0.7] });
    const hoof = (z: number): Ring[] => [own([x, 0.085, z], 0.052, 3), { ...own([x, 0.075, z + 0.01], 0.062, 3), dye: [0, 1, 0, 0.25] }, { ...own([x, 0, z + 0.03], 0.078, 3), dye: [0, 1, 0, 0.25] }, { ...own([x, -0.002, z + 0.03], 0.002, 3), dye: [0, 1, 0, 0.25] }];
    return loft(isFore
      ? [own([x * 0.8, 1.32, 0.42], 0.1, 1), own([x, 1.12, 0.45], 0.125, 1), own([x, 0.9, 0.45], 0.088, 1), own([x, 0.66, 0.46], 0.058, 1, 0.1), own([x, 0.55, 0.465], 0.062, 1, 0.5), own([x, 0.45, 0.455], 0.045, 2), own([x, 0.26, 0.445], 0.038, 2, 0.1), own([x, 0.17, 0.445], 0.047, 2, 0.5), ...hoof(0.475)]
      : [own([x * 0.7, 1.34, -0.52], 0.15, 1), own([x, 1.12, -0.5], 0.2, 1), own([x, 0.9, -0.48], 0.145, 1), own([x, 0.72, -0.6], 0.082, 1, 0.1), own([x, 0.58, -0.69], 0.066, 1, 0.5), own([x, 0.46, -0.67], 0.05, 2), own([x, 0.28, -0.625], 0.042, 2, 0.1), own([x, 0.18, -0.605], 0.05, 2, 0.5), ...hoof(-0.575)], { dye: coat, sides: 9 });
  });
  return finish(seeds, [...trunk, ...neck, ...face, ...marks, ...mane, ...tail, ...limbs], HORSE_TALL);
}

/// Меч вістрям униз: одиниця заввишки, вістря трохи в землі.
export function growSword(): GrownBody {
  const steel: Dye = [0.9, 0, 0, 1.95];
  const grip: Dye = [0, 0.8, 0, 0.6];
  const trim: Dye = [0.2, 0, 0.9, 1.8];
  const ring = (y: number, wide: number, deep: number): Ring => ({ at: [0, y, 0], wide, deep, bone: 0 });
  return finish([["root", null, [0, 0, 0]]], [
    ...loft([ring(-0.06, 0.001, 0.001), ring(0.05, 0.034, 0.01), ring(0.4, 0.044, 0.013), ring(0.74, 0.05, 0.015)], { dye: steel, sides: 4, isFlat: true }),
    ...loft([-0.17, -0.165, -0.12, 0, 0.12, 0.165, 0.17].map((x, at): Ring => ({ at: [x, 0.75 + Math.abs(x) * 0.12, 0], wide: [0.001, 0.024, 0.017, 0.024, 0.017, 0.024, 0.001][at], deep: [0.001, 0.024, 0.015, 0.022, 0.015, 0.024, 0.001][at], bone: 0 })), { dye: trim, sides: 8, across: [0, 1, 0] }),
    ...loft([ring(0.76, 0.016, 0.016), ring(0.83, 0.019, 0.019), ring(0.93, 0.015, 0.015)], { dye: grip, sides: 8 }),
    ...loft([ring(0.925, 0.001, 0.001), ring(0.935, 0.024, 0.02), ring(0.962, 0.034, 0.026), ring(0.99, 0.022, 0.018), ring(1, 0.001, 0.001)], { dye: trim, sides: 10 }),
  ], 1);
}

const BONY_TALL = 1.75;
/// Голий кістяк: вогники в очницях, ребра, хребці й кістки з потовщеними кінцями.
export function growSkeleton(): GrownBody {
  const sides = [["L", 1], ["R", -1]] as const;
  const seeds: BoneSeed[] = [
    ["root", null, [0, 0.95, 0]], ["spine", "root", [0, 1.08, -0.02]], ["chest", "spine", [0, 1.26, -0.03]], ["head", "chest", [0, 1.53, 0]],
    ...sides.flatMap(([name, side]): BoneSeed[] => [
      [`arm${name}`, "chest", [side * 0.2, 1.42, -0.01]], [`fore${name}`, `arm${name}`, [side * 0.235, 1.13, -0.01]], [`hand${name}`, `fore${name}`, [side * 0.25, 0.87, 0.02]],
      [`thigh${name}`, "root", [side * 0.1, 0.92, 0]], [`shin${name}`, `thigh${name}`, [side * 0.11, 0.5, 0.01]], [`foot${name}`, `shin${name}`, [side * 0.11, 0.08, 0]],
    ]),
  ];
  const find = (name: string) => seeds.findIndex(([own]) => own === name);
  const old: Dye = [0.15, 0, 0.15, 0.8];
  const hollow: Dye = [0, 1, 0, 0.05];
  const tube = (bone: string, spots: readonly Spot[], thick: readonly number[], look: Partial<LoftLook> & { flat?: number } = {}) =>
    loft(spots.map((at, row): Ring => ({ at, wide: thick[row], deep: thick[row] * (look.flat ?? 1), bone: find(bone) })), { dye: old, sides: 7, ...look });
  const ball = (bone: string, [x, y, z]: Spot, wide: number, tall: number, deep: number, dye: Dye, sides = 9) =>
    loft([-0.99, -0.8, -0.4, 0.1, 0.55, 0.85, 0.99].map((up): Ring => ({ at: [x, y + up * tall, z], wide: wide * Math.sqrt(1 - up * up), deep: deep * Math.sqrt(1 - up * up), bone: find(bone) })), { dye, sides });
  const long = (bone: string, from: Spot, to: Spot, thick: number) => {
    const steps = [0, 0.05, 0.16, 0.5, 0.84, 0.95, 1];
    return tube(bone, steps.map((step): Spot => [mix(from[0], to[0], step), mix(from[1], to[1], step), mix(from[2], to[2], step)]), [0.5, 1.5, 1, 0.8, 1, 1.5, 0.5].map((swell) => swell * thick));
  };
  const skull = [
    ...ball("head", [0, 1.655, -0.01], 0.088, 0.1, 0.108, old, 14), ...ball("head", [0, 1.585, 0.045], 0.056, 0.05, 0.05, old, 10), ...ball("head", [0, 1.535, 0.045], 0.05, 0.022, 0.052, old, 10), ...ball("head", [0, 1.56, 0.062], 0.043, 0.008, 0.044, hollow, 8), ...ball("head", [0, 1.605, 0.09], 0.012, 0.018, 0.012, hollow, 6),
    ...[1, -1].flatMap((side) => [...ball("head", [side * 0.036, 1.64, 0.07], 0.027, 0.025, 0.028, hollow, 8), ...ball("head", [side * 0.036, 1.64, 0.094], 0.009, 0.009, 0.007, [0, 0, 0, 3], 6)]),
  ];
  const spine = [["root", 0.94, 1.08], ["spine", 1.08, 1.26], ["chest", 1.26, 1.54]] as const;
  const back = spine.flatMap(([bone, low, high]) => {
    const beads = Math.round((high - low) / 0.02);
    return tube(bone, Array.from({ length: beads + 1 }, (_, at): Spot => [0, mix(low, high, at / beads), -0.045 + 0.02 * Math.cos((mix(low, high, at / beads) - 1.1) * 9)]), Array.from({ length: beads + 1 }, (_, at) => (at % 2 ? 0.034 : 0.021)));
  });
  const ribs = sides.flatMap(([, side]) => Array.from({ length: 6 }, (_, row) => {
    const [y, wide] = [1.46 - row * 0.05, [0.09, 0.125, 0.145, 0.15, 0.145, 0.125][row]];
    return tube("chest", Array.from({ length: 9 }, (_, at): Spot => { const turn = (at / 8) * (row > 4 ? 2.3 : 2.9); return [side * Math.sin(turn) * wide, y - turn * 0.028, -0.05 - Math.cos(turn) * 0.075 + 0.045 * (turn / 2.9)]; }), Array(9).fill(0.0125), { across: [0, 1, 0], sides: 6 });
  }).flat());
  const frame = [
    ...tube("chest", [[0, 1.43, 0.07], [0, 1.32, 0.09], [0, 1.22, 0.085]], [0.02, 0.026, 0.012], { flat: 0.5 }),
    ...ball("root", [0, 0.93, -0.03], 0.05, 0.07, 0.04, old),
    ...sides.flatMap(([, side]) => [
      ...tube("chest", [[side * 0.01, 1.45, 0.06], [side * 0.1, 1.475, 0.045], [side * 0.2, 1.45, 0]], [0.014, 0.012, 0.018], { across: [0, 1, 0] }),
      ...tube("chest", [[side * 0.18, 1.45, -0.06], [side * 0.13, 1.38, -0.095], [side * 0.09, 1.27, -0.1]], [0.03, 0.045, 0.006], { flat: 0.25 }),
      ...tube("root", [[side * 0.03, 0.88, -0.02], [side * 0.09, 0.93, 0.01], [side * 0.125, 1.0, 0], [side * 0.11, 1.045, -0.02]], [0.03, 0.045, 0.045, 0.008], { flat: 0.45 }),
    ]),
  ];
  const limbs = sides.flatMap(([name, side]) => [
    ...long(`arm${name}`, [side * 0.205, 1.44, -0.01], [side * 0.235, 1.14, -0.01], 0.021),
    ...long(`fore${name}`, [side * 0.225, 1.13, -0.01], [side * 0.238, 0.88, 0.02], 0.013), ...long(`fore${name}`, [side * 0.25, 1.12, -0.005], [side * 0.262, 0.88, 0.02], 0.012),
    ...ball(`hand${name}`, [side * 0.25, 0.835, 0.025], 0.018, 0.035, 0.035, old, 7),
    ...[-1.2, -0.4, 0.4, 1.2].flatMap((finger) => tube(`hand${name}`, [[side * 0.25, 0.815, 0.025 + finger * 0.02], [side * 0.258, 0.765, 0.03 + finger * 0.027], [side * 0.245, 0.7, 0.04 + finger * 0.029]], [0.01, 0.0095, 0.004], { sides: 5 })),
    ...long(`thigh${name}`, [side * 0.115, 0.93, 0], [side * 0.11, 0.51, 0.01], 0.028), ...long(`shin${name}`, [side * 0.11, 0.49, 0.01], [side * 0.11, 0.09, 0], 0.024),
    ...tube(`foot${name}`, [[side * 0.11, 0.04, -0.06], [side * 0.11, 0.055, 0], [side * 0.115, 0.03, 0.1], [side * 0.12, 0.015, 0.17]], [0.022, 0.034, 0.042, 0.02], { flat: 0.6 }),
  ]);
  return finish(seeds, [...skull, ...back, ...ribs, ...frame, ...limbs], BONY_TALL);
}

/// Плече, лікоть, зап'ясток і кінчик одного крила; корінь обох — між лопатками.
const WING_JOINTS: readonly Spot[] = [[0.06, 0, 0], [0.34, 0.22, -0.05], [0.66, 0.36, -0.03], [0.96, 0.34, -0.04]];
const WING_PARTS = ["arm", "fore", "hand"] as const;
const WING_SPAN = 2.7;
/// Три пояси пір'я: кут від прямовису назовні й довжина на початку та в кінці ланки.
const WING_ROWS = [
  { count: 5, turns: [-8, 6], longs: [0.24, 0.36] },
  { count: 8, turns: [6, 34], longs: [0.38, 0.42] },
  { count: 9, turns: [38, 104], longs: [0.4, 0.46] },
] as const;
/// Махові, великі криючі й малі: що коротший шар, то він товщий і світліший, тож виступає з обох боків крила.
const WING_LAYERS: readonly { share: number; thick: number; dyes: readonly [Dye, Dye] }[] = [
  { share: 1, thick: 0.008, dyes: [[0, 0, 0.15, 0.25], [0, 0, 0.15, 0.55]] },
  { share: 0.56, thick: 0.022, dyes: [[0.35, 0, 0.2, 0.55], [0.35, 0, 0.2, 0.85]] },
  { share: 0.28, thick: 0.034, dyes: [[0.9, 0, 0, 0.9], [0.8, 0, 0, 1]] },
];

/// Пернаті крила: пір'я трьома шарами на трьох суглобах.
export function growWings(): GrownBody {
  const { seeds, corners } = layWings();
  return finish(seeds, corners, WING_SPAN);
}

/// Малий птах: крила лежать рівно, дзьоб дивиться в +z.
export function growBird(): GrownBody {
  const dye: Dye = [0.5, 0, 0.2, 0.7];
  const { seeds, corners } = layWings();
  const tail = [-22, -11, 0, 11, 22].flatMap((degrees) => growFeather(0, 1, [0, -0.3, 0], degrees, 0.5, 0.012, 0, dye));
  const flat = [...corners, ...tail];
  new Set(flat.flatMap(({ spot, normal }) => [spot, normal])).forEach((way) => way.set(way.x, -way.z, way.y));
  const body = ([[-0.4, 0.02], [-0.24, 0.12], [0, 0.18], [0.2, 0.13], [0.3, 0.09], [0.4, 0.13], [0.5, 0.1], [0.56, 0.035]] as const).map(([ahead, wide]): Ring => ({ at: [0, ahead > 0.25 ? 0.05 : 0, ahead], wide, deep: wide, bone: 0 }));
  const beak = ([[0.54, 0.045], [0.72, 0.003]] as const).map(([ahead, wide]): Ring => ({ at: [0, 0.04, ahead], wide, deep: wide, bone: 0 }));
  const level = seeds.map(([name, parent, [x, y, z]]): BoneSeed => [name, parent, [x, -z, y]]);
  return finish(level, [...flat, ...loft(body, { dye }), ...loft(beak, { dye: [1, 0, 0, 0.4], sides: 5 })], WING_SPAN - 0.3);
}

function layWings(): { seeds: BoneSeed[]; corners: Corner[] } {
  const sides = [["L", 1], ["R", -1]] as const;
  const seeds: BoneSeed[] = [["root", null, [0, 0, 0]], ...sides.flatMap(([name, side]) => WING_PARTS.map((part, link): BoneSeed => {
    const [x, y, z] = WING_JOINTS[link];
    return [`${part}${name}`, link ? `${WING_PARTS[link - 1]}${name}` : "root", [x * side, y, z]];
  }))];
  const corners = sides.flatMap(([name, side]) => WING_PARTS.flatMap((part, link) => {
    const bone = seeds.findIndex(([own]) => own === `${part}${name}`);
    const [from, to] = [WING_JOINTS[link], WING_JOINTS[link + 1]];
    const { count, turns, longs } = WING_ROWS[link];
    const feathers = WING_LAYERS.flatMap(({ share, thick, dyes }) => Array.from({ length: count }, (_, at) => {
      const along = at / (count - 1);
      const root = [0, 1, 2].map((axis) => mix(from[axis], to[axis], along)) as unknown as Spot;
      return growFeather(bone, side, root, mix(turns[0], turns[1], along), mix(longs[0], longs[1], along) * share, thick, (at % 2) * 0.012, dyes[at % 2]);
    }).flat());
    const limb = loft([0, 0.5, 1].map((along): Ring => ({ at: [side * mix(from[0], to[0], along), mix(from[1], to[1], along), mix(from[2], to[2], along)], wide: mix(0.045, 0.025, (link + along) / 3), deep: 0.04, bone })), { dye: [1, 0, 0, 1], sides: 6 });
    return [...limb, ...feathers];
  }));
  return { seeds, corners };
}

function growFeather(bone: number, side: number, [x, y, z]: Spot, degrees: number, long: number, thick: number, shift: number, dye: Dye): Corner[] {
  const turn = (degrees * Math.PI) / 180;
  const [aside, down] = [Math.sin(turn) * side, -Math.cos(turn)];
  const rings = [[0, 0.03], [0.3, 0.06], [0.65, 0.056], [0.9, 0.034], [1, 0.003]].map(([share, wide], at): Ring => ({
    at: [x * side + aside * long * share, y + down * long * share, z - shift - 0.05 * share * share], wide, deep: at === 4 ? 0.002 : thick * (1 - share * 0.5), bone,
  }));
  return loft(rings, { dye, sides: 4, across: [-down, aside, 0], isFlat: true });
}
