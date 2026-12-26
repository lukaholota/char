import type { Vector3 } from "three";
import type { RoofNode } from "@/rules/world3d/nodes";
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
  const run = node.shape === "hip" ? Math.min(width, depth) / 2 : node.shape === "gable" ? depth / 2 : depth;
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
