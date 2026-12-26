import { MathUtils, Vector3 } from "three";
import type { BeamStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow, EffectStage } from "./effect-stage";
import type { Ribbon } from "./effect-ribbons";

const SWING_SECONDS = 0.2;
const COIL_RADIUS = 0.3;
const COIL_HALVES = 4;
/// Наскільки лоза підтягує впійману ціль за собою: лише сам кінець, тіло рухає правило.
const PULL_METERS = 0.45;

/// Лоза летить збоку широкою дугою, хльоскає, обвиває влучене тіло й натягується до руки.
export function lashVine(stage: EffectStage, { roll, colors, findPalm, marks, isCalm }: EffectShow, step: BeamStep, to: Vector3, bornAt: number, side: Vector3) {
  const { ribbons } = stage;
  const lasts = step.lasts / 1000;
  const isCaught = marks.find(({ point }) => point === to)?.target?.outcome !== "miss";
  const draw = (points: Ribbon["points"], look: Partial<Ribbon>) => ribbons.draw({ mode: "seam", points, bornAt, travel: 0.16, lasts, seed: roll(), width: step.width, jag: -2.4, dark: 1, glow: 0.42, ...look }, colors.core, colors.edge);
  const bend = (time: number): Ribbon["points"] => {
    const swing = isCalm ? 0 : 1 - MathUtils.smoothstep(time, 0, SWING_SECONDS);
    const ripple = isCalm ? 0 : Math.sin(time * 22) * 0.14 * Math.exp(-time * 4);
    const from = findPalm();
    const tip = to.clone().lerp(from, isCaught ? (MathUtils.smoothstep(time, 0.4, 0.7) * PULL_METERS) / Math.max(1, to.distanceTo(from)) : 0).addScaledVector(side, swing * 1.7);
    const place = (share: number, sway: number, lift: number) => from.clone().lerp(tip, share).addScaledVector(side, sway).setY(MathUtils.lerp(from.y, tip.y, share) + lift);
    const slack = isCaught ? 1 - 0.45 * MathUtils.smoothstep(time, 0.4, 0.7) : 1;
    return [from, place(0.3, swing * 1.5 + ripple + 0.6 * slack, 0.3 * swing + 0.3 * slack), place(0.68, swing * 1.1 - ripple * 1.4 - 0.55 * slack, 0.5 * swing - 0.75 * slack), tip];
  };
  const index = draw(bend(0), {});
  stage.follow({ until: bornAt + lasts, step: (now) => bend(Math.max(0, now - bornAt)).forEach(({ x, y, z }, at) => ribbons.move(index, (["iA", "iB", "iC", "iD"] as const)[at], x, y, z)) });
  if (isCaught) coilAround(draw, to, bornAt + SWING_SECONDS - 0.02);
}

function coilAround(draw: (points: Ribbon["points"], look: Partial<Ribbon>) => void, to: Vector3, bornAt: number) {
  for (let half = 0; half < COIL_HALVES; half += 1) {
    const turn = half % 2 ? -1 : 1;
    const place = (x: number, z: number, share: number) => new Vector3(to.x + x * COIL_RADIUS * turn, to.y + 0.16 - (half + share) * 0.11, to.z + z * COIL_RADIUS * turn);
    draw([place(1, 0, 0), place(1, 1.33, 0.33), place(-1, 1.33, 0.66), place(-1, 0, 1)], { bornAt: bornAt + half * 0.05, travel: 0.07, width: 0.07, lasts: 1.5 });
  }
}

/// Чорний промінь: темна серцевина, вузька облямівка й два тонкі пасма довкола.
export function drawVoid({ ribbons }: EffectStage, { from, colors, roll }: EffectShow, step: BeamStep, to: Vector3, bornAt: number, side: Vector3, up: Vector3) {
  const place = (share: number, turn: number, wide: number) => from.clone().lerp(to, share).addScaledVector(side, Math.cos(turn) * wide).addScaledVector(up, Math.sin(turn) * wide);
  const draw = (points: Ribbon["points"], look: Partial<Ribbon>) => ribbons.draw({ mode: "bolt", points, bornAt, travel: 0.1, lasts: step.lasts / 1000, seed: roll(), width: step.width, jag: 0.03, dark: 1, glow: 1.6, ends: [1, 1], ...look }, colors.dark, colors.core);
  draw([from, place(0.33, 0, 0), place(0.66, 0, 0), to], {});
  for (const turn of [0.6, 3.7]) draw([from, place(0.33, turn, 0.22), place(0.66, turn + 2, 0.22), to], { width: step.width * 0.35, jag: 0.16, dark: 0, glow: 1.2 });
}
