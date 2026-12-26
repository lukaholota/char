import { Vector3 } from "three";
import type { RoofNode } from "@/rules/world3d/nodes";
import { buildRoofSlopes, type RoofSlope } from "@/rules/world3d/roof-shape";
import { rotateFlat } from "@/rules/world3d/units";
import { createDice, hashText } from "./mesh-writer";

const M = 0.001;
/// Частка прольоту між опорами, на яку просів хребет: солома важча й лежить на тонших жердинах.
const [WOODEN_SAG, STRAW_SAG] = [[0.017, 0.022], [0.027, 0.034]] as const;
/// Хвиля живе на звисі й згасає, не дійшовши до стіни.
const WAVE_REACH = 0.42;
const WAVE_HEIGHT = 0.045;
/// Звис радше обвисає, ніж задирається: піднятий край відкрив би щілину над стіною.
const WAVE_DROP = 0.022;
const STRAIGHT_END = 0.7;

/// Накриття лежить поверх площини правил. Пари: метри від гребеня й товщина; солому при самому гребені накриває валок.
const STRAW_COVER = [[0.35, 0.35], [0.75, 0.35], [1, 0.25]] as const;
const BOARD_COVER = [[0, 0.11], [0.2, 0.1], [0.4, 0.06]] as const;
const ROLL_HALF = 0.15;

type Move = (point: Vector3) => void;

/// Старий дах просів між торцями й стиками, але самі торці, стики й верх стін на місці. joints — де хребет щось тримає, уздовж X у міліметрах.
export function createRoofBend(node: Pick<RoofNode, "id" | "size" | "shape" | "material">, joints: readonly number[] = []): { sag: Move; wave: Move } {
  const [width, rise, depth] = node.size.map((size) => size * M);
  const dice = createDice(hashText(`${node.id}:bend`));
  const [least, most] = node.material === "thatch" ? STRAW_SAG : WOODEN_SAG;
  const [share, shift] = [dice.between(least, most), dice.roll() * 20];
  /// Найнижче місце рідко буває точно посередині.
  const lean = dice.between(0.8, 1.25);
  const props = [-width / 2, ...joints.map((x) => x * M), width / 2].sort((left, right) => left - right);
  const findSag = (x: number) => {
    const next = props.findIndex((prop) => prop >= x);
    if (next < 1) return 0;
    const span = props[next] - props[next - 1];
    const along = ((x - props[next - 1]) / Math.max(0.001, span)) ** lean;
    return share * span * 4 * along * (1 - along);
  };
  const run = findRun(node);
  const waveTop = Math.max(0.001, (WAVE_REACH * rise) / run);
  const sag: Move = (point) => {
    const height = Math.min(1, Math.max(0, point.y / Math.max(0.001, rise)));
    /// Верхній край односхилого лежить на стіні, тож просідає середина.
    point.y -= findSag(point.x) * (node.shape === "shed" ? 2.4 * height * (1 - height) : height);
  };
  const wave: Move = (point) => {
    const hold = Math.max(0, 1 - Math.max(0, point.y) / waveTop) ** 2;
    if (!hold) return;
    const end = node.shape === "hip" ? 1 : Math.min(1, Math.max(0, (width / 2 - Math.abs(point.x)) / STRAIGHT_END));
    const roll = Math.sin(point.x * 1.7 + shift) + Math.sin(point.z * 1.9 + shift * 2) * 0.7 + Math.sin((point.x + point.z) * 4.3 + shift * 3) * 0.45;
    point.y += hold * end * ((roll / 1.6) * WAVE_HEIGHT - WAVE_DROP);
  };
  return { sag, wave: (point) => { sag(point); wave(point); } };
}

export const findTopSlope = (slopes: readonly RoofSlope[]) => slopes.reduce((best, slope) => (slope.halfRidge > best.halfRidge ? slope : best));

/// Соломʼяний валок на гребені: той самий для малюнка й для ніг, що на ньому стоять.
export function listRollSpots(id: string, half: number): { x: number; y: number; z: number; radius: number }[] {
  const dice = createDice(hashText(`${id}:roll`));
  const steps = Math.max(2, Math.round((half * 2) / 0.8));
  return Array.from({ length: steps + 1 }, (_, index) => ({ x: -half - 0.05 + ((half * 2 + 0.1) * index) / steps, y: 0.19 + dice.between(-0.035, 0.045), z: dice.between(-0.05, 0.05), radius: dice.between(0.17, 0.245) }));
}

const findRun = ({ size: [width, , depth], shape }: Pick<RoofNode, "size" | "shape">) => (shape === "hip" ? Math.min(width, depth) / 2 : shape === "gable" ? depth / 2 : depth) * M;

type Pairs = readonly (readonly [number, number])[];

function readAlong(pairs: Pairs, at: number): number {
  const next = pairs.findIndex(([spot]) => spot > at);
  if (next < 1) return pairs[next ? pairs.length - 1 : 0][1];
  const [[from, before], [to, after]] = [pairs[next - 1], pairs[next]];
  return before + ((after - before) * (at - from)) / (to - from);
}

/// Товщина накриття в точці даху: away — метри вниз від гребеня.
function createCover(node: RoofNode): (x: number, z: number, away: number) => number {
  if (node.material !== "thatch") return (_x, _z, away) => readAlong(BOARD_COVER, away);
  const top = findTopSlope(buildRoofSlopes(node));
  if (node.shape === "shed" || !top.halfRidge) return (_x, _z, away) => readAlong(STRAW_COVER, away);
  const { x: alongX, z: alongZ } = rotateFlat(1, 0, top.yaw);
  const roll = listRollSpots(node.id, top.halfRidge * M).map(({ x, y, radius }) => [x, y + radius] as const);
  return (x, z, away) => (away < STRAW_COVER[0][0] ? readAlong([[ROLL_HALF, readAlong(roll, x * alongX + z * alongZ)], ...STRAW_COVER], away) : readAlong(STRAW_COVER, away));
}

/// На скільки метрів намальований верх даху вищий за поверхню правил (мінус — нижчий) у точці світу в міліметрах: туди стає фігурка.
export function createRoofTop(node: RoofNode, joints: readonly number[]): (x: number, z: number) => number {
  if (node.shape === "vault") return () => 0;
  const [width, rise, depth] = node.size.map((size) => size * M);
  const run = findRun(node);
  const { sag } = createRoofBend(node, joints);
  const findCover = createCover(node);
  return (worldX, worldZ) => {
    const flat = rotateFlat(worldX - node.at[0], worldZ - node.at[2], -node.yaw);
    const [x, z] = [flat.x * M, flat.z * M];
    const [fromEnd, fromEave] = [width / 2 - Math.abs(x), depth / 2 - Math.abs(z)];
    if (fromEnd < 0 || fromEave < 0) return 0;
    const inward = node.shape === "shed" ? z + depth / 2 : node.shape === "hip" ? Math.min(fromEnd, fromEave) : fromEave;
    const level = (rise * inward) / run;
    const spot = new Vector3(x, level, z);
    sag(spot);
    return spot.y - level + findCover(x, z, node.shape === "shed" ? Infinity : run - inward);
  };
}
