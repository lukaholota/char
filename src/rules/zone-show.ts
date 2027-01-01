import { placeField, type CastShow, type Spot } from "@/rules/cast-show";
import type { AreaPlacement, AreaShape } from "@/rules/game-areas";
import { FEET_PER_CELL } from "@/rules/game-grid";
import type { Ruleset } from "@/rules/types";
import type { EffectStep } from "@/rules/world3d/spells/effect-steps";
import { findGrownSize, findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { findWall } from "@/rules/world3d/spells/wall-forms";
import { findZoneLook } from "@/rules/world3d/spells/zone-looks";
import { findZoneRule } from "@/rules/world3d/spells/zone-rules";
import type { VolumeShape } from "@/rules/world3d/volumes";

export type ZoneKey = { ruleset: Ruleset; spell: string };
export type ZoneShow = { show: CastShow; isRecurring: boolean };

/// Крок «стоїть» стільки, що згасання, відмірене від його тривалості, ніколи не настає.
export const HELD_MS = 1e9;

const FLAT_SHAPES: Partial<Record<VolumeShape, AreaShape>> = { sphere: "circle", cylinder: "circle", cube: "square", cone: "cone", line: "line" };

export function findFlatZoneForm(ruleset: Ruleset, spell: string, slotLevel = 1): { shape: AreaShape; sizeFeet: number } | null {
  if (!findZoneRule(ruleset, spell)) return null;
  const wall = findWall(ruleset, spell);
  if (wall) return { shape: "line", sizeFeet: wall.forms[0].sizeFeet };
  const profile = findSpatialProfile(ruleset, spell)?.shape;
  const shape = profile && FLAT_SHAPES[profile.shape];
  return shape ? { shape, sizeFeet: findGrownSize(spell, profile.sizeFeet, slotLevel) } : null;
}

/// Вихор, пил і прохід рою — це один рух на весь крок: розтягнутий назавжди, він завмер би.
const isRecurring = (step: EffectStep) => step.kind === "vortex" || (step.kind === "wash" && (step.look === "dust" || step.look === "blown")) || (step.kind === "swarm" && step.course === "pass");

/// У зони немає заклинача: те, що мало оточувати його, стоїть у її середині.
const startAtOnce = (step: EffectStep, isRepeated: boolean): EffectStep => ({ ...step, ...("place" in step && step.place === "source" && { place: "center" }), from: "start", at: 0, ...(!isRepeated && { lasts: HELD_MS }) }) as EffectStep;

/// Показ зони без заклинача: ті самі кроки, що й на 3D-столі, лежать на площі шаблону.
export function buildZoneShows({ ruleset, spell }: ZoneKey, area: Pick<AreaPlacement, "shape" | "sizeFeet" | "angle">, origin: Spot, seed: number): ZoneShow[] {
  const look = findZoneLook(ruleset, spell);
  const wall = findWall(ruleset, spell);
  // Стіна у фут завтовшки на пласкій мапі — ниточка: малюємо її щонайменше в клітинку.
  const field = placeField({ ...area, widthFeet: wall ? Math.max(wall.forms[0].widthFeet, FEET_PER_CELL) : undefined }, origin);
  const steps = [...look.steps, ...look.added];
  const lay = (isRepeated: boolean): ZoneShow => ({
    isRecurring: isRepeated,
    show: {
      presentation: { recipe: "zone", palette: look.palette, lightShare: look.lightShare, windupMs: 0, sounds: [], steps: steps.filter((step) => isRecurring(step) === isRepeated).map((step) => startAtOnce(step, isRepeated)) },
      schedule: { flightAt: 0, impacts: [0], impact: 0, end: HELD_MS },
      source: null, aim: field.centre, towards: field.shape === "circle" ? 0 : field.angle,
      field, isCarried: false, isWall: wall !== null && field.shape === "line", marks: [], figures: [], seed,
    },
  });
  return [lay(false), lay(true)].filter(({ show }) => show.presentation.steps.length > 0);
}
