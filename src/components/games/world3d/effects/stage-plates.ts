import { Euler, Quaternion, Vector3 } from "three";
import type { PlatesStep } from "@/rules/world3d/spells/effect-steps";
import { findPlateShare, listPlates, type PlatePiece } from "@/rules/world3d/spells/plate-sets";
import type { CrewActor } from "../actors/actor-crew";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";
import { USUAL_HEIGHT } from "./stage-props";

const UP = new Vector3(0, 1, 0);
/// Звідки накладка прилітає: назовні від тіла й трохи знизу.
const FLIGHT_METERS = 0.85;

export function fastenPlates(stage: EffectStage, show: EffectShow, step: PlatesStep) {
  const { colors, roll, isCalm } = show;
  const [lasts, opens] = [step.lasts / 1000, step.opensMs / 1000];
  for (const { at, when } of listSpots(show, step)) {
    const actor = stage.findActor(at);
    if (!actor) continue;
    const scale = actor.figure.height / USUAL_HEIGHT;
    const pieces = listPlates(step.set).map((piece) => ({
      piece, placed: stage.props.place({ form: piece.shape, matter: step.matter, at, turn: new Quaternion(), bornAt: when, lasts, opens: 0.1, seed: roll(), size: [piece.size[0] * scale, piece.size[1] * scale, piece.size[2] * scale], tint: colors[step.tint], trim: colors[step.trim], glow: step.glow, isBreaking: step.ends === "break" && !isCalm }),
    }));
    stage.follow({ until: when + lasts, step: (now) => {
      if (now < when) return;
      for (const { piece, placed } of pieces) {
        const share = isCalm ? 1 : findPlateShare(step.set, piece.order, now - when, opens);
        const { spot, turn, away } = findPlateSpot(actor, piece, scale);
        placed.move(spot.addScaledVector(away, (1 - share) * FLIGHT_METERS * scale), turn, share ? 0.45 + 0.55 * share : 0);
      }
    } });
  }
}

function findPlateSpot({ figure, spot: feet, yaw }: CrewActor, { bone, spare, at, turn }: PlatePiece, scale: number) {
  const joint = figure.findJoint?.(bone);
  const facing = joint?.turn ?? new Quaternion().setFromAxisAngle(UP, yaw);
  const aside = !joint && bone.endsWith("_l") ? 0.17 : !joint && bone.endsWith("_r") ? -0.17 : 0;
  const offset = new Vector3(at[0] + aside, joint ? at[1] : 0, at[2]).multiplyScalar(scale).applyQuaternion(facing);
  const from = joint?.spot ?? feet.clone().setY(feet.y + spare * figure.height);
  const away = new Vector3(at[0] + aside, 0.12, at[2] || 0.01).normalize().applyQuaternion(facing);
  return { spot: offset.add(from), turn: new Quaternion().setFromEuler(new Euler(turn[1], turn[0], turn[2], "YXZ")).premultiply(facing), away };
}
