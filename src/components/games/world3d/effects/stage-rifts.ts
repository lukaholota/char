import { Vector3 } from "three";
import type { RiftStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";
import { findFrontYaw } from "./stage-structures";

const UP = new Vector3(0, 1, 0);
/// Розріз стоїть трохи боком до камери: так видно, що він має товщину.
const SIDE_TURN = 0.3;
/// Хід іде майже туди, куди дивиться камера, інакше згори видно саму його підлогу.
const FOLLOWS_EYE = 0.8;
const TOUCHES_GROUND = 0.2;
const DUST_GRAINS = 18;
const CLOSE_SHARE = 0.22;
const CLOSE_SECONDS = 0.55;
/// Слабке світло зсередини лягає на землю перед отвором.
const GROUND_LIGHT = { ahead: 0.7, up: 0.4, meters: 2.2, bright: 0.7, dark: 0.35 };

export function tearRift(stage: EffectStage, show: EffectShow, step: RiftStep) {
  const lasts = step.lasts / 1000;
  const camera = stage.base.stage.rig.camera.position;
  for (const { at, when } of listSpots(show, step)) {
    const floor = stage.findFloor(at);
    const facing = Math.atan2(camera.x - floor.x, camera.z - floor.z);
    const yaw = step.onWall === undefined ? facing + (step.turn ?? SIDE_TURN) : findSeenSide(findFrontYaw(stage, show, floor), facing);
    const middle = floor.clone().addScaledVector(UP, step.rise + step.height / 2).add(new Vector3(step.aside ?? 0, 0, 0).applyAxisAngle(UP, facing)).add(new Vector3(0, 0, step.onWall ?? 0).applyAxisAngle(UP, yaw));
    const eye = middle.clone().sub(camera).applyAxisAngle(UP, -yaw);
    const ahead = Math.max(0.5, -eye.z);
    stage.rifts.tear({
      at: middle, yaw, lean: [(eye.x / ahead) * FOLLOWS_EYE, (eye.y / ahead) * FOLLOWS_EYE], width: step.width, height: step.height, shape: step.shape, inside: step.inside,
      bornAt: when, lasts, opens: step.opensMs / 1000, closes: Math.min(CLOSE_SECONDS, lasts * CLOSE_SHARE), seed: show.roll(), glow: step.glow, colors: show.colors,
    });
    const isDark = step.inside === "void";
    if (step.rise < TOUCHES_GROUND && step.onWall === undefined) drawDustIn(stage, show, middle.clone().setY(floor.y + 0.12), when, lasts);
    stage.flash.add({
      at: new Vector3(0, 0, GROUND_LIGHT.ahead).applyAxisAngle(UP, yaw).add(middle).setY(floor.y + GROUND_LIGHT.up), color: (isDark ? show.colors.edge : show.colors.body).clone().lerp(show.colors.core, 0.3),
      strength: (isDark ? GROUND_LIGHT.dark : GROUND_LIGHT.bright) * step.glow, meters: GROUND_LIGHT.meters, bornAt: when, lasts, reach: stage.flash.openReach,
    });
  }
}

/// Порох з-під ніг тягне до рваного низу.
function drawDustIn(stage: EffectStage, show: EffectShow, foot: Vector3, when: number, lasts: number) {
  for (let index = 0; index < DUST_GRAINS; index += 1) {
    const turn = show.roll() * Math.PI * 2, away = 0.5 + show.roll() * 0.8;
    stage.sparks.throw({ at: foot, way: [Math.cos(turn) * away, -0.08, Math.sin(turn) * away], bornAt: when + show.roll() * lasts * 0.6, lasts: 0.7 + show.roll() * 0.5, size: 0.018 + show.roll() * 0.02, pull: 1.2, limit: 99, seed: show.roll(), move: 2, glow: 0.6, chip: "grain" }, show.colors.body);
  }
}

const findSeenSide = (front: number, facing: number) => (Math.cos(front - facing) < 0 ? front + Math.PI : front);
