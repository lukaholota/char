import type { Ruleset } from "@/rules/types";
import type { EffectPresentation, EffectRecipe, EffectStep, EffectStepKind } from "./effect-steps";
import { findCastIntent } from "./cast-intents";
import { dressPresentation, findChoiceLook } from "./choice-looks";
import { listImpactLayers, type GroundImpactFacts } from "./presentation-parts";
import { buildCasting, findSchoolLook, markCaster, type SchoolLook } from "./school-casting";
import { findSpellPresentation } from "./spell-presentations";
import { findSpellSchool } from "./spell-schools";
import { voiceSpell } from "./spell-sounds";
import { buildStrikePresentation, type StrikeFacts } from "./strike-presentations";

/// isOwnCast — чаклування без цілі й наслідку: кидка не було, `from` і `to` збігаються.
export type ShownFacts = Omit<StrikeFacts, "school"> & { ruleset: Ruleset; spell: string | null; choice?: string | null; isOwnCast?: boolean };

export function findPresentation(facts: ShownFacts): EffectPresentation {
  const chosen = findChoiceLook(facts.ruleset, facts.spell, facts.choice);
  const shown = buildPresentation(facts, chosen);
  const { spell, isHidden, isOwnCast } = facts;
  return spell ? voiceSpell(shown, { spell, damageType: chosen?.damageType, isHidden, isOwnCast, isOnBody }) : shown;
}

const isOnBody = (recipe: EffectRecipe) => BODY_RECIPES.includes(recipe);

function buildPresentation({ ruleset, spell, choice, isOwnCast, ...facts }: ShownFacts, chosen: ReturnType<typeof findChoiceLook>): EffectPresentation {
  const usual = spell ? findSpellPresentation(ruleset, spell) : null;
  const staging = usual ? chosen?.staging : undefined;
  const known = usual && { ...usual, ...staging };
  const dress = staging ? { palette: chosen?.palette } : chosen;
  const plain = spell === null ? null : findSchoolLook(findSpellSchool(ruleset, spell));
  const school = plain && chosen ? { ...plain, ...chosen } : plain;
  if (spell && school && isOwnCast) {
    const kept = known && keepOwnCast(known, school);
    if (kept) return dress ? dressPresentation(kept, dress) : kept;
    return buildCasting({ look: school, intent: findCastIntent(ruleset, spell), recipe: known?.recipe, palette: chosen?.palette ?? known?.palette });
  }
  const damageType = facts.damageType && (chosen?.damageType ?? facts.damageType);
  const shown = (known && facts.isHidden ? hideCaster(known, facts.hasVolume) : known) ?? buildStrikePresentation({ ...facts, damageType, school });
  const grounded = addImpactLayers(shown, { ...facts, damageType, isSpell: spell !== null });
  return dress ? dressPresentation(grounded, dress, facts.isHidden) : grounded;
}

function addImpactLayers(shown: EffectPresentation, facts: GroundImpactFacts): EffectPresentation {
  /// Кіптява під вибраним холодом сама стає інеєм, тож другий шар інею не потрібен.
  const isMarked = shown.steps.some((step) => step.kind === "wash" && (step.look === "frost" || step.look === "scorch"));
  const layers = listImpactLayers(shown.recipe, facts).filter((layer) => !(isMarked && layer.kind === "wash" && layer.look === "frost"));
  return layers.length ? { ...shown, steps: [...shown.steps, ...layers] } : shown;
}

const BODY_RECIPES: readonly EffectRecipe[] = ["ward", "step", "touch", "aura", "boon", "body", "summon", "interrupt", "voice"];

/// Кокон і вихор самі показують, хто чаклує; так само й тіло, що стало кимось іншим.
const SELF_MARKED: readonly EffectRecipe[] = ["ward", "step", "aura", "summon"];

const hidesCaster = (step: EffectStep) => step.kind === "react" && step.motion === "vanish" && step.place === "source";

/// Чари, що й так живуть на тілі, лишають свій вигляд, крім польоту до цілі й відповіді на влучання. null — без цілі показувати нічого.
function keepOwnCast(shown: EffectPresentation, look: SchoolLook): EffectPresentation | null {
  if (!BODY_RECIPES.includes(shown.recipe)) return null;
  const isKept = (item: object) => !("when" in item) || item.when === undefined;
  const steps = shown.steps.filter((step) => step.kind !== "beam" && step.kind !== "flight" && isKept(step));
  return { ...shown, steps: SELF_MARKED.includes(shown.recipe) || steps.some(hidesCaster) ? steps : [markCaster(look), ...steps], sounds: shown.sounds.filter(isKept) };
}

const CASTER_STEPS: readonly EffectStepKind[] = ["gather", "flight", "beam", "facet", "spirits", "syllables", "slash"];

/// Нитка й струмінь тягнуться від долоні, а двійник в осередку — сам заклинач.
const pointsAtCaster = (step: EffectStep) => (step.kind === "thread" && step.way === "hand") || (step.kind === "liquid" && step.form === "stream") || (step.kind === "double" && step.place === "center");

/// Лишає тільки те, що стається на цілях чи в зоні далеко від заклинача. null — без нього показувати нічого.
function hideCaster(shown: EffectPresentation, hasVolume: boolean): EffectPresentation | null {
  const isOpen = (item: object) => !("place" in item) || item.place === "targets" || (hasVolume && item.place === "center");
  const steps = shown.steps.filter((step) => !CASTER_STEPS.includes(step.kind) && !pointsAtCaster(step) && (hasVolume || step.kind !== "crystals") && isOpen(step));
  return steps.length ? { ...shown, steps, sounds: shown.sounds.filter(isOpen) } : null;
}

/// Зменшений рух: жодного спалаху, польоту уламків і вихору в жодному вигляді; форма й межа зони лишаються.
const RESTLESS: readonly EffectStepKind[] = ["flash", "sparks", "vortex", "fireworks"];

/// Кроки для цього пристрою й налаштування руху; кількість частинок уже зменшена.
export function chooseSteps({ steps, lightShare }: Pick<EffectPresentation, "steps" | "lightShare">, isLight: boolean, isCalm: boolean): EffectStep[] {
  const shrink = (count: number) => Math.ceil(count * (isLight ? lightShare : 1));
  return steps.filter(({ kind }) => !(isCalm && RESTLESS.includes(kind))).map((step) => {
    if (step.kind === "gather") return { ...step, motes: isCalm ? 0 : shrink(step.motes) };
    if (step.kind === "thread") return { ...step, count: shrink(step.count) };
    if (step.kind === "liquid") return { ...step, amount: shrink(step.amount) };
    return step.kind === "sparks" || step.kind === "crystals" || step.kind === "strands" || step.kind === "tongues" || step.kind === "growth" || step.kind === "swarm" ? { ...step, amount: shrink(step.amount) } : step;
  });
}
