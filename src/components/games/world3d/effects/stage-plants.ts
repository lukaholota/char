import { Color, Vector3 } from "three";
import type { GrowthStep } from "@/rules/world3d/spells/effect-steps";
import { listPlantSpots } from "@/rules/world3d/spells/plant-forms";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

/// Кільце сходить не разом: частка розкриття, на яку запізнюється останній пагін.
const STAGGER = 0.7;
/// Вище чи нижче за це від ніг — інший поверх або провалля: пагін там висів би в повітрі.
const STEP_METERS = 0.7;

export function growPlants(stage: EffectStage, show: EffectShow, step: GrowthStep) {
  const { roll, colors, isCalm } = show;
  const tints = { core: colors.core, body: colors.body, petal: step.petal ? new Color(step.petal) : colors.edge };
  for (const { at, when } of listSpots(show, step)) {
    const ground = step.radius ? stage.findFloor(at) : at;
    for (const { x, z, height, wait } of listPlantSpots(step.amount, step.radius, roll, step.sown)) {
      const spot = step.radius ? stage.findFloor(new Vector3(ground.x + x, at.y, ground.z + z)) : at;
      if (Math.abs(spot.y - ground.y) > STEP_METERS) continue;
      const opens = isCalm ? 0.05 : step.opensMs / 1000;
      const late = isCalm ? 0 : wait * opens * STAGGER;
      const plant = stage.plants.plant({ at: spot, bornAt: when + late, lasts: step.lasts / 1000 - late, opens, size: step.size * height, turn: roll() * Math.PI * 2, form: step.form, glow: step.glow, colors: tints });
      if (step.place === "hand") holdOnPalm(stage, show, plant, when + step.lasts / 1000);
    }
  }
}

function holdOnPalm(stage: EffectStage, { findPalm, origin }: EffectShow, plant: number, until: number) {
  stage.follow({ until, step: () => {
    stage.findActor(origin)?.figure.offerPalm?.();
    const { x, y, z } = findPalm();
    stage.plants.move(plant, "iFrom", x, y, z);
  } });
}
