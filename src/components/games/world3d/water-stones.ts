import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import type { TerrainPaint, WaterNode } from "@/rules/world3d/nodes";
import { SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { rotateFlat } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";
import { putReeds } from "./draw-trees";
import { createDice, mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";

/// Камінь, вищий за це, на мілині гравець прочитає як перешкоду, а правила про нього не знають.
export const LOW_STONE = 0.3;
const ABOVE_DEEP = 0.55;
const SWIM_METERS = SWIM_DEPTH_MM / 1000;
/// Крутіше за це пішки не стоять: там діє скеляста шкіра рельєфу.
const STEEP = 1.15;
const GROUP = 3;
const LOG_ROOM = 9;
const CLUSTER_ROOM = 6;
const GREEN: ReadonlySet<TerrainPaint> = new Set(["grass", "meadow", "earth", "mud", "moss", "autumn"]);
const TONES: readonly Tint[] = [[0.62, 0.6, 0.56], [0.5, 0.5, 0.5], [0.66, 0.58, 0.48], [0.42, 0.44, 0.42]];

export type Stone = { at: [x: number, y: number, z: number]; size: [wide: number, high: number, deep: number]; yaw: number; lean: number; moss: number; tint: Tint; seed: number };
type Tube = { path: [number, number, number][]; radii: number[]; seed: number };
type Tuft = { at: [number, number, number]; seed: number };
/// Що струмінь мусить обійти: коло на рівні води.
export type Obstacle = { x: number; z: number; reach: number };
export type Shore = { stones: Stone[]; roots: Tube[]; logs: Tube[]; tufts: Tuft[]; obstacles: Obstacle[] };

type Bank = { depth: number; steep: number; away: number; lead: [number, number] };

/// Глибина, крутизна дна й відстань до ватерлінії: додатна у воді, відʼємна на суші. lead дивиться в глибину.
export function readBank(ground: Ground, level: number, x: number, z: number): Bank | null {
  const [here, left, right, back, front] = [[0, 0], [-0.4, 0], [0.4, 0], [0, -0.4], [0, 0.4]].map(([byX, byZ]) => ground.findHeight(x + byX, z + byZ));
  if (here === null || left === null || right === null || back === null || front === null) return null;
  const [slopeX, slopeZ] = [(right - left) / 0.8, (front - back) / 0.8];
  const steep = Math.hypot(slopeX, slopeZ);
  return { depth: level - here, steep, away: (level - here) / Math.max(0.05, steep), lead: [-slopeX / Math.max(1e-3, steep), -slopeZ / Math.max(1e-3, steep)] };
}

/// Найвища дозволена верхівка каменя над поверхнею води: де пливуть чи де круча — вища, де йдуть — низько над дном.
export function findTopLimit({ depth, steep }: Pick<Bank, "depth" | "steep">): number {
  if (steep > STEEP) return 0.6;
  return depth >= SWIM_METERS - 0.05 ? ABOVE_DEEP : LOW_STONE - depth;
}

/// Усе, що лежить у воді й на її краю. Кожна клітинка світу вирішує сама, тож правка в одному місці не пересаджує решту.
export const furnishShore = (node: WaterNode, ground: Ground, falls: readonly WaterNode[] = []): Shore => finishSteps(stepShore(node, ground, falls));

export function* stepShore(node: WaterNode, ground: Ground, falls: readonly WaterNode[]): Steps<Shore> {
  const shore: Shore = { stones: [], roots: [], logs: [], tufts: [], obstacles: [] };
  const level = node.at[1] / 1000;
  const isOver = createCover(node);
  const lips = falls.map(createCover);
  yield* eachCell(node, 1, (column, row) => {
    const dice = seedCell(column, row, 17);
    const [x, z] = [column + dice.roll(), row + dice.roll()];
    const bank = isOver(x, z, 0.6) && !lips.some((isUnder) => isUnder(x, z, 1.6)) ? readBank(ground, level, x, z) : null;
    if (!bank || bank.away < -0.9) return;
    if (Math.abs(bank.away) < 0.9) dressBank(shore, ground, { x, z, level, bank, dice }, node.style === "still");
  });
  if (node.style !== "river") return shore;
  const readOpen: ReadOpen = (x, z) => (isOver(x, z, -0.2) && !lips.some((isUnder) => isUnder(x, z, 1.6)) ? readBank(ground, level, x, z) : null);
  yield* eachCell(node, CLUSTER_ROOM, (column, row) => putCluster(shore, readOpen, level, seedCell(column, row, 53), column * CLUSTER_ROOM, row * CLUSTER_ROOM));
  yield* eachCell(node, LOG_ROOM, (column, row) => putLog(shore, ground, isOver, level, seedCell(column, row, 71), column * LOG_ROOM, row * LOG_ROOM));
  return shore;
}

type Place = { x: number; z: number; level: number; bank: Bank; dice: Dice };

type ReadOpen = (x: number, z: number) => Bank | null;

/// Валуни стоять гуртами: одна велика брила, довкола менші; між гуртами — чисте плесо.
function putCluster(shore: Shore, readOpen: ReadOpen, level: number, dice: Dice, fromX: number, fromZ: number) {
  if (dice.roll() > 0.72) return;
  const spots = Array.from({ length: 6 }, () => ({ x: fromX + dice.roll() * CLUSTER_ROOM, z: fromZ + dice.roll() * CLUSTER_ROOM }));
  const wet = spots.map((spot) => ({ ...spot, bank: readOpen(spot.x, spot.z) })).filter(({ bank }) => bank && bank.depth > 0.12);
  if (!wet.length) return;
  const deep = wet.filter(({ bank }) => isDeep(bank));
  const room = deep.length ? deep : wet;
  const isByBank = dice.roll() < 0.7;
  const { x, z, bank } = isByBank ? room.reduce((best, spot) => (spot.bank!.away < best.bank!.away ? spot : best)) : room[0];
  const main = dice.between(2, 3.4);
  putBoulder(shore, bank, { x, z, level, wide: main, dice });
  const [middling, small] = [1 + Math.floor(dice.roll() * 2), 2 + Math.floor(dice.roll() * 4)];
  for (let left = middling + small; left > 0; left -= 1) {
    const wide = left > small ? main * dice.between(0.38, 0.52) : dice.between(0.3, 0.62);
    const away = left > small ? main * 0.5 + wide * dice.between(0.35, 0.6) : main * dice.between(0.6, 1.1);
    const around = Array.from({ length: 6 }, () => dice.roll() * 6.283).map((turn) => ({ x: x + Math.sin(turn) * away, z: z + Math.cos(turn) * away }));
    const seat = around.find((spot) => isDeep(readOpen(spot.x, spot.z))) ?? around[0];
    putBoulder(shore, readOpen(seat.x, seat.z), { ...seat, level, wide, dice });
  }
}

const isDeep = (bank: Bank | null) => !!bank && bank.depth >= SWIM_METERS - 0.05;

function putBoulder(shore: Shore, bank: Bank | null, { x, z, level, wide, dice }: Omit<Place, "bank"> & { wide: number }) {
  if (!bank || bank.depth < 0.12) return;
  const top = Math.min(findTopLimit(bank), wide * 0.4) - dice.roll() ** 2 * (isDeep(bank) ? 0.2 : 0.1);
  addStone(shore, { x, z, level, wide, top, sunk: isDeep(bank) ? Math.min(1.2, Math.max(0.6, wide * 0.8)) : wide * 0.45, dice });
}

/// Група займає три метри берега: каміння, коріння, осока або нічого — тому рівного канта не виходить.
function dressBank(shore: Shore, ground: Ground, place: Place, isStill: boolean) {
  const { x, z, level, bank, dice } = place;
  const choice = seedCell(Math.floor(x / GROUP), Math.floor(z / GROUP), 41).roll();
  const paint = ground.findPaint(x - bank.lead[0], z - bank.lead[1]);
  const isGreen = !!paint && GREEN.has(paint);
  if (isStill && !isGreen) return;
  if (choice < 0.46 || !isGreen) {
    if (choice > 0.72 || dice.roll() > 0.62) return;
    if (bank.steep > STEEP) return putFootStone(shore, ground, place);
    for (let left = 1 + Math.floor(dice.roll() * 3); left > 0; left -= 1) putBankStone(shore, ground, { ...place, x: x + dice.between(-0.5, 0.5), z: z + dice.between(-0.5, 0.5) });
  } else if (choice < 0.66) {
    if (dice.roll() < 0.3 && bank.steep > 0.4) putRoots(shore, ground, place);
  } else if (choice < 0.88 && dice.roll() < 0.5 && bank.away > -0.5 && bank.depth < 0.35) shore.tufts.push({ at: [x, level - bank.depth, z], seed: dice.roll() * 1e6 });
}

/// Під кручею брила стоїть на самому урізі води, відсунута за скелясту шкіру: рівна лінія стінки рветься.
function putFootStone(shore: Shore, ground: Ground, { x, z, level, bank, dice }: Place) {
  const wide = 0.5 + dice.roll() ** 2 * 1.5;
  const out = 0.2 + wide * 0.2 - bank.away;
  const [toX, toZ] = [x + bank.lead[0] * out, z + bank.lead[1] * out];
  const foot = readBank(ground, level, toX, toZ);
  if (foot) addStone(shore, { x: toX, z: toZ, level, wide, top: Math.min(findTopLimit(foot), wide * dice.between(0.15, 0.5)), sunk: wide * 0.6, dice });
}

function putBankStone(shore: Shore, ground: Ground, { x, z, level, dice }: Place) {
  const bank = readBank(ground, level, x, z);
  if (!bank) return;
  const wide = 0.22 + dice.roll() ** 2.2 * (bank.steep > STEEP ? 1.5 : 0.95);
  addStone(shore, { x, z, level, wide, top: Math.min(findTopLimit(bank), wide * 0.55 - bank.depth), sunk: wide * 0.45, dice });
}

type Boulder = { x: number; z: number; level: number; wide: number; top: number; sunk: number; dice: Dice };

function addStone(shore: Shore, { x, z, level, wide, top, sunk, dice }: Boulder) {
  const [high, deep] = [Math.max(0.12, sunk) + wide * 0.35, wide * dice.between(0.65, 1.05)];
  const tint = mixTint(TONES[Math.floor(dice.roll() * TONES.length)], dice.between(0.75, 1.1));
  shore.stones.push({ at: [x, level + top - high / 2, z], size: [wide, high, deep], yaw: dice.roll() * 6.283, lean: dice.between(-0.16, 0.16), moss: wide > 0.7 && dice.roll() < 0.5 ? 0.12 : 0.03, tint, seed: dice.roll() * 1e6 });
  if (top > 0.02) shore.obstacles.push({ x, z, reach: ((wide + deep) / 4) * 0.86 * Math.sqrt(1 - Math.max(0, 1 - (2 * top) / high) ** 2) });
}

/// Коріння звисає з кручі у воду.
function putRoots(shore: Shore, ground: Ground, { x, z, level, bank, dice }: Place) {
  const [leadX, leadZ] = bank.lead;
  for (let left = 2 + Math.floor(dice.roll() * 3); left > 0; left -= 1) {
    const [shift, reach, radius] = [dice.between(-0.6, 0.6), dice.between(0.35, 0.9), dice.between(0.025, 0.06)];
    const path = [-0.7, -0.3, 0.1, 0.55, 1].map((share, step): [number, number, number] => {
      const [out, aside] = [-bank.away + share * reach + 0.1, shift + Math.sin(step * 1.7 + shift * 9) * 0.12];
      const [toX, toZ] = [x + leadX * out - leadZ * aside, z + leadZ * out + leadX * aside];
      return [toX, Math.max((ground.findHeight(toX, toZ) ?? level) + (step === 0 ? -0.04 : radius * 0.8), step === 4 ? -99 : level - 0.35 * share), toZ];
    });
    shore.roots.push({ path, radii: [radius, radius * 1.15, radius * 0.9, radius * 0.6, radius * 0.25], seed: dice.roll() * 1e6 });
  }
}

/// Колода плаває лише там, де глибоко; одним кінцем може лежати на кручі.
function putLog(shore: Shore, ground: Ground, isOver: Cover, level: number, dice: Dice, fromX: number, fromZ: number) {
  if (dice.roll() > 0.6) return;
  for (let attempt = 0; attempt < 14; attempt += 1) {
    const [x, z, turn, half, radius] = [fromX + dice.roll() * LOG_ROOM, fromZ + dice.roll() * LOG_ROOM, dice.roll() * 6.283, dice.between(1, 1.9), dice.between(0.13, 0.2)];
    const spots = [-1, -0.5, 0, 0.5, 1].map((share) => [x + Math.sin(turn) * half * share, z + Math.cos(turn) * half * share] as const);
    const banks = spots.map(([atX, atZ]) => readBank(ground, level, atX, atZ));
    if (!banks.every((bank) => bank && bank.depth > 0.35 && findTopLimit(bank) >= 0.2) || !spots.every(([atX, atZ]) => isOver(atX, atZ, -0.3)) || !banks.some((bank) => bank!.away < 1.4)) continue;
    const tilt = dice.between(-0.05, 0.1);
    shore.logs.push({ path: spots.map(([atX, atZ], step) => [atX, level + (step - 2) * 0.5 * tilt - 0.02, atZ]), radii: [radius, radius * 1.04, radius * 0.96, radius * 0.9, radius * 0.8], seed: dice.roll() * 1e6 });
    spots.forEach(([atX, atZ]) => shore.obstacles.push({ x: atX, z: atZ, reach: radius * 1.2 }));
    return;
  }
}

const BARE: Shore = { stones: [], roots: [], logs: [], tufts: [], obstacles: [] };
/// Кожна річ берега окремо: що не зрушило, після правки не ліпиться знову.
export const splitShore = ({ stones, roots, logs, tufts }: Shore): Shore[] => [...stones.map((stone) => ({ ...BARE, stones: [stone] })), ...roots.map((root) => ({ ...BARE, roots: [root] })), ...logs.map((log) => ({ ...BARE, logs: [log] })), ...tufts.map((tuft) => ({ ...BARE, tufts: [tuft] }))];

export function drawShore(writer: MeshWriter, { stones, roots, logs, tufts }: Shore) {
  for (const { at, size, yaw, lean, moss, tint, seed } of stones) {
    const wide = Math.max(size[0], size[1]);
    writer.use({ layer: "rock", tint, moss }).at(...at, () => writer.boulder([0, 0, 0], size, createDice(seed), findDetail(wide, writer.isLight), wide > 0.9), yaw, 0, lean);
  }
  for (const { path, radii } of roots) writer.use({ layer: "bark", tint: [0.5, 0.4, 0.32] }).tube(path, radii, 5, { capStart: false, capEnd: false });
  for (const { path, radii } of logs) writer.use({ layer: "bark", tint: [0.42, 0.36, 0.3], moss: 0.1 }).tube(path, radii, 9);
  for (const { at, seed } of tufts) {
    const dice = createDice(seed);
    putReeds(writer, dice, { at: [at[0], at[1] - 0.05, at[2]], spread: 0.16, high: dice.between(0.45, 0.95), blades: writer.isLight ? 7 : 12, heads: 0, tone: [0.5, 0.72, 0.3] });
  }
}

const findDetail = (wide: number, isLight: boolean) => (wide > 2.8 && !isLight ? 3 : wide > (isLight ? 0.9 : 1.4) ? 2 : 1);

type Cover = (x: number, z: number, margin: number) => boolean;
function createCover({ at, size, yaw }: WaterNode): Cover {
  return (x, z, margin) => {
    const local = rotateFlat(x - at[0] / 1000, z - at[2] / 1000, -yaw);
    return Math.abs(local.x) < size[0] / 2000 + margin && Math.abs(local.z) < size[2] / 2000 + margin;
  };
}

function* eachCell({ at, size }: WaterNode, step: number, visit: (column: number, row: number) => void): Steps<void> {
  const reach = Math.hypot(size[0], size[2]) / 2000 + 1;
  const [fromX, toX, fromZ, toZ] = [at[0] / 1000 - reach, at[0] / 1000 + reach, at[2] / 1000 - reach, at[2] / 1000 + reach].map((value) => Math.floor(value / step));
  for (let row = fromZ; row <= toZ; row += 1, yield) for (let column = fromX; column <= toX; column += 1) visit(column, row);
}

const seedCell = (column: number, row: number, salt: number) => createDice((Math.imul(column, 73856093) ^ Math.imul(row, 19349663) ^ Math.imul(salt, 83492791)) >>> 0);
