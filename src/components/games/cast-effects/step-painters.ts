import type { CastShow } from "@/rules/cast-show";
import type { EffectStepKind } from "@/rules/world3d/spells/effect-steps";
import { paintCircles, paintFacet, paintSeam, paintSlash, paintSpirits, paintSyllables, paintVeil, paintWeave } from "./paint-body";
import { paintCloud } from "./paint-clouds";
import { paintBeam, paintFlash, paintFlight, paintGather, paintSparks, paintVortex } from "./paint-energy";
import { paintCrack, paintCrystals, paintFall, paintStrands, paintSurface, paintWash } from "./paint-ground";
import type { Painting, StepOf, StepPainter } from "./painting";

/// Пласкі піктограми власник відхилив: на мапі їх немає, доки постановка не дасть справжніх речей.
type SkippedKind = "figure";

export const STEP_PAINTERS: { [Kind in Exclude<EffectStepKind, SkippedKind>]: StepPainter<Kind> } = {
  gather: paintGather, flight: paintFlight, beam: paintBeam, cloud: paintCloud, sparks: paintSparks, crystals: paintCrystals, wash: paintWash, flash: paintFlash, vortex: paintVortex,
  facet: paintFacet, weave: paintWeave, seam: paintSeam, spirits: paintSpirits, veil: paintVeil, slash: paintSlash, circles: paintCircles, strands: paintStrands, syllables: paintSyllables,
  surface: paintSurface, crack: paintCrack, fall: paintFall,
};

const SEED_STRIDE = 613;
/// Слід лежить на землі, тож малюється під усім іншим, хоч би яким іде в постановці.
const FLOOR_KINDS: readonly EffectStepKind[] = ["wash", "crack", "surface", "crystals"];

export function paintShow(show: CastShow): Painting[] {
  const paintSteps = (isFloor: boolean) => show.presentation.steps.flatMap((step, index) => (FLOOR_KINDS.includes(step.kind) !== isFloor || step.kind === "figure" ? [] : (STEP_PAINTERS[step.kind] as StepPainter<typeof step.kind>)(step, show, show.seed * SEED_STRIDE + index)));
  return [...paintSteps(true), ...paintSteps(false)];
}
