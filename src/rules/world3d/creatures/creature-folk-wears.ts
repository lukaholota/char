import type { HeroRecipe } from "../appearance";
import type { OutfitParts } from "../heroes/wardrobe";

export type OutfitHair = HeroRecipe["parts"]["hair"];
export type Wear = { parts: Partial<OutfitParts>; dyes: HeroRecipe["dyes"]; main: HeroRecipe["slots"]["main"]; off?: HeroRecipe["slots"]["off"]; hasHelm?: boolean };
export type Folk = {
  race: string; size: "SMALL" | "MEDIUM"; wears: readonly Wear[];
  /// Котрі з шести постатей — жінки.
  women?: readonly number[];
  ages?: readonly [number, number]; heightCm?: readonly [number, number]; muscle?: number; weight?: number; skins?: readonly string[]; hairs?: readonly string[];
  morphs?: HeroRecipe["morphs"]; eyes?: string; locks?: readonly OutfitHair[]; shaven?: boolean;
  /// Своя основа обличчя, риси, очі й зачіска кожної з шести постатей.
  heads?: readonly { face: HeroRecipe["face"]; hair: OutfitHair; eyes: string; morphs: HeroRecipe["morphs"] }[];
  remains?: HeroRecipe["remains"];
  horns?: HeroRecipe["horns"];
  wingColors?: readonly string[];
  beast?: HeroRecipe["beast"];
  monster?: HeroRecipe["monster"];
};

export const dressIn = (parts: Partial<OutfitParts>, dyes: Wear["dyes"], main: Wear["main"] = null, off: Wear["off"] = null): Wear => ({ parts, dyes, main, off, hasHelm: Boolean(parts.helm) });

export const TROUSERS = { legs: "bard-trousers", feet: "bard-boots" } as const;
export const ROAD = { ...TROUSERS, arms: "bard-bracers" } as const;
export const PLATE = { torso: "knight-cuirass", shoulders: "knight-pauldrons", arms: "knight-gauntlets", legs: "knight-greaves", feet: "knight-sabatons" } as const;
export const FURS = { torso: "barbarian-harness", arms: "barbarian-wraps", legs: "bard-trousers", feet: "barbarian-boots" } as const;
/// Щит чудовиськ — дошки під шкірою: без герба й золота.
export const HIDE_SHIELD = { jacket: "#5b452e", trim: "#3a2b1f", satin: "#45331f" } as const;

export const WIZARD = { ...TROUSERS, torso: "wizard-robe" } as const;
export const HATTED_WIZARD = { ...WIZARD, helm: "wizard-hat" } as const;
export const CLERIC = { ...ROAD, torso: "cleric-vestment" } as const;
export const CULT = { ...TROUSERS, torso: "warlock-robe", helm: "ranger-hood" } as const;
export const DRUID = { ...ROAD, torso: "druid-robe", shoulders: "druid-leaves" } as const;
export const ROGUE = { ...ROAD, torso: "ranger-jerkin", shoulders: "rogue-mantle" } as const;
export const RANGER = { ...ROAD, torso: "ranger-jerkin", cloak: "ranger-cloak" } as const;
export const MONK = { torso: "monk-gi", arms: "monk-wraps", legs: "bard-trousers", feet: "monk-shins" } as const;
export const ORDER = { ...PLATE, torso: "paladin-cuirass" } as const;
export const DOUBLET = { ...ROAD, torso: "bard-doublet", cloak: "bard-cloak" } as const;

/// Орк з арту: сірий кремезний громило з чубом і важкою щелепою. Спільне для всіх орків.
export const ORC_BODY = {
  monster: "brute", muscle: 1, weight: 0.8, skins: ["#6b6962", "#75716a", "#5e5d57"], hairs: ["#17130f", "#241c16"],
  heads: [
    { face: "orc", hair: "crest", eyes: "#f0661c", morphs: { brow_heavy: 0.9, jaw_wide: 2, mouth_wide: 2.4, nose_wide: 1.4, eyes_big: 20, smile: -1, lips_full: -1.5 } },
    { face: "orc", hair: "knot", eyes: "#c8641c", morphs: { brow_heavy: 0.6, eyes_big: 20, jaw_wide: 2, chin_long: 0.8, nose_up: 0.8, smile: -0.8 } },
    { face: "warrior", hair: null, eyes: "#e0601c", morphs: { brow_heavy: 1, eyes_big: 20, jaw_wide: 2, cheekbones: 1.6, nose_wide: 1.8, mouth_wide: 2, smile: -1 } },
  ],
} as const satisfies Partial<Folk>;
