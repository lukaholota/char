import { findDefaultLook, type LootKind, type LootLook } from "./loot";

export const LOOT_SHAPES = [
  "sword", "greatsword", "rapier", "dagger", "axe", "greataxe", "hammer", "maul", "mace", "greatclub", "spear", "staff", "bow", "crossbow", "quiver", "wand",
  "shield", "plate", "leather", "hide", "cloth", "cloak", "boots", "gloves", "helm", "hat", "goggles",
  "potion", "scroll", "book", "ring", "amulet", "crown", "gem", "orb", "lute", "rope", "lantern", "candle", "jug", "bowl", "carpet", "box", "barrel", "bag",
] as const;
export type LootShape = (typeof LOOT_SHAPES)[number];
/// Назва й основа — англійською: «Bag of Holding», «GREATAXE».
export type LootSource = { kind: LootKind; type?: string; name: string; base?: string };

type ShapeRule = readonly [RegExp, LootShape | null];
const WEAPON_SHAPES: readonly ShapeRule[] = [
  [/musket|pistol|revolver|rifle|shotgun|laser|antimatter|thunderbuss|annihilator|destroyer|\bnet\b|sling|blowgun|scream|shears|leech|censer|unarmed|elbow/, null],
  [/whip|lash/, "rope"], [/ammunition|arrow/, "quiver"], [/rapier/, "rapier"], [/great ?sword/, "greatsword"], [/great ?axe/, "greataxe"], [/axe|adze/, "axe"], [/maul/, "maul"], [/great ?club/, "greatclub"], [/hammer|thrower|whelm|war ?pick/, "hammer"], [/crossbow/, "crossbow"], [/bow/, "bow"],
  [/dagger|\bdart|sickle|talon/, "dagger"], [/mace|flail|morning ?star|club/, "mace"], [/staff/, "staff"], [/spear|javelin|pike|halberd|glaive|lance|trident|^wave$/, "spear"], [/lute/, "lute"],
  [/sword|scimitar|blade|avenger|defender|flame tongue|frost brand|slayer|razor|nine lives/, "sword"],
];
const ARMOR_SHAPES: readonly ShapeRule[] = [[/unarmou?red|natural|draconic/, null], [/shield|buckler|aegis/, "shield"], [/leather|padded/, "leather"], [/hide/, "hide"], [/./, "plate"]];
const WONDROUS_SHAPES: readonly ShapeRule[] = [
  [/tattoo|house of cards|fortress|throne|servant|\bbelt|girdle/, null], [/\bbag\b|pouch|haversack|sack|dust|beans|powder|satchel|backpack/, "bag"],
  [/carpet/, "carpet"], [/folding boat|marvelous pigments/, "box"], [/apparatus/, "barrel"],
  [/amulet|necklace|medallion|periapt|talisman|brooch|scarab|emblem/, "amulet"], [/crown|circlet|coronet|headband/, "crown"], [/helm/, "helm"], [/\b(hat|cap)\b/, "hat"], [/goggles|^eyes of|lenses/, "goggles"],
  [/boots|slippers|greaves/, "boots"], [/gloves|gauntlets|bracers/, "gloves"], [/cloak|cape|mantle|wings/, "cloak"], [/\b(robe|clothes)\b/, "cloth"],
  [/book|tome|manual|libram|grimoire|codex|atlas|compendium|primer|treatise|archive|chronicle|manuscript|verses|demonomicon/, "book"],
  [/\b(gem|pearl|shard|stones?|ruby|lodestone|bead|crystal)\b(?! ball)/, "gem"], [/crystal ball|\borb\b|sphere|driftglobe|iron bands/, "orb"],
  [/lute|mandolin|cittern|bandore|instrument of (illusions|scribing)/, "lute"], [/quiver/, "quiver"], [/rope/, "rope"], [/lantern/, "lantern"], [/candle/, "candle"], [/jug|decanter|tankard/, "jug"], [/bottle|flask|vial|solvent|perfume|\bglue|ointment/, "potion"], [/bowl|cauldron|\bpot\b|brazier|censer|mortar/, "bowl"], [/staff|\bcane|crook|\bpole\b/, "staff"],
];
const SHAPES_BY_TYPE: Record<string, { shapes: readonly ShapeRule[]; rest: LootShape | null }> = {
  WEAPON: { shapes: WEAPON_SHAPES, rest: "sword" }, ARMOR: { shapes: ARMOR_SHAPES, rest: "plate" }, STAFF: { shapes: [], rest: "staff" }, WAND: { shapes: [], rest: "wand" }, ROD: { shapes: [], rest: "wand" },
  POTION: { shapes: [], rest: "potion" }, SCROLL: { shapes: [], rest: "scroll" }, RING: { shapes: [], rest: "ring" },
};
const SHAPE_BY_LOOK: Record<LootLook, LootShape> = { bundle: "bag", weapon: "sword", armor: "plate", potion: "potion", scroll: "scroll", jewel: "ring" };

/// null — такого предмета намалювати нічим: він лежить торбиною.
export function findOwnShape({ kind, type, name, base }: LootSource): LootShape | null {
  const { shapes, rest } = SHAPES_BY_TYPE[kind === "magic" ? type ?? "" : kind.toUpperCase()] ?? { shapes: WONDROUS_SHAPES, rest: null };
  const text = (base ?? name).replaceAll("_", " ").toLowerCase();
  const rule = shapes.find(([words]) => words.test(text));
  return rule ? rule[1] : rest;
}

/// Невпізнане гравець бачить торбиною: форма не каже більше, ніж назва від майстра. Вигляд, який майстер змінив сам, сильніший за справжній.
export function findLootShape(source: LootSource, { look, isUnidentified }: { look: LootLook; isUnidentified: boolean }, isGm: boolean): LootShape {
  if (isUnidentified && !isGm) return "bag";
  if (!isUnidentified && look !== findDefaultLook(source.kind, source.type)) return SHAPE_BY_LOOK[look];
  return findOwnShape(source) ?? "bag";
}

/// Беззбройний удар чи природний захист — рядки каталогу для розрахунків, а не речі.
export const isRealItem = (name: string) => !/^(UNARMED_STRIKE|UNARMORED_|NATURAL_ARMOR|DRACONIC_|HOMEBREW$)/.test(name);
