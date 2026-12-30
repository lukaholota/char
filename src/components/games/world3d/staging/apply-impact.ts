import { Color, Vector3 } from "three";
import { findImpactSound, softenImpact, type Impact, type ImpactKind, type ImpactLayers } from "@/rules/world3d/combat/impacts";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";
import type { CameraRig } from "../camera-rig";
import type { SoundPlayer } from "../sound/sound-cue";

export { ALL_IMPACT_LAYERS, findImpact, type Impact, type ImpactFacts, type ImpactLayers } from "@/rules/world3d/combat/impacts";

/// Без rig камера не здригається: так удар показує й сцена, де камерою керує не світ.
export type ImpactStage = { crew: Pick<ActorCrew, "strike" | "find">; rig?: Pick<CameraRig, "shake">; sound: Pick<SoundPlayer, "play">; isCalm: boolean };

type Rgb = readonly [number, number, number];
const WARM_TINT: Rgb = [0.08, 0.065, 0.05];
const TINTS: Partial<Record<ImpactKind, Rgb>> = { crit: [0.14, 0.095, 0.03], vulnerable: [0.14, 0.035, 0.012], resisted: [0.045, 0.045, 0.042], immune: [0.025, 0.035, 0.048] };
const NO_WAY = new Vector3();
const NO_TINT = new Color(0);

/// Єдине місце, де удар стає відчутним. from — звідки прилетіло: туди фігура не зсувається.
export function applyImpact(impact: Impact, layers: ImpactLayers, stage: ImpactStage, target: CrewActor, from: Vector3 | null) {
  const felt = softenImpact(impact, layers, stage.isCalm);
  joltTarget(felt, stage, target, from);
  holdAttacker(felt, stage);
  stage.rig?.shake(felt.shake);
  if (layers.sound) playImpactSound(impact, stage, target);
}

function joltTarget({ targetKey, kind, stopSeconds, kickMeters, flash }: Impact, { crew }: ImpactStage, target: CrewActor, from: Vector3 | null) {
  if (!stopSeconds && !kickMeters && !flash) return;
  const way = from ? target.spot.clone().sub(from).setY(0).normalize() : NO_WAY;
  crew.strike(targetKey, { stopSeconds, kickMeters, way, tint: new Color().setRGB(...(TINTS[kind] ?? WARM_TINT)).multiplyScalar(flash) });
}

function holdAttacker({ attackerKey, stopSeconds }: Impact, { crew }: ImpactStage) {
  if (attackerKey && stopSeconds && crew.find(attackerKey)) crew.strike(attackerKey, { stopSeconds, kickMeters: 0, way: NO_WAY, tint: NO_TINT });
}

function playImpactSound(impact: Impact, { sound }: ImpactStage, target: CrewActor) {
  const name = findImpactSound(impact);
  if (name) sound.play({ name, at: target.spot });
}
