import { Vector3 } from "three";
import type { BodyStep } from "@/rules/world3d/spells/effect-steps";
import { BodyFigure } from "./body-figure";
import { buildPose } from "./body-poses";
import type { BodyMold } from "./body-shapes";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
const HANDS = new Set<BodyStep["form"]>(["palm", "fist", "grasp"]);
/// Ці стоять лицем до глядача; решта — трохи боком.
const FACING = new Set<BodyStep["form"]>([...HANDS, "eye", "jaw", "wings", "tentacles", "sword", "flame", "shade", "golem", "dryad", "worm"]);
/// Ростуть із землі чи падають згори цілими, а не складаються зі шматків.
const EMERGES = new Set<BodyStep["form"]>(["tentacles", "sword", "flame", "dryad", "worm"]);
/// Нижче цієї частки зросту тіло розходиться димом.
const HEMS: Partial<Record<BodyStep["form"], number>> = { shade: 0.46 };
const BEAST_TURN = 0.8;
/// Руку збирають від кісточок пальців, решту — від землі.
const KNUCKLES = 0.72;
const CAPACITY = 6;
const MAX_FRAME_SECONDS = 0.05;
/// Модель, що приїхала пізніше, ще встигає зібратися й розпастися; коли часу вже замало, постаті не буде.
const LEAST_SECONDS = 1.6;

/// Модель завантажується один раз; поки її немає, показ іде далі без постаті.
export function raiseBody(stage: EffectStage, show: EffectShow, step: BodyStep) {
  for (const { at, when } of listSpots(show, step)) {
    let mold: BodyMold | null = null;
    stage.bodies.load(step.form).then((loaded) => { mold = loaded; }, () => undefined);
    followBody(stage, show, step, at, when, () => mold);
  }
}

function followBody(stage: EffectStage, show: EffectShow, step: BodyStep, at: Vector3, when: number, readMold: () => BodyMold | null) {
  const [until, seed, opens] = [when + step.lasts / 1000, show.roll(), show.isCalm ? 0.5 : step.opensMs / 1000];
  const stand = findStand(stage, step, at);
  let [figure, bornAt, last]: [BodyFigure | null, number, number] = [null, when, when];
  stage.follow({
    until,
    step: (now) => {
      const mold = readMold();
      if (now < when || !mold || (!figure && (until - now < LEAST_SECONDS || stage.bodies.shown >= CAPACITY))) return;
      if (!figure) {
        [figure, bornAt, last] = [buildFigure(stage, show, step, mold, seed), now, now];
        stage.bodies.shown += 1;
        stage.base.stage.scene.add(figure.root);
      }
      figure.show({ age: now - bornAt, opens, left: until - now, seconds: Math.min(MAX_FRAME_SECONDS, now - last), stand });
      last = now;
    },
    stop: () => {
      if (!figure) return;
      figure.dispose();
      stage.bodies.shown -= 1;
    },
  });
}

function buildFigure(stage: EffectStage, { palette, isCalm }: EffectShow, step: BodyStep, { facts, shape }: BodyMold, seed: number): BodyFigure {
  const scale = step.tall / facts.height;
  const findGround = (x: number, y: number, z: number) => stage.findFloor(new Vector3(x, y, z)).y + step.rise;
  const pose = buildPose(step.form, facts, scale, findGround, seed);
  return new BodyFigure(shape, pose, { matter: step.matter, glow: step.glow, palette, seed, tall: step.tall, height: facts.height, startsAt: HANDS.has(step.form) ? KNUCKLES : 0, emerges: EMERGES.has(step.form), hem: HEMS[step.form] ?? 0, isCalm }, stage.bodyUniforms);
}

/// Усе дивиться на глядача, а звір — трохи боком: так видно і морду, і спину.
function findStand(stage: EffectStage, step: BodyStep, at: Vector3) {
  const floor = stage.findFloor(at);
  const way = stage.base.stage.rig.camera.position.clone().sub(floor);
  const facing = Math.atan2(way.x, way.z);
  const spot = floor.add(new Vector3(step.aside ?? 0, step.rise, step.ahead ?? 0).applyAxisAngle(UP, facing));
  return { spot, yaw: facing + (step.turn ?? (FACING.has(step.form) ? 0 : BEAST_TURN)) };
}
