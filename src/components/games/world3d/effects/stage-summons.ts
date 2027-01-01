import { Vector3 } from "three";
import type { BodyStep } from "@/rules/world3d/spells/effect-steps";
import type { CrewActor } from "../actors/actor-crew";
import { BodyFigure, type Gathering } from "./body-figure";
import { buildPose } from "./body-poses";
import type { BodyMold } from "./body-shapes";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
const HANDS = new Set<BodyStep["form"]>(["palm", "fist", "grasp", "claw"]);
/// Ці стоять лицем до глядача; решта — трохи боком.
const FACING = new Set<BodyStep["form"]>([...HANDS, "eye", "jaw", "wings", "tentacles", "sword", "flame", "shade", "golem", "dryad", "fey", "worm", "ghoul", "corpse", "homunculus", "envoy", "vision", "bird"]);
/// Ростуть із землі чи падають згори цілими, а не складаються зі шматків.
const EMERGES = new Set<BodyStep["form"]>(["tentacles", "sword", "flame", "dryad", "fey", "worm", "wings", "ghoul", "corpse", "homunculus", "envoy", "bird"]);
/// Живе тіло й кістлява рука густішають з туману: уламки шкури читаються як папір. Кістяк і решта рук складаються зі шматків.
const PIECED = new Set<BodyStep["form"]>(["palm", "fist", "grasp", "skeleton"]);
/// Нижче цієї частки зросту тіло розходиться димом.
const HEMS: Partial<Record<BodyStep["form"], number>> = { shade: 0.46 };
const BEAST_TURN = 0.8;
/// Руку збирають від кісточок пальців, решту — від землі.
const KNUCKLES = 0.72;
/// Де на постаті лопатки, частки її зросту: вгору від ніг і назад від середини.
const BLADES = { up: 0.74, back: 0.08 } as const;
const CAPACITY = 6;
const MAX_FRAME_SECONDS = 0.05;
/// Модель, що приїхала пізніше, ще встигає зібратися й розпастися; коли часу вже замало, постаті не буде.
const LEAST_SECONDS = 1.6;
/// Зона стоїть уже давно: її постаті застають цілими.
const LONG_AGO = 5;
const LONG_LEFT = 99;

/// Модель завантажується один раз; поки її немає, показ іде далі без постаті.
export function raiseBody(stage: EffectStage, show: EffectShow, step: BodyStep) {
  listSpots(show, step).forEach(({ at, when }, index) => {
    const own = step.herd ? { ...step, ...step.herd[index % step.herd.length] } : step;
    let mold: BodyMold | null = null;
    stage.bodies.load(own.form).then((loaded) => { mold = loaded; stage.base.wake(); }, () => undefined);
    followBody(stage, show, own, at, when, () => mold);
  });
}

function followBody(stage: EffectStage, show: EffectShow, step: BodyStep, at: Vector3, when: number, readMold: () => BodyMold | null) {
  const [ends, seed, opens] = [when + step.lasts / 1000, show.roll(), show.isCalm ? 0.5 : step.opensMs / 1000];
  const [stand, wearer] = [findStand(stage, step, at), step.form === "wings" ? stage.findActor(at) : null];
  let [figure, bornAt, last, counted]: [BodyFigure | null, number, number, "shown" | "standing" | null] = [null, when, when, null];
  stage.follow({
    until: ends,
    step: (now, until) => {
      const [mold, crowd] = [readMold(), until === Infinity ? "standing" : "shown"] as const;
      if (now < when || !mold || (!figure && (until - now < LEAST_SECONDS || stage.bodyCounts[crowd] >= CAPACITY))) return;
      if (!figure) {
        [figure, bornAt, last, counted] = [buildFigure(stage, show, step, mold, seed), now - when > LONG_AGO ? when : now, now, crowd];
        stage.bodyCounts[crowd] += 1;
        stage.base.stage.scene.add(figure.root);
      }
      figure.show({ age: now - bornAt, opens, left: Math.min(LONG_LEFT, until - now), seconds: Math.min(MAX_FRAME_SECONDS, now - last), stand: wearer ? findBackStand(step, wearer) : stand });
      last = now;
    },
    stop: () => {
      if (!figure || !counted) return;
      figure.dispose();
      stage.bodyCounts[counted] -= 1;
    },
  });
}

function buildFigure(stage: EffectStage, { palette, isCalm }: EffectShow, step: BodyStep, { facts, shape }: BodyMold, seed: number): BodyFigure {
  const scale = step.tall / facts.height;
  const findGround = (x: number, y: number, z: number) => stage.findFloor(new Vector3(x, y, z)).y + step.rise;
  const pose = buildPose(step.form, facts, scale, findGround, seed);
  return new BodyFigure(shape, pose, { matter: step.matter, glow: step.glow, palette: step.palette ?? palette, seed, tall: step.tall, height: facts.height, startsAt: HANDS.has(step.form) ? KNUCKLES : 0, gathers: findGathering(step), hem: HEMS[step.form] ?? 0, isCalm }, stage.bodyUniforms);
}

const findGathering = ({ form, matter }: BodyStep): Gathering => (EMERGES.has(form) ? "whole" : matter === "wisp" || form === "horse" || form === "vision" || (matter === "hide" && !PIECED.has(form)) ? "mist" : "pieces");

/// Усе дивиться на глядача, а звір — трохи боком: так видно і морду, і спину.
function findStand(stage: EffectStage, step: BodyStep, at: Vector3) {
  const floor = stage.findFloor(at);
  const way = stage.base.stage.rig.camera.position.clone().sub(floor);
  const facing = Math.atan2(way.x, way.z);
  const spot = floor.add(new Vector3(step.aside ?? 0, step.rise, step.ahead ?? 0).applyAxisAngle(UP, facing));
  return { spot, yaw: facing + (step.turn ?? (FACING.has(step.form) ? 0 : BEAST_TURN)) };
}

/// Крила ростуть з лопаток і повертаються разом з постаттю; rise діє лише там, де постаті немає.
function findBackStand(step: BodyStep, { spot, yaw, figure }: CrewActor) {
  const back = new Vector3(step.aside ?? 0, figure.height * BLADES.up, (step.ahead ?? 0) - figure.height * BLADES.back);
  return { spot: back.applyAxisAngle(UP, yaw).add(spot), yaw };
}
