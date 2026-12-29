import { findActorBody } from "../actor-body";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "../appearance";
import { suggestGreying, suggestHeroRecipe } from "../heroes/recipe-from-sheet";
import type { OutfitParts } from "../heroes/wardrobe";

type OutfitHair = HeroRecipe["parts"]["hair"];
type Wear = { parts: Partial<OutfitParts>; dyes: HeroRecipe["dyes"]; main: HeroRecipe["slots"]["main"]; off?: HeroRecipe["slots"]["off"]; hasHelm?: boolean };
type Folk = {
  race: string; size: "SMALL" | "MEDIUM"; wears: readonly Wear[];
  /// Котрі з шести постатей — жінки.
  women?: readonly number[];
  ages?: readonly [number, number]; heightCm?: readonly [number, number]; muscle?: number; weight?: number; skins?: readonly string[]; hairs?: readonly string[];
  morphs?: HeroRecipe["morphs"]; eyes?: string; locks?: readonly OutfitHair[];
  /// Своя основа обличчя, риси, очі й зачіска кожної з шести постатей.
  heads?: readonly { face: HeroRecipe["face"]; hair: OutfitHair; eyes: string; morphs: HeroRecipe["morphs"] }[];
  remains?: HeroRecipe["remains"];
  beast?: HeroRecipe["beast"];
};

/// Стільки різних постатей має кожна істота: юрба не з близнюків, а сусідні id завжди різні.
export const FOLK_VARIANTS = 6;

const TROUSERS = { legs: "bard-trousers", feet: "bard-boots" } as const;
const ROAD = { ...TROUSERS, arms: "bard-bracers" } as const;
const PLATE = { torso: "knight-cuirass", shoulders: "knight-pauldrons", arms: "knight-gauntlets", legs: "knight-greaves", feet: "knight-sabatons" } as const;
const FURS = { torso: "barbarian-harness", arms: "barbarian-wraps", legs: "bard-trousers", feet: "barbarian-boots" } as const;

const wearCommon = (parts: Partial<OutfitParts>, shirt: string, cloth: string, leather: string, main: Wear["main"] = null): Wear => ({ parts: { ...TROUSERS, ...parts }, main, dyes: { shirt, cloth, leather, jacket: leather, lining: cloth, trim: leather } });
const COMMONERS = [
  wearCommon({ torso: "monk-gi" }, "#a08b68", "#4e4030", "#5a402a"), wearCommon({ torso: "artificer-apron" }, "#7b6a55", "#3f3a33", "#6b4a30"), wearCommon({ torso: "monk-gi" }, "#6f7560", "#4a3d2f", "#463426"),
  wearCommon({ torso: "artificer-apron" }, "#8d5b45", "#4a4238", "#54402f"), wearCommon({ torso: "monk-gi" }, "#8c7a72", "#57483a", "#6a3f34"), wearCommon({ torso: "artificer-apron" }, "#5f6b70", "#4d3f31", "#4d3826", "mace"),
];

const wearRobber = (parts: Partial<OutfitParts>, leather: string, shirt: string, off: Wear["off"] = null): Wear => ({ parts: { ...ROAD, torso: "ranger-jerkin", ...parts }, main: "sword", off, dyes: { leather, shirt, cloth: "#26221f", jacket: leather, cloak: "#2b2826", lining: "#3a2320", trim: "#3a2f28" } });
const BANDITS = [
  wearRobber({ shoulders: "ranger-pauldrons" }, "#2a2320", "#3c3733"), wearRobber({ helm: "hunter-hat" }, "#3a291f", "#cdbf9f"), wearRobber({ shoulders: "rogue-mantle" }, "#33281f", "#5a4a3c"),
  wearRobber({ helm: "ranger-hood", cloak: "ranger-cloak" }, "#2e2622", "#6b5a48"), wearRobber({}, "#4a2c20", "#4a4540"), wearRobber({ shoulders: "ranger-pauldrons" }, "#33241c", "#8a7a60"),
].map((wear) => ({ ...wear, hasHelm: Boolean(wear.parts.helm) }));

const GUARD: Wear = { parts: { ...ROAD, torso: "knight-cuirass", helm: "knight-helm" }, main: "spear", off: "shield", hasHelm: true, dyes: { jacket: "#2b3b57", lining: "#2b3b57", cloth: "#2f3238", leather: "#3f2f24", metal: "#7d8184", trim: "#3f2f24" } };
const KNIGHT: Wear = { parts: { ...PLATE, torso: "paladin-cuirass", helm: "knight-helm" }, main: "greatsword", dyes: { shirt: "#7a1f1c", jacket: "#5a1916", trim: "#8f7648", metal: "#9a9ea3" } };
const VETERAN: Wear = { parts: { ...TROUSERS, torso: "knight-cuirass", shoulders: "knight-pauldrons", arms: "knight-gauntlets" }, main: "sword", off: "dagger", dyes: { jacket: "#6a1d1a", lining: "#6a1d1a", metal: "#4c4e52", cloth: "#2c2926", leather: "#38291f" } };
const THUG: Wear = { parts: { ...ROAD, torso: "ranger-jerkin", shoulders: "ranger-pauldrons", cloak: "bard-cloak" }, main: "mace", dyes: { leather: "#3b2a1f", jacket: "#4d4b2c", cloak: "#4d4b2c", lining: "#4d4b2c", shirt: "#846628", cloth: "#2a2522", trim: "#3a2c20" } };
const SCOUT: Wear = { parts: { ...ROAD, torso: "ranger-jerkin", cloak: "ranger-cloak" }, main: "bow", off: "sword", dyes: { leather: "#5a4027", shirt: "#4f5a36", cloak: "#36452b", cloth: "#4a4030", jacket: "#36452b", lining: "#4a4a34", trim: "#4f4630" } };
const PIRATE: Wear = { parts: { ...ROAD, torso: "hunter-coat", helm: "hunter-hat" }, main: "rapier", off: "dagger", hasHelm: true, dyes: { leather: "#4d443a", cloak: "#7a2420", lining: "#7a2420", shirt: "#cfc3a8", cloth: "#2e2b2c", trim: "#a08244" } };
const CAPTAIN: Wear = { parts: { ...ROAD, torso: "hunter-coat" }, main: "sword", off: "dagger", dyes: { leather: "#25395a", cloak: "#7a2420", lining: "#7a2420", shirt: "#c8b592", cloth: "#33291f", trim: "#8f7648" } };
const SWASHBUCKLER: Wear = { parts: { ...ROAD, torso: "bard-doublet" }, main: "rapier", off: "dagger", dyes: { jacket: "#6e2f22", lining: "#4a2018", shirt: "#e0d6c0", cloth: "#2c2624", leather: "#4a2c1e", trim: "#a08244" } };

/// Щит чудовиськ — дошки під шкірою: без герба й золота.
const HIDE_SHIELD = { jacket: "#5b452e", trim: "#3a2b1f", satin: "#45331f" } as const;
const GOBLIN: Wear = { parts: FURS, main: "sword", off: "shield", dyes: { leather: "#33271f", cloth: "#3b3227", fur: "#4a3b2c", metal: "#6f6a62", ...HIDE_SHIELD } };
const GOBLIN_BOSS: Wear = { parts: { ...FURS, arms: "bard-bracers", torso: "knight-cuirass", shoulders: "barbarian-fur" }, main: "sword", off: "shield", dyes: { metal: "#6a625a", leather: "#33271f", cloth: "#3b3227", fur: "#5a3a26", ...HIDE_SHIELD, lining: "#6a2a1c" } };
const BUGBEAR: Wear = { parts: { ...FURS, shoulders: "barbarian-fur" }, main: "mace", off: "shield", dyes: { leather: "#2f2620", cloth: "#3a3028", fur: "#4c3524", metal: "#6f6a62", ...HIDE_SHIELD } };
const ORC: Wear = { parts: { ...FURS, shoulders: "barbarian-fur" }, main: "axe", dyes: { leather: "#4a3222", cloth: "#4a5232", fur: "#5b4028", metal: "#6f6a62" } };
const KOBOLD: Wear = { parts: { ...FURS, feet: "monk-shins" }, main: "dagger", dyes: { leather: "#4a3626", cloth: "#6b5638", fur: "#5a4630" } };

const HUMAN = { race: "HUMAN_2014", size: "MEDIUM" } as const;
const guard: Folk = { ...HUMAN, wears: [GUARD], women: [2, 5] };
const knight: Folk = { ...HUMAN, wears: [KNIGHT, { ...KNIGHT, hasHelm: true }], women: [2, 5], ages: [0.4, 0.7] };
const veteran: Folk = { ...HUMAN, wears: [VETERAN], women: [3], ages: [0.55, 0.8], muscle: 0.75 };
const thug: Folk = { ...HUMAN, wears: [THUG, { ...THUG, off: "crossbow" }], women: [4], heightCm: [186, 200], muscle: 0.85, weight: 0.75 };
/// Гоблінська міна замість людської; вужча щелепа чи ширший рот ховають ікла в губах.
const SCOWL = { smile: -1, brow_heavy: 1.1, eyes_tilt: 2.4, mouth_wide: 2.2, lips_full: -2.5, eyes_big: 18, nose_long: 1.6, ears_big: 1.25, ears_long: 2 };
const GOBLIN_HEADS: Folk["heads"] = [
  { face: "lean", hair: "mane", eyes: "#f0c828", morphs: { nose_long: 2.2, nose_hook: 2, nose_wide: 1, jaw_narrow: 1.2, chin_long: 1.6, cheeks_full: -1.2 } },
  { face: "dwarf", hair: null, eyes: "#d8381c", morphs: { nose_long: -0.7, nose_wide: 2, nose_up: 1, jaw_wide: 2, chin_long: -0.8, cheeks_full: 2 } },
  { face: "warrior", hair: "crest", eyes: "#e8801c", morphs: { nose_long: 1.8, nose_wide: -0.5, nose_hook: 0.6, jaw_narrow: 1.2, cheekbones: 2, chin_long: 2, cheeks_full: -1.25, eyes_big: -10 } },
  { face: "orc", hair: "knot", eyes: "#b8d020", morphs: { nose_long: 0.2, nose_wide: 1.6, eyes_big: 20, eyes_tilt: 0, brow_heavy: -0.5, jaw_wide: 1.2, mouth_wide: 3 } },
  { face: "bard", hair: "tail", eyes: "#e8b020", morphs: { old: 1, nose_hook: 2, nose_long: 1.4, chin_long: 1.5, brow_heavy: 1.8, eyes_big: -6 } },
  { face: "elf", hair: "undercut", eyes: "#c82a18", morphs: { nose_up: 1, nose_long: -0.3, jaw_narrow: 1, ears_long: 2, ears_big: -0.2, eyes_tilt: 3 } },
];
const goblin: Folk = {
  race: "GOBLIN", size: "SMALL", women: [], ages: [0.45, 0.75], morphs: SCOWL, heads: GOBLIN_HEADS,
  wears: [GOBLIN, { ...GOBLIN, parts: { ...FURS, shoulders: "warlock-bones" } }, { ...GOBLIN, parts: { ...FURS, torso: "ranger-jerkin", feet: "monk-shins" } }],
  skins: ["#5f8a2c", "#8a8a28", "#4f6e30", "#a08a2a", "#6f7f45", "#7c6a2a"], hairs: ["#241c14", "#5a3018", "#17120e", "#6a665c", "#2e2216", "#5a3a20"],
};
/// Мрець: сіра шкіра, каламутні очі, запалі щоки й лахміття.
const wearRags = (parts: Partial<OutfitParts>, shirt: string, cloth: string): Wear => ({ parts: { legs: "bard-trousers", feet: "monk-shins", ...parts }, main: null, dyes: { shirt, cloth, leather: "#2e2a22", jacket: "#3a372c", lining: cloth, trim: "#2e2a22" } });
const RAGS = [wearRags({ torso: "monk-gi" }, "#5d5a47", "#39362b"), wearRags({ torso: "monk-gi" }, "#46403a", "#2f3029"), wearRags({ torso: "monk-gi" }, "#4a4f47", "#38302a")];
const zombie: Folk = {
  ...HUMAN, remains: "corpse", wears: RAGS, women: [2, 5], ages: [0.3, 0.45], muscle: 0.3, weight: 0.3, skins: ["#7d8a6a", "#87897a", "#6f7d68", "#8a8570", "#74806f", "#80866b"],
  morphs: { smile: -1, cheeks_full: -1.25, cheekbones: 1.3, brow_heavy: 0.8, eyes_tilt: -2, lips_full: -3, eyes_big: -6 }, eyes: "#c9cdb8", hairs: ["#3b362b", "#57534a", "#2b261e"], locks: ["crop", "mane"],
};
const BONES_DYES = { leather: "#3b2a1c", metal: "#5c4a3c", ...HIDE_SHIELD };
const bare = { torso: "monk-gi", legs: "bard-trousers", feet: "monk-shins" } as const;
const BONE_ARMS = [{ main: "sword", off: "shield" }, { main: "sword" }, { main: "bow" }] as const;
const skeleton: Folk = {
  ...HUMAN, remains: "bones",
  wears: [bare, { ...bare, shoulders: "knight-pauldrons" } as const].flatMap((parts) => BONE_ARMS.map((arms) => ({ parts, ...arms, dyes: BONES_DYES }))),
};
/// Вовкулака в гібридній подобі: від людського одягу лишилися штани й обмотки.
const WEREWOLF_LEGS = { legs: "bard-trousers", feet: "barbarian-boots" } as const;
const WEREWOLF_RAGS = { main: null, dyes: { shirt: "#4a4136", cloth: "#2f2a24", leather: "#2e2620", fur: "#3a2f26", jacket: "#2a251f", lining: "#2f2a24", trim: "#2a221c" } } as const;
const werewolf: Folk = {
  ...HUMAN, beast: "wolf", muscle: 0.95, weight: 0.65, heightCm: [203, 218], eyes: "#ffb21c",
  wears: [{ ...WEREWOLF_RAGS, parts: { ...WEREWOLF_LEGS, arms: "barbarian-wraps", torso: "barbarian-harness" } }, { ...WEREWOLF_RAGS, parts: { ...WEREWOLF_LEGS, torso: "monk-gi" } }, { ...WEREWOLF_RAGS, parts: { ...WEREWOLF_LEGS, torso: "barbarian-harness" } }],
  skins: ["#4a4038", "#6a6660", "#2c2824", "#6b4a32", "#8a8178", "#3a332c"],
};
const bugbear: Folk = { race: "BUGBEAR", size: "MEDIUM", wears: [BUGBEAR], women: [4], skins: ["#a9794a", "#96683d", "#b58858"], hairs: ["#a06c3a", "#8c5a30", "#b07f4c"] };
const orc: Folk = { race: "HALF_ORC", size: "MEDIUM", wears: [ORC], women: [3], muscle: 0.95, heightCm: [193, 208], skins: ["#6d7468", "#747a70", "#666c62"] };
const kobold: Folk = { race: "KOBOLD", size: "SMALL", wears: [KOBOLD], skins: ["#8e2c22", "#a34a2a", "#7a3420"] };

/// Істоти з тілом героя: одяг і зброя — за статблоком і картинкою картки. Решта омонімів лишається фігуркою з портретом.
const FOLK: Readonly<Record<string, Folk>> = {
  commoner: { ...HUMAN, wears: COMMONERS, women: [1, 2, 4], ages: [0.2, 0.85], muscle: 0.35 },
  bandit: { ...HUMAN, wears: BANDITS, women: [1, 4] },
  "bandit-captain": { ...HUMAN, wears: [CAPTAIN], women: [2, 5], ages: [0.35, 0.6] },
  guard, knight, veteran, "warrior-veteran": { ...veteran, wears: [{ ...VETERAN, main: "greatsword", off: null }] },
  thug, tough: thug, scout: { ...HUMAN, wears: [SCOUT, { ...SCOUT, parts: { ...SCOUT.parts, helm: "ranger-hood" }, hasHelm: true }], women: [1, 4] },
  "pirate-captain": { ...HUMAN, wears: [PIRATE], women: [2, 5], ages: [0.5, 0.75] }, swashbuckler: { ...HUMAN, wears: [SWASHBUCKLER], women: [1, 4] },
  goblin, "goblin-2024": goblin, "goblin-warrior": goblin, "goblin-minion": { ...goblin, wears: [{ ...GOBLIN, main: "dagger", off: null }] }, "goblin-boss": { ...goblin, wears: [GOBLIN_BOSS], heightCm: [118, 126], muscle: 0.8 },
  werewolf, bugbear, "bugbear-warrior": { ...bugbear, wears: [{ ...BUGBEAR, off: null }] }, orc, "orc-warrior-2024": orc, kobold, "kobold-warrior": kobold, zombie, "zombie-2024": zombie, skeleton, "skeleton-2024": skeleton,
};

export const listFolkKeys = () => Object.keys(FOLK);

/// Вигляд залежить лише від виду й id істоти на мапі, тож він той самий у всіх гравців і після перезавантаження.
export function findCreatureFolk(creatureKey: string, creatureId: number, size?: string | null): HeroRecipe | null {
  if (!Object.hasOwn(FOLK, creatureKey)) return null;
  const folk = FOLK[creatureKey], variant = creatureId % FOLK_VARIANTS;
  const recipe = suggestHeroRecipe({ seed: seedVariant(creatureKey, variant), race: folk.race, className: "FIGHTER", femininity: folk.women?.includes(variant) ? 1 : 0 });
  return recipe && dress(shapeBody(recipe, folk, variant, size), folk.wears[variant % folk.wears.length]);
}

/// Гребінь — зачіска героя, а не варти чи простолюду.
const calmHair = (hair: OutfitHair) => (hair === "crest" ? "crop" : hair);
const seedVariant = (key: string, variant: number) => [...key].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) + variant * 7919;
const LOWEST_CM = 90, HIGHEST_CM = 230;
/// Крок 5 обходить усі шість сходинок: зріст і вік не ростуть разом із номером.
const pickBetween = ([low, high]: readonly [number, number], variant: number, step: number) => low + ((high - low) * ((variant * step + 2) % FOLK_VARIANTS)) / (FOLK_VARIANTS - 1);

function shapeBody(recipe: HeroRecipe, folk: Folk, variant: number, size?: string | null): HeroRecipe {
  const { body } = recipe, growth = findActorBody(size ?? folk.size).height / findActorBody(folk.size).height;
  const heightCm = folk.heightCm ? pickBetween(folk.heightCm, variant, 5) : body.heightCm;
  const age = folk.ages ? pickBetween(folk.ages, variant, 5) : body.build.age;
  const head = folk.heads?.[variant % folk.heads.length];
  const hair = head ? head.hair : folk.locks ? folk.locks[variant % folk.locks.length] : calmHair(recipe.parts.hair);
  return {
    ...recipe, ...(head && { face: head.face }), remains: folk.remains, beast: folk.beast, morphs: { ...recipe.morphs, ...folk.morphs, ...head?.morphs }, parts: { ...recipe.parts, hair }, ...(folk.ages && { greying: undefined, ...suggestGreying(age) }),
    body: {
      ...body, heightCm: Math.round(Math.min(HIGHEST_CM, Math.max(LOWEST_CM, heightCm * growth))), build: { ...body.build, age, muscle: folk.muscle ?? body.build.muscle, weight: folk.weight ?? body.build.weight },
      skin: folk.skins?.[variant % folk.skins.length] ?? body.skin, hair: folk.hairs?.[variant % folk.hairs.length] ?? body.hair, eyes: head?.eyes ?? folk.eyes ?? body.eyes,
    },
  };
}

const BARE: OutfitParts = { torso: null, legs: null, feet: null, arms: null, shoulders: null, cloak: null, helm: null };
const dress = (recipe: HeroRecipe, { parts, dyes, main, off = null, hasHelm = false }: Wear): HeroRecipe => ({
  ...recipe, parts: { ...recipe.parts, ...BARE, ...parts }, dyes: { ...DEFAULT_APPEARANCE.dyes, ...dyes }, slots: { main, off }, helmetVisible: hasHelm,
});
