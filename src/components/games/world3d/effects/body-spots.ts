import type { Vector3 } from "three";
import type { BodyPart } from "@/rules/world3d/spells/effect-steps";
import type { EffectStage } from "./effect-stage";

const PART_HEIGHTS: Record<BodyPart, number> = { feet: 0.03, body: 0.62, shoulders: 0.8, head: 0.93 };

/// Висота частини тіла там, де стоїть постать; порожнє місце лишається собою.
export function findBodySpot(stage: EffectStage, point: Vector3, part: BodyPart = "body"): Vector3 {
  const actor = stage.findActor(point);
  if (!actor) return point.clone();
  return point.clone().set(actor.spot.x, actor.spot.y + actor.figure.height * PART_HEIGHTS[part], actor.spot.z);
}
