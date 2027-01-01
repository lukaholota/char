import { Vector3 } from "three";
import type { RibbonStep, SwarmStep } from "@/rules/world3d/spells/effect-steps";
import { findFieldReach } from "../spell-field";
import { FRONT_LOOPS, RIPPLE_LOOPS, SILK_LOOPS } from "./effect-bands";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const TOUCH_METERS = 0.9;

/// shortcut: рій не знає стін усередині зони, поки він кружляє лише на відкритому; з мапою досяжності — коли зону почнуть ставити впритул до стіни.
export function releaseSwarm(stage: EffectStage, show: EffectShow, step: SwarmStep) {
  const { roll, colors, volume, towards, isCalm } = show;
  const radius = step.meters ?? (volume ? findFieldReach(volume) : TOUCH_METERS);
  for (const { at, when } of listSpots(show, step)) {
    const floor = stage.findFloor(at);
    const lean = step.course === "funnel" ? (step.lean ?? 0) : null;
    const gust = step.course === "pass" ? new Vector3(towards.x, 0, towards.z).normalize() : null;
    for (let index = 0; index < step.amount; index += 1) stage.swarms.release({
      at: floor, bornAt: when, lasts: step.lasts / 1000, opens: isCalm ? 0.01 : step.opensMs / 1000, form: step.form, size: step.size, seed: roll(), radius, height: step.height, whirl: index % step.whirls, whirls: step.whirls, gust, lean, tint: colors[step.tint], trim: colors[step.trim],
    });
  }
}

export function windRibbons(stage: EffectStage, show: EffectShow, step: RibbonStep) {
  if (step.course === "front") return pushFront(stage, show, step);
  if (step.course === "ripple") return sendRipples(stage, show, step);
  const { roll, colors, isCalm } = show;
  const [lasts, opens] = [step.lasts / 1000, isCalm ? 0.01 : step.opensMs / 1000];
  for (const { at, when } of listSpots(show, step)) {
    const actor = step.place === "center" ? null : stage.findActor(at);
    const feet = actor?.spot ?? stage.findFloor(at);
    const reach = step.to * (actor?.figure.height ?? 1.8);
    const isRings = step.course === "rings";
    const bands = step.course === "silk" ? windSilk(stage, show, step, feet, when, reach) : Array.from({ length: step.count }, (_, index) => {
      const share = (index + 1) / step.count;
      const late = isCalm || !isRings ? 0 : (1 - share) * opens * 0.5;
      return stage.bands.wind({
        at: feet, bornAt: when + late, lasts: lasts - late, opens, radius: step.radius * (isRings ? 0.74 + 0.26 * share : 1), width: step.width * (0.8 + roll() * 0.4),
        rise: isRings ? reach * share : 0, climb: isRings ? 0 : reach, turns: step.turns * (0.85 + roll() * 0.3), loops: isRings ? 0.86 : 1.9, seed: (index + roll() * 0.4) / step.count, tint: colors[step.tint],
      });
    });
    if (actor) stage.follow({ until: when + lasts, step: () => bands.forEach((band) => stage.bands.move(band, "iFrom", actor.spot.x, actor.spot.y, actor.spot.z)) });
  }
}

const SILK_TILT = [0.24, -0.42, 0.34, -0.2, 0.46, -0.3];
/// Кожна стрічка на своїй висоті й нахилі, кожна друга біжить назустріч.
function windSilk(stage: EffectStage, { roll, colors, isCalm }: EffectShow, step: RibbonStep, feet: Vector3, when: number, reach: number) {
  return Array.from({ length: step.count }, (_, index) => stage.bands.wind({
    at: feet, bornAt: when, lasts: step.lasts / 1000, opens: isCalm ? 0.01 : step.opensMs / 1000, radius: step.radius * (0.82 + 0.12 * (index % 3)), width: step.width * (0.85 + roll() * 0.3),
    rise: reach * (0.45 + (0.55 * index) / Math.max(1, step.count - 1)), climb: SILK_TILT[index % SILK_TILT.length], turns: (index % 2 ? -1 : 1) * step.turns * (0.75 + roll() * 0.5), loops: SILK_LOOPS, seed: (index + roll() * 0.4) / step.count, tint: colors[step.tint],
  }));
}

const WALL_METERS = 1.8;
function pushFront(stage: EffectStage, show: EffectShow, step: RibbonStep) {
  const { roll, colors, towards, isCalm } = show;
  const turn = Math.atan2(towards.x, towards.z);
  for (const { at, when } of listSpots(show, step)) for (let index = 0; index < step.count; index += 1) {
    const late = isCalm ? 0 : index * 0.09;
    stage.bands.wind({
      at: stage.findFloor(at), bornAt: when + late, lasts: step.lasts / 1000 - late, opens: isCalm ? 0.01 : step.opensMs / 1000, radius: step.radius * (1 - index * 0.12), width: step.width,
      rise: step.to * WALL_METERS, climb: 0, turns: turn, loops: FRONT_LOOPS, seed: roll(), tint: colors[step.tint],
    });
  }
}

function sendRipples(stage: EffectStage, show: EffectShow, step: RibbonStep) {
  const { roll, colors, towards, isCalm } = show;
  const yaw = step.place === "center" ? stage.base.stage.rig.now.yaw : Math.atan2(towards.x, towards.z);
  const [lasts, opens] = [step.lasts / 1000, step.opensMs / 1000];
  const gap = (lasts - opens) / Math.max(1, step.count - 1);
  for (const { at, when } of listSpots(show, step)) for (let index = 0; index < step.count; index += 1) stage.bands.wind({
    at: stage.findFloor(at), bornAt: when + index * gap, lasts: opens, opens: isCalm ? 0.01 : opens, radius: step.radius * (1 - index * 0.06), width: step.width,
    rise: step.to * WALL_METERS, climb: step.turns, turns: yaw, loops: RIPPLE_LOOPS, seed: roll(), tint: colors[step.tint],
  });
}
