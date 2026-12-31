import { Vector3 } from "three";
import type { StructureStep } from "@/rules/world3d/spells/effect-steps";
import { planStructure } from "@/rules/world3d/spells/structure-plans";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
/// Решту opensMs брили чекають своєї черги.
const TRAVEL_SHARE = 0.42;
const CALM_SECONDS = 0.02;

/// Будівля стає лицем до заклинача, а вежа чи накладене на самого себе — лицем до камери: двері й вікна мають бути видні.
export function raiseStructure(stage: EffectStage, show: EffectShow, step: StructureStep) {
  const { roll, isCalm, colors } = show;
  const [opens, lasts] = [step.opensMs / 1000, step.lasts / 1000];
  for (const { at, when } of listSpots(show, step)) {
    const floor = stage.findFloor(at);
    const turn = step.form === "keep" ? findCameraYaw(stage, floor) : findFrontYaw(stage, show, floor);
    const blocks = planStructure(step.form, step.meters, step.tall, roll);
    const last = Math.max(...blocks.map(({ delay }) => delay)) || 1;
    for (const block of blocks) {
      const waits = isCalm ? 0 : (block.delay / last) * opens * (1 - TRAVEL_SHARE);
      stage.blocks.raise({
        ...block, at: new Vector3(...block.at).applyAxisAngle(UP, turn).add(floor), yaw: block.yaw + turn, floor: floor.y, matter: step.matter, glow: step.glow, colors: { core: colors.core, body: colors[block.tint] }, seed: roll(),
        bornAt: when + waits, lasts: lasts - waits, opens: isCalm ? CALM_SECONDS : opens * TRAVEL_SHARE,
      });
    }
  }
}

export function findFrontYaw(stage: EffectStage, { origin }: EffectShow, floor: Vector3): number {
  const way = origin.clone().sub(floor).setY(0);
  return way.length() < 1 ? findCameraYaw(stage, floor) : Math.atan2(way.x, way.z);
}

function findCameraYaw({ base }: EffectStage, floor: Vector3): number {
  const { x, z } = base.stage.rig.camera.position;
  return Math.atan2(x - floor.x, z - floor.z);
}
