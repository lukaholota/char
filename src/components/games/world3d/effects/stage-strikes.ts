import { Vector3 } from "three";
import type { SlashStep } from "@/rules/world3d/spells/effect-steps";
import { SHAFT_FALLS_MS } from "@/rules/world3d/spells/effect-timing";
import type { EffectShow, EffectStage } from "./effect-stage";
import { findFrame } from "./stage-bodies";
import type { RibbonMode } from "./effect-ribbons";

/// Попереду тіла, щоб слід не ховався в ньому.
const SKIN = 0.24;
/// Сонце лежить рівно: з висоти видно всі його промені.
const LEVEL = { way: new Vector3(0, 0, 1), side: new Vector3(1, 0, 0), up: new Vector3(0, 1, 0) };
type Spot = (across: number, rise: number, depth: number) => Vector3;
type Streak = { isWound?: boolean; points: readonly [Vector3, Vector3, Vector3, Vector3]; width: number; glow?: number; travel?: number; mode?: RibbonMode; jag?: number; dark?: number };

const STREAKS: Readonly<Record<SlashStep["form"], (place: Spot, roll: () => number) => Streak[]>> = {
  cut: (place, roll) => {
    const [side, tilt] = [roll() > 0.5 ? 1 : -1, 0.6 + roll() * 0.4];
    const sweep = (lift: number) => [place(-1.1 * side, tilt + lift, SKIN - 0.25), place(-0.4 * side, 0.45 * tilt + lift, SKIN + 0.3), place(0.4 * side, -0.35 * tilt + lift, SKIN + 0.3), place(1.1 * side, -tilt + lift, SKIN - 0.25)] as const;
    return [{ points: sweep(0), width: 0.12, travel: 0.07 }, { points: sweep(0.09), width: 0.05, glow: 1.4, travel: 0.09 }];
  },
  rake: (place, roll) => [-0.19, 0, 0.19].map((lift) => {
    const at = (across: number) => place(across * 0.25 + lift * 0.3, lift * 0.85 - across * 0.19 + (roll() - 0.5) * 0.11, SKIN - 0.05);
    return { points: [at(-1), at(-0.35), at(0.35), at(1)] as const, width: 0.055, glow: 0.45, travel: 0.09, jag: 0.045, dark: 0.9, isWound: true };
  }),
  thrust: (place, roll) => [{ points: [place(0, 0.05, 1.5), place(0, 0.03, 0.9), place(0, 0.01, 0.5), place(0, 0, -0.2)], width: 0.075, travel: 0.05 }, ...listRays(place, roll, 6, 0.55, 0.035)],
  blow: (place, roll) => listRays(place, roll, 9, 1, 0.07),
  parry: (place, roll) => listRays(place, roll, 7, 1, 0.045),
  arcs: (place, roll) => Array.from({ length: 7 }, (_, index) => {
    const [turn, rise] = [index * 0.9 + roll(), 1.1 - index * 0.36];
    const at = (share: number) => place(Math.cos(turn + share * 2.4) * 0.5, rise + (roll() - 0.5) * 0.5, Math.sin(turn + share * 2.4) * 0.3);
    return { points: [at(0), at(0.35), at(0.7), at(1)] as const, width: 0.045, glow: 5, mode: "bolt" as const, jag: 0.11 };
  }),
  ripple: (place) => [{ points: [place(0, 0, SKIN), place(0, 0, SKIN), place(0, 0, SKIN), place(0, 0, SKIN)], width: 2.6, mode: "haze", jag: 1 }],
  sun: (place) => Array.from({ length: 10 }, (_, index) => {
    const turn = (index / 10) * Math.PI * 2;
    const at = (reach: number) => place(Math.cos(turn) * reach, 1.05, Math.sin(turn) * reach);
    const far = index % 2 ? 1.05 : 1.5;
    return { points: [at(0.5), at(0.7), at(0.9), at(far)] as const, width: 0.07, glow: 2, travel: 0.25 };
  }),
  shaft: (place) => [-0.34, 0, 0.3].map((across, index) => ({ points: [place(across, 3.2, 0), place(across, 1.8, 0), place(across, 0.4, 0), place(across, -1.3, 0)] as const, width: index === 1 ? 0.3 : 0.11, glow: index === 1 ? 1.3 : 0.9, travel: SHAFT_FALLS_MS / 1000 })),
};

function listRays(place: Spot, roll: () => number, count: number, reach: number, width: number): Streak[] {
  return Array.from({ length: count }, (_, index) => {
    const turn = ((index + roll() * 0.7) / count) * Math.PI * 2;
    const far = reach * (0.55 + roll() * 0.45);
    const at = (share: number) => place(Math.cos(turn) * far * share, Math.sin(turn) * far * share, SKIN + 0.12 * share);
    return { points: [at(0.12), at(0.4), at(0.7), at(1)] as const, width, travel: 0.06 };
  });
}

export function drawSlash({ ribbons }: EffectStage, { marks, from, colors, roll }: EffectShow, step: SlashStep) {
  for (const { target, point, impactAt } of marks) {
    if ((target?.outcome === "miss") !== (step.when === "miss")) continue;
    const { way, side, up } = step.form === "sun" ? LEVEL : findFrame(from, point);
    const place: Spot = (across, rise, depth) => point.clone().addScaledVector(side, across * step.size).addScaledVector(up, rise * step.size).addScaledVector(way, -depth);
    STREAKS[step.form](place, roll).forEach(({ points, width, glow = 3, travel = 0, mode = "seam", jag = 0, dark = 0, isWound }) =>
      ribbons.draw({ mode, points, bornAt: impactAt + step.at / 1000, travel, lasts: step.lasts / 1000, seed: roll(), width, jag, dark, glow }, isWound ? colors.dark : colors.core, colors.body));
  }
}
