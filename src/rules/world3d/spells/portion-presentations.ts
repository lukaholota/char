import { STRIKES_WALLS_AND_ZONES_SPELLS } from "./portions/strikes-walls-and-zones";
import { MIND_AND_BODY_SPELLS } from "./portions/mind-and-body";
import { TOUCH_SPELLS } from "./portions/touch";
import { OBJECTS_AND_PLACES_SPELLS } from "./portions/objects-and-places";
import { CRAFTED_THINGS_SPELLS } from "./portions/crafted-things";
import { SELF_A_F_SPELLS } from "./portions/self-a-f";
import { SELF_F_Z_SPELLS } from "./portions/self-f-z";
import { HERO_AURAS_AND_BLASTS_SPELLS } from "./portions/hero-auras-and-blasts";
import { SUMMONS_MID_SPELLS } from "./portions/summons-mid";
import { ZONES_MID_SPELLS } from "./portions/zones-mid";
import { STRIKES_MID_SPELLS } from "./portions/strikes-mid";
import { WALLS_AURAS_AND_MIND_MID_SPELLS } from "./portions/walls-auras-and-mind-mid";
import { PLACES_MID_SPELLS } from "./portions/places-mid";
import { SELF_AND_TOUCH_MID_SPELLS } from "./portions/self-and-touch-mid";
import { SUMMONS_AND_WALLS_HIGH_SPELLS } from "./portions/summons-and-walls-high";
import { STRIKES_HIGH_SPELLS } from "./portions/strikes-high";
import { ZONES_AND_BLASTS_HIGH_SPELLS } from "./portions/zones-and-blasts-high";
import { PLACES_HIGH_SPELLS } from "./portions/places-high";
import { SELF_HIGH_SPELLS } from "./portions/self-high";
import { MIND_AND_TOUCH_HIGH_SPELLS } from "./portions/mind-and-touch-high";
import type { EffectPresentation } from "./effect-steps";

/// Порції K9: кожен файл — свій гурт споріднених заклинань, щоб двійники було видно поруч.
export const PORTION_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  ...STRIKES_WALLS_AND_ZONES_SPELLS, ...MIND_AND_BODY_SPELLS, ...TOUCH_SPELLS, ...OBJECTS_AND_PLACES_SPELLS,
  ...CRAFTED_THINGS_SPELLS, ...SELF_A_F_SPELLS, ...SELF_F_Z_SPELLS, ...HERO_AURAS_AND_BLASTS_SPELLS,
  ...SUMMONS_MID_SPELLS, ...ZONES_MID_SPELLS, ...STRIKES_MID_SPELLS, ...WALLS_AURAS_AND_MIND_MID_SPELLS,
  ...PLACES_MID_SPELLS, ...SELF_AND_TOUCH_MID_SPELLS, ...SUMMONS_AND_WALLS_HIGH_SPELLS, ...STRIKES_HIGH_SPELLS,
  ...ZONES_AND_BLASTS_HIGH_SPELLS, ...PLACES_HIGH_SPELLS, ...SELF_HIGH_SPELLS, ...MIND_AND_TOUCH_HIGH_SPELLS,
};
