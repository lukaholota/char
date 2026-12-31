import { Vector3 } from "three";
import type { LiquidStep } from "@/rules/world3d/spells/effect-steps";
import { listWallSegments } from "@/rules/world3d/wall-volume";
import { toMeters } from "../spell-field";
import { BREAKER_FALLS, type Breaker } from "./effect-breakers";
import type { EffectShow, EffectStage } from "./effect-stage";
import type { Liquid } from "./effect-liquids";

type Look = Pick<Liquid, "clear" | "foam" | "glow" | "colors">;
type Place = { at: Vector3; when: number };
type Crest = Omit<Breaker, "seed" | "clear" | "foam" | "colors">;

const UP = new Vector3(0, 1, 0);
const FOOT = 0.3048;
/// Гребені котяться один за одним: наступний виходить пізніше й далі позаду.
const ROLLER = { gap: 0.55, behind: 0.75, reach: 2.4, grows: 0.22 };
const SPLASHES = { every: 0.3, last: 6, drops: 5 };

/// Стояча хвиля йде основою стіни, якщо заклинання її має; вали котяться від заклинача.
export function raiseBreakers(stage: EffectStage, show: EffectShow, step: LiquidStep, look: Look, { at, when }: Place) {
  const floor = stage.findFloor(at);
  const base = { bornAt: when, lasts: step.lasts / 1000, opens: show.isCalm ? 0.02 : step.opensMs / 1000, tall: step.size };
  const crests = step.form === "roller" ? listRollers(stage, show, step, floor, base) : listStanding(stage, show, step, floor, base);
  crests.forEach((crest) => {
    stage.breakers.raise({ ...look, ...crest, seed: show.roll() });
    if (!show.isCalm) breakOnGround(stage, show, look, crest);
  });
}

type Base = Pick<Crest, "bornAt" | "lasts" | "opens" | "tall">;
function listStanding(stage: EffectStage, { volume }: EffectShow, step: LiquidStep, floor: Vector3, base: Base): Crest[] {
  const still = { ...base, travel: 0 };
  if (volume?.bend === "ring") return [{ ...still, at: floor, yaw: 0, half: (Math.PI * volume.sizeFeet * FOOT) / 2, bend: Math.PI * 2, ends: [false, false] }];
  const segments = volume?.points ? listWallSegments(volume).map((ends) => ends.map((end) => toMeters(end))) : [];
  if (!segments.length) return [{ ...still, at: floor, yaw: findViewYaw(stage, floor), half: step.radius, bend: 0, ends: [true, true] }];
  return segments.map(([from, to], index) => {
    const way = to.clone().sub(from);
    const [yaw, middle] = [Math.atan2(-way.z, way.x), stage.findFloor(from.clone().lerp(to, 0.5))];
    const view = findViewYaw(stage, middle);
    const isTurned = Math.cos(view - yaw) < 0;
    const ends = [index === 0, index === segments.length - 1] as const;
    return { ...still, at: middle, yaw: isTurned ? yaw + Math.PI : yaw, half: way.length() / 2, bend: 0, ends: isTurned ? [ends[1], ends[0]] : ends };
  });
}

function listRollers(stage: EffectStage, { origin, isCalm }: EffectShow, step: LiquidStep, floor: Vector3, base: Base): Crest[] {
  const way = floor.clone().sub(origin).setY(0);
  const yaw = way.length() < 1 ? findViewYaw(stage, floor) + Math.PI / 2 : Math.atan2(way.x, way.z);
  return Array.from({ length: step.amount }, (_, index) => {
    const waits = isCalm ? 0 : index * ROLLER.gap;
    const tall = step.size * (1 - ROLLER.grows * (step.amount - 1 - index));
    return { ...base, tall, bornAt: base.bornAt + waits, lasts: base.lasts - waits, travel: isCalm ? 0 : tall * ROLLER.reach, at: floor.clone().add(new Vector3(0, 0, -index * step.size * ROLLER.behind).applyAxisAngle(UP, yaw)), yaw, half: step.radius, bend: 0, ends: [true, true] };
  });
}

/// Стіна хлюпає собі під ноги, вал сипле бризками з обох країв, а падаючи, вода бʼє вздовж усієї хвилі.
function breakOnGround(stage: EffectStage, { roll }: EffectShow, look: Look, { at, yaw, half, bend, tall, bornAt, lasts, opens, travel }: Crest) {
  const [ahead, along] = [new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), new Vector3(Math.cos(yaw), 0, -Math.sin(yaw))];
  const splash = (when: number, share: number, reach: number, rise: number) => {
    const spot = bend ? at.clone().add(ahead.clone().applyAxisAngle(UP, share * Math.PI).multiplyScalar((2 * half) / bend)) : at.clone().addScaledVector(along, share * half).addScaledVector(ahead, reach);
    for (let index = 0; index < SPLASHES.drops; index += 1) {
      const throws = ahead.clone().multiplyScalar(0.5 + roll() * 2).addScaledVector(along, roll() * 2.4 - 1.2).setY(1.2 + roll() * 2.4);
      stage.liquids.pour({ ...look, body: "drop", at: spot.clone().setY(spot.y + rise * roll()), to: throws, bornAt: when + roll() * 0.1, lasts: 0.5 + roll() * 0.4, opens: 0.1, size: 0.02 + roll() * 0.04, lift: 0, seed: roll() });
    }
  };
  const falls = bornAt + lasts - BREAKER_FALLS;
  const spread = () => roll() * 1.7 - 0.85;
  for (let when = bornAt + opens * 1.2, side = 1; when < falls; when += SPLASHES.every, side = -side) {
    if (travel) splash(when, side * (0.88 + roll() * 0.1), travel * (0.5 - (1 - (when - bornAt) / lasts) ** 1.6), tall * 0.5);
    else splash(when, spread(), tall * 0.12, 0);
  }
  const lastSplashes = Array.from({ length: SPLASHES.last }, () => [0.4 + roll() * 0.25, spread(), travel ? travel / 2 + tall * 0.5 : tall * (roll() - 0.5) * 0.6] as const);
  stage.waitForEnd(falls, (endsAt) => lastSplashes.forEach(([after, across, along]) => splash(endsAt + after, across, along, 0)));
}

function findViewYaw({ base }: EffectStage, floor: Vector3): number {
  const { x, z } = base.stage.rig.camera.position;
  return Math.atan2(x - floor.x, z - floor.z);
}
