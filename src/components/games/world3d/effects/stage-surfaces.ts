import { Vector3 } from "three";
import type { CrackStep, FallStep, SurfaceStep } from "@/rules/world3d/spells/effect-steps";
import { listCrackCourses, listReachingCracks, listStrikeSpots } from "@/rules/world3d/spells/ground-courses";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

/// Плита лежить ледь вище за камінь, інакше бʼється з ним за глибину.
const GROUND_LIFT = 0.035;
const DROP_METERS = 9;
const DROP_DRIFT = 4;

const findMoment = ({ startAt, schedule }: EffectShow, { from, at }: CrackStep | FallStep) => startAt + ((from === "start" ? 0 : from === "flight" ? schedule.flightAt : schedule.impact) + at) / 1000;
const findGround = (stage: EffectStage, center: Vector3, x: number, z: number) => {
  const at = stage.findFloor(new Vector3(center.x + x, center.y, center.z + z));
  return at.setY(at.y + GROUND_LIFT);
};

export function raiseSurface(stage: EffectStage, show: EffectShow, step: SurfaceStep) {
  const facing = stage.base.stage.rig.now.yaw + step.turn;
  for (const { at, when } of listSpots(show, step)) {
    const floor = stage.findFloor(at);
    for (let index = 0; index < step.count; index += 1) {
      const yaw = facing + (index / step.count) * Math.PI * 2;
      const place = floor.clone().add(new Vector3(Math.sin(yaw) * step.radius, step.rise + GROUND_LIFT, Math.cos(yaw) * step.radius));
      stage.surfaces.lay({ look: step.look, form: step.form, motion: step.motion, at: place, yaw, width: step.width, height: step.height, bend: step.bend, bornAt: when, lasts: step.lasts / 1000, seed: show.roll(), body: show.colors[step.tint], edge: show.colors[step.trim], opacity: step.opacity, band: step.band });
    }
  }
}

export function splitGround(stage: EffectStage, show: EffectShow, step: CrackStep) {
  const bornAt = findMoment(show, step);
  const courses = step.course === "reach"
    ? show.marks.flatMap(({ point }) => listReachingCracks(point.x - show.center.x, point.z - show.center.z, step.ways, show.roll))
    : listCrackCourses(step.course, step.ways, step.meters, show.roll).map((course) => ({ ...course, meters: step.meters }));
  for (const { x, z, yaw, meters } of courses) {
    stage.surfaces.lay({ look: "fissure", form: "plate", motion: "fade", at: findGround(stage, show.center, x, z), yaw, width: step.width, height: meters, bend: step.ember, bornAt: bornAt + show.roll() * 0.12, lasts: step.lasts / 1000, seed: show.roll(), body: show.colors.dark, edge: show.colors.edge, opacity: 1 });
  }
}

export function dropRocks(stage: EffectStage, show: EffectShow, step: FallStep) {
  const firstAt = findMoment(show, step);
  const yaw = stage.base.stage.rig.now.yaw;
  listStrikeSpots(step.rocks, step.meters, show.roll).forEach(({ x, z }, index) => {
    const at = findGround(stage, show.center, x, z);
    const hitsAt = firstAt + (index * step.gapMs) / 1000;
    const bornAt = show.isCalm ? hitsAt : Math.max(show.startAt, hitsAt - step.fallMs / 1000);
    const lasts = (step.lasts - index * step.gapMs) / 1000;
    const drop = [Math.cos(yaw) * DROP_DRIFT, DROP_METERS, -Math.sin(yaw) * DROP_DRIFT, Math.max(0.001, hitsAt - bornAt)] as const;
    stage.crystals.grow({ at, way: new Vector3(0, 1, 0), bornAt, lasts: hitsAt - bornAt + lasts, width: step.size * 0.3, height: step.size * (0.8 + show.roll() * 0.4), seed: show.roll(), matter: step.matter, drop });
    stage.surfaces.lay({ look: "crater", form: "plate", motion: "fade", at, yaw: show.roll() * 6.28, width: step.size * 2.6, height: step.size * 2.6, bend: step.matter === "molten" ? 1.4 : 0, bornAt: hitsAt, lasts, seed: show.roll(), body: show.colors.dark, edge: show.colors.edge, opacity: 1 });
    if (show.isCalm) return;
    if (step.matter === "molten") trailFire(stage, show, at, drop, bornAt, step.size);
    throwDebris(stage, show, step, at, hitsAt);
  });
}

function trailFire({ ribbons }: EffectStage, { roll, colors }: EffectShow, at: Vector3, [x, y, z, seconds]: readonly [number, number, number, number], bornAt: number, size: number) {
  const hit = at.clone().setY(at.y + size * 0.2);
  const from = hit.clone().add(new Vector3(x, y, z));
  ribbons.draw({ mode: "trail", points: [from, from.clone().lerp(hit, 1 / 3), from.clone().lerp(hit, 2 / 3), hit], bornAt, travel: seconds, lasts: 0.35, seed: roll(), width: size * 0.3, jag: 0.03, dark: 0, glow: 3 }, colors.core, colors.body);
}

function throwDebris(stage: EffectStage, { roll, colors }: EffectShow, step: FallStep, at: Vector3, bornAt: number) {
  const pieces = stage.base.quality === "light" ? 7 : 16;
  for (let index = 0; index < pieces; index += 1) {
    const [turn, speed] = [roll() * Math.PI * 2, 1.5 + roll() * 3];
    stage.sparks.throw({ at, way: [Math.cos(turn) * speed, 2 + roll() * 3.5, Math.sin(turn) * speed], bornAt, lasts: 0.6 + roll() * 0.5, size: step.size * (0.04 + roll() * 0.07), pull: 12, limit: 99, seed: roll(), move: 0, glow: 1, chip: "grain" }, step.matter === "molten" && index % 3 === 0 ? colors.edge : colors.dark);
  }
}
