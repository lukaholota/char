import { Color } from "three";
import { listFaceShares, listWear, NATURAL_DYES, showsHair, type HeroDye, type HeroRecipe } from "@/rules/world3d/appearance";
import { PLAIN_BUILD } from "@/rules/world3d/hero-build";
import { readSpecies } from "@/rules/world3d/heroes/species";
import type { CostumeDyes } from "./costume-material";
import type { StrandLook } from "./strand-hair";
import type { HeroLook } from "./tailored-hero";

/// Сталі властивості волосся й шкіри еталонного героя; колір, статуру й тканини задає рецепт.
const HAIR = { width: 0.0003, taper: 0.4, gloss: 1, spread: 0.8, thins: 2.6, solid: 2.2, loose: 0.0022 };
const BEARD = { ...HAIR, gloss: 0.7, loose: 0.0008 };
const BROWS = { width: 0.00013, taper: 0.4, gloss: 0.25, spread: 0.3, thins: 3, solid: 1.7 };
const LASHES = { root: "#0c0705", tip: "#120a07", width: 0.00028, taper: 0.15, gloss: 0.15, spread: 0, thins: 4, solid: 3 };
/// Під густою бородою шкіра темна: здалеку волосин менше, і гола шкіра між ними розсипала б бороду на цятки.
const FULL_BEARDS = new Set(["short", "full", "long", "braids", "whiskers"]);
/// Голена голова: фарба під гребенем і вінцем не має виглядати шапочкою.
const SHAVEN = new Set(["crest", "ring"]);
const DYED: Record<HeroDye, readonly (keyof CostumeDyes)[]> = { jacket: ["velvet"], lining: ["jacquard"], cloak: ["cloak"], leather: ["leather"], trim: ["braid"], shirt: ["linen"], cloth: ["wool"], metal: ["steel"], fur: ["fur"] };

const shade = (color: string, light: number) => `#${new Color(color).multiplyScalar(light).getHexString()}`;
const mix = (color: string, other: string, share: number) => `#${new Color(color).lerp(new Color(other), share).getHexString()}`;

export function buildLookFromRecipe(recipe: HeroRecipe): HeroLook {
  const { body, parts, dyes, slots } = recipe;
  const species = readSpecies(body.species);
  const { flesh } = species;
  const morphs = listFaceShares(recipe);
  return {
    build: { ...PLAIN_BUILD, ...body.build, tallness: 0.6, feminine: body.femininity, traits: {} },
    height: body.heightCm / 100, scales: species.bones, head: "human", morphs, gear: slots, wear: listWear(recipe),
    skin: {
      skin: body.skin, lips: mix(body.skin, flesh.lips, flesh.lipShare * 0.9), lipShare: species.hasHair ? flesh.lipShare : 0, lids: flesh.lids, depth: flesh.depth, blood: flesh.blood, old: Math.min(1, morphs.old ?? 0), gloss: 1.18, stubble: FULL_BEARDS.has(parts.beard ?? "") ? 1 : body.stubble,
      hair: parts.hair && !SHAVEN.has(parts.hair) ? shade(body.hair, 0.62) : mix(body.skin, body.hair, 0.11),
    },
    eyes: { iris: body.eyes, ring: "#12100c", sclera: species.gaze.glow ? mix("#ddd5cc", body.eyes, 0.55) : "#ddd5cc", ...species.gaze, pupil: 0.34 },
    strands: findStrands(recipe),
    dyes: { horn: species.horn, hide: body.skin, ...Object.fromEntries(Object.entries({ ...NATURAL_DYES, ...dyes }).flatMap(([dye, color]) => DYED[dye as HeroDye].map((kind) => [kind, color]))) },
  };
}

function findStrands(recipe: HeroRecipe): Record<string, StrandLook> {
  const { body: { species, hair, femininity }, parts } = recipe;
  if (!readSpecies(species).hasHair) return {};
  const color = { root: shade(hair, 0.42), tip: mix(shade(hair, 1.4), "#8f8a84", 0.12) };
  return {
    ...(parts.hair && showsHair(recipe) ? { [`hair-${parts.hair}`]: { ...HAIR, ...color } } : {}),
    ...(parts.beard ? { [`beard-${parts.beard}`]: { ...BEARD, ...color } } : {}),
    [femininity > 0.5 ? "brows-fine" : "brows"]: { root: shade(hair, 0.3), tip: shade(hair, 0.75), ...BROWS },
    lashes: LASHES,
  };
}
