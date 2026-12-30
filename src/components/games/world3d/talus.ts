import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import type { TerrainNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import { isInCut, type Ground } from "./build-terrain";
import type { CoverName } from "./cover-species";
import type { Plant } from "./foliage";
import { createDice } from "./mesh-writer";

/// Осип іде купами: одна на такий квадрат, метри.
const HEAP = 3.4;
const STEEP = 1.15;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
type Foot = { x: number; z: number; toWall: readonly [number, number]; rise: number; rank: number };

/// Камінь на схилі сідає за нижнім краєм, інакше під ним видно щілину.
export const findLowest = (ground: Ground, x: number, y: number, z: number) => Math.min(y, ...SIDES.map(([dx, dz]) => Math.max(y - 0.4, ground.findHeight(x + dx * 0.7, z + dz * 0.7) ?? y)));

/// Глибше за це камінь не видно й крізь прозору воду при березі, метри.
const SEEN_DEPTH = 2;
export const isDrowned = ({ waters }: Ground, { x, y, z, size }: Pick<Plant, "x" | "y" | "z" | "size">, depth = SEEN_DEPTH) =>
  waters.some(({ at, size: [wide, , long], yaw, style }) => {
    const local = rotateFlat(x - at[0] / 1000, z - at[2] / 1000, -yaw);
    return style !== "fall" && y + size * 0.3 < at[1] / 1000 - depth && Math.abs(local.x) < wide / 2000 && Math.abs(local.z) < long / 2000;
  });

const seedAt = (x: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0;

/// Вище за це осип уже не більшає, метри.
const FULL_RISE = 3.5;

/// Під кожною стіною: брила при самій скелі, кілька каменів перед нею й дрібнота далі. Вище коліна лише брила, і вона наполовину в стіні.
export const strewTalus = (ground: Ground, share = 1) => finishSteps(strewTalusSteps(ground, share));
export function* strewTalusSteps(ground: Ground, share: number): Steps<Plant[]> {
  const feet = new Map<string, Foot>();
  for (const node of ground.terrains)
    for (let row = 0; row < node.rows; row += 1) {
      for (const foot of listFeet(ground, node, row)) {
        const key = `${Math.floor(foot.x / HEAP)}:${Math.floor(foot.z / HEAP)}`;
        if (foot.rank < (feet.get(key)?.rank ?? Infinity)) feet.set(key, foot);
      }
      yield;
    }
  const plants: Plant[] = [];
  for (const foot of feet.values()) {
    plants.push(...pileHeap(ground, foot, share));
    yield;
  }
  return plants;
}

function* listFeet(ground: Ground, node: TerrainNode, row: number): Generator<Foot> {
  const cell = node.cell / 1000;
  const read = (x: number, z: number) => ground.findHeight(x, z);
  for (let column = 0; column < node.columns; column += 1) {
    const [x, z] = [node.at[0] / 1000 + (column + 0.5) * cell, node.at[2] / 1000 + (row + 0.5) * cell];
    const here = read(x, z) ?? 0;
    const toWall = SIDES.find(([dx, dz]) => (read(x + dx * cell * 1.45, z + dz * cell * 1.45) ?? here) - (read(x + dx * cell * 0.55, z + dz * cell * 0.55) ?? here) > STEEP * 0.9 * cell);
    if (!toWall || SIDES.some(([dx, dz]) => Math.abs((read(x + dx * cell * 0.45, z + dz * cell * 0.45) ?? here) - here) > 0.4 * cell)) continue;
    const { bare, sheltered } = ground.map!.readTraits(x, z);
    if (bare > 0.6 || sheltered > 0.3 || isInCut(ground.cuts, x + toWall[0] * cell, here + 0.5, z + toWall[1] * cell)) continue;
    const rise = Math.max(...[1.5, 2.5, 3.5].map((far) => (read(x + toWall[0] * cell * far, z + toWall[1] * cell * far) ?? here) - here));
    yield { x: x + toWall[0] * cell * 0.5, z: z + toWall[1] * cell * 0.5, toWall, rise, rank: createDice(seedAt(Math.round(x * 2), Math.round(z * 2))).roll() };
  }
}

function pileHeap(ground: Ground, foot: Foot, share: number): Plant[] {
  const dice = createDice(seedAt(Math.round(foot.x * 20), Math.round(foot.z * 20)));
  const [wallX, wallZ] = foot.toWall;
  const might = 0.35 + 0.65 * Math.min(1, foot.rise / FULL_RISE);
  /// Брила є не всюди, а дрібнота зсунута вбік: інакше під стіною стояв би ряд однакових «квіток».
  const [hasBoulder, drift] = [dice.roll() < 0.6, dice.between(-1.4, 1.4)];
  const put = (name: CoverName, out: number, aside: number, size: number): Plant[] => {
    const [x, z] = [foot.x - wallX * out + wallZ * aside, foot.z - wallZ * out + wallX * aside];
    const [y, soil] = [ground.findHeight(x, z), ground.findPaint(x, z)];
    if (y === null || !soil || (out > 0 && ground.map!.readTraits(x, z).bare > 0.6)) return [];
    return [{ name, x, y: findLowest(ground, x, y, z), z, soil, biome: ground.findGrowth(x, z).biome, turn: dice.roll() * 6.283, size, squeeze: dice.between(0.8, 1.2), stretch: dice.between(0.75, 1.3), tone: dice.between(0.85, 1.12), dry: 0, reach: 110 }];
  };
  const listMany = (count: number, name: CoverName, findPlace: () => readonly [out: number, aside: number, size: number]) => Array.from({ length: count }, () => put(name, ...findPlace())).flat();
  return [
    ...(hasBoulder ? put("boulder", -0.25, 0, dice.between(0.7, 1.5) * might) : []),
    ...listMany(Math.round(dice.between(2, 5) * share), "rubble", () => [dice.between(-0.1, 0.4) + dice.roll() ** 2 * 1.8, drift + dice.between(-1.9, 1.9), dice.between(0.18, 0.62) * (hasBoulder ? 1 : 1.25)]),
    ...listMany(Math.round(dice.between(3, 7) * share), "stones", () => [dice.roll() ** 1.8 * 3.6, drift + dice.between(-2.2, 2.2), dice.between(0.5, 1.4)]),
  ];
}

const TURF: ReadonlySet<string> = new Set(["grass", "meadow", "moss", "autumn"]);
const LIP_PLANTS: readonly CoverName[] = ["short", "lush", "dry", "short", "lush", "stones"];

/// Трава звисає через кромку урвища: рівного краю там, де луг обривається скелею, не видно.
export const fringeRims = (ground: Ground, share = 1) => finishSteps(fringeRimsSteps(ground, share));
export function* fringeRimsSteps(ground: Ground, share: number): Steps<Plant[]> {
  const plants: Plant[] = [];
  for (const node of ground.terrains) {
    const cell = node.cell / 1000;
    for (let row = 0; row < node.rows; row += 1) {
      for (let column = 0; column < node.columns; column += 1) {
        const [x, z] = [node.at[0] / 1000 + (column + 0.5) * cell, node.at[2] / 1000 + (row + 0.5) * cell];
        const [y, soil] = [ground.findHeight(x, z), ground.findPaint(x, z)];
        const isLevel = y !== null && SIDES.every(([dx, dz]) => Math.abs((ground.findHeight(x + dx * cell * 0.45, z + dz * cell * 0.45) ?? y) - y) < 0.4 * cell);
        if (!isLevel || !soil || !TURF.has(soil)) continue;
        const dice = createDice(seedAt(Math.round(x * 20), Math.round(z * 20)));
        for (const [dx, dz] of SIDES) {
          if (y - (ground.findHeight(x + dx * cell * 1.45, z + dz * cell * 1.45) ?? y) < STEEP * cell || isInCut(ground.cuts, x + dx * cell, y - 0.5, z + dz * cell)) continue;
          const { bare, sheltered } = ground.map!.readTraits(x, z);
          if (bare > 0.6 || sheltered > 0.3) continue;
          for (let left = Math.round(cell * 6 * share); left > 0; left -= 1) {
            const [along, over] = [dice.between(-0.5, 0.5) * cell, 0.5 * cell + dice.between(-0.3, 0.28)];
            const place = [x + dx * over + dz * along, z + dz * over + dx * along] as const;
            plants.push({ name: LIP_PLANTS[Math.floor(dice.roll() * LIP_PLANTS.length)], x: place[0], y: y - Math.max(0, over - 0.5 * cell) * 0.5 - 0.03, z: place[1], soil, biome: ground.findGrowth(x, z).biome, turn: dice.roll() * 6.283, size: dice.between(0.5, 1.15), squeeze: dice.between(0.7, 1.3), stretch: dice.between(0.75, 1.3), tone: dice.between(0.8, 1.05), dry: 0.2, reach: 75 });
          }
        }
      }
      yield;
    }
  }
  return plants;
}
