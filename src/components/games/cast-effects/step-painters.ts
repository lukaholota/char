import type { CastShow } from "@/rules/cast-show";
import type { EffectStep, EffectStepKind } from "@/rules/world3d/spells/effect-steps";
import { paintBodies } from "./paint-beasts";
import { paintBreaths } from "./paint-breaths";
import { paintCircles } from "./paint-circles";
import { paintFacet, paintSeam, paintSlash, paintSpirits, paintSyllables, paintVeil, paintWeave } from "./paint-body";
import { paintCloud } from "./paint-clouds";
import { paintBeam, paintFlash, paintFlight, paintSparks, paintVortex } from "./paint-energy";
import { paintGather } from "./paint-gather";
import { paintFireworks } from "./paint-fireworks";
import { paintCrack, paintCrystals, paintFall, paintStrands, paintSurface, paintWash } from "./paint-ground";
import { paintGrowth } from "./paint-growth";
import { paintDoubles } from "./paint-doubles";
import { paintLiquids } from "./paint-liquids";
import { paintOmens } from "./paint-omens";
import { paintPlates, paintProps } from "./paint-props";
import { paintFlinch, paintReactions } from "./paint-reactions";
import { paintRibbons } from "./paint-ribbons";
import { paintRifts } from "./paint-rifts";
import { paintSigns } from "./paint-signs";
import { paintSkin } from "./paint-skin";
import { spillFromBodies } from "./paint-spill";
import { paintStructures } from "./paint-structures";
import { paintSwarms } from "./paint-swarms";
import { paintThreads } from "./paint-threads";
import { paintTongues } from "./paint-tongues";
import { paintWeapons } from "./paint-weapons";
import { openPortraits } from "./paint-window";
import type { Painting, StepPainter } from "./painting";

export const STEP_PAINTERS: { [Kind in EffectStepKind]: StepPainter<Kind> } = {
  gather: paintGather, flight: paintFlight, beam: paintBeam, cloud: paintCloud, sparks: paintSparks, crystals: paintCrystals, wash: paintWash, flash: paintFlash, vortex: paintVortex,
  fireworks: paintFireworks, facet: paintFacet, weave: paintWeave, seam: paintSeam, spirits: paintSpirits, veil: paintVeil, slash: paintSlash, circles: paintCircles, strands: paintStrands, syllables: paintSyllables,
  surface: paintSurface, crack: paintCrack, fall: paintFall, tongues: paintTongues, growth: paintGrowth, skin: paintSkin,
  thread: paintThreads, double: paintDoubles, liquid: paintLiquids, sign: paintSigns, rift: paintRifts, structure: paintStructures, body: paintBodies,
  prop: paintProps, plates: paintPlates, swarm: paintSwarms, ribbon: paintRibbons, react: paintReactions, breath: paintBreaths, figure: paintWeapons, omen: paintOmens,
};

const SEED_STRIDE = 613;
/// Слід лежить на землі, тож малюється під усім іншим, хоч би яким іде в постановці.
const FLOOR_KINDS: readonly EffectStepKind[] = ["wash", "crack", "surface", "crystals", "sign"];
/// Самі малюють обличчя фігури, тож просвіт над нею їх не торкається.
const FACE_KINDS: readonly EffectStepKind[] = ["react", "double", "skin", "omen"];

/// Вид, якого мапа ще не вміє, просто не малюється: решта закляття від цього не страждає.
const findPainter = (kind: string) => (Object.hasOwn(STEP_PAINTERS, kind) ? STEP_PAINTERS[kind as keyof typeof STEP_PAINTERS] as StepPainter<EffectStepKind> : null);

/// Крок може мати власні барви замість барв показу.
const dressShow = (show: CastShow, step: EffectStep): CastShow => ("palette" in step && step.palette ? { ...show, presentation: { ...show.presentation, palette: step.palette } } : show);

export function paintShow(show: CastShow): Painting[] {
  const paintSteps = (isDue: (kind: EffectStepKind) => boolean) => show.presentation.steps.flatMap((step, index) => (isDue(step.kind) ? findPainter(step.kind)?.(step, dressShow(show, step), show.seed * SEED_STRIDE + index) ?? [] : []));
  const covering = [...paintSteps((kind) => FLOOR_KINDS.includes(kind)), ...paintSteps((kind) => !FLOOR_KINDS.includes(kind) && !FACE_KINDS.includes(kind))];
  return [...spillFromBodies(show), ...covering, ...openPortraits(show, covering), ...paintSteps((kind) => FACE_KINDS.includes(kind)), ...joltHurt(show)];
}

const SAVED_JOLT = 0.5;
/// Кожна шкода струшує ціль, навіть коли постановка про це мовчить; власна реакція закляття має перевагу.
const joltHurt = (show: CastShow): Painting[] => (show.presentation.steps.some(({ kind }) => kind === "react") ? [] : show.marks.filter(({ isHurt }) => isHurt).map((mark) => paintFlinch(show, mark, mark.impactAt, mark.outcome === "saved" ? SAVED_JOLT : 1)));
