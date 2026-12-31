import { Vector3 } from "three";
import type { SignStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

/// Без руху знак просто є, але порядок засвічення лишається коротким: він і є змістом.
const CALM_DRAW_SECONDS = 0.02;

export function inscribeSigns(stage: EffectStage, show: EffectShow, step: SignStep) {
  const count = step.count ?? 1;
  const opens = show.isCalm ? CALM_DRAW_SECONDS : step.drawMs / 1000;
  const facing = stage.base.stage.rig.now.yaw;
  for (const { at, when } of listSpots(show, step)) for (let index = 0; index < count; index += 1) {
    const turn = facing + (index / count) * Math.PI * 2;
    const reach = count > 1 || step.around ? (step.around ?? step.meters * 2.2) : 0;
    const spot = stage.findFloor(new Vector3(at.x + Math.sin(turn) * reach, at.y, at.z + Math.cos(turn) * reach));
    stage.signs.inscribe({ at: spot, form: step.form, matter: step.matter, meters: step.meters, bornAt: when, lasts: step.lasts / 1000, opens, lights: step.lightsMs ? (show.isCalm ? CALM_DRAW_SECONDS : step.lightsMs / 1000) : 0, yaw: turn, seed: show.roll(), glow: step.glow, colors: show.colors });
  }
}
