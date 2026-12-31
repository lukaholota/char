import { Vector3 } from "three";
import type { RiftStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
/// Розріз стоїть трохи боком до камери: так видно, що він має товщину.
const SIDE_TURN = 0.3;
/// Хід іде майже туди, куди дивиться камера, інакше згори видно саму його підлогу.
const FOLLOWS_EYE = 0.8;
const CLOSE_SHARE = 0.22;
const CLOSE_SECONDS = 0.55;

export function tearRift(stage: EffectStage, show: EffectShow, step: RiftStep) {
  const lasts = step.lasts / 1000;
  const camera = stage.base.stage.rig.camera.position;
  for (const { at, when } of listSpots(show, step)) {
    const floor = stage.findFloor(at);
    const facing = Math.atan2(camera.x - floor.x, camera.z - floor.z);
    const middle = floor.clone().addScaledVector(UP, step.rise + step.height / 2).add(new Vector3(step.aside ?? 0, 0, 0).applyAxisAngle(UP, facing));
    const turn = step.turn ?? SIDE_TURN;
    const eye = middle.clone().sub(camera).applyAxisAngle(UP, -facing - turn);
    const ahead = Math.max(0.5, -eye.z);
    stage.rifts.tear({
      at: middle, yaw: facing + turn, lean: [(eye.x / ahead) * FOLLOWS_EYE, (eye.y / ahead) * FOLLOWS_EYE], width: step.width, height: step.height, shape: step.shape, inside: step.inside,
      bornAt: when, lasts, opens: step.opensMs / 1000, closes: Math.min(CLOSE_SECONDS, lasts * CLOSE_SHARE), seed: show.roll(), glow: step.glow, colors: show.colors,
    });
  }
}
