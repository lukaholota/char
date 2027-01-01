import { findFace, readCoveredEars, readFaceYears, readHeadShares } from "./heroes/head-bases";
import { findBackCover, growsHair, hasBeastHead, hasSteedBody, readSpecies, type HeroSpecies, SLIDER_REACH } from "./heroes/species";
import { HERO_SIDES } from "./heroes/marks";
import { isCat, listCatParts } from "./heroes/cats";
import { WEAR_SLOTS, readPart, type WearPart, type WearSlot } from "./heroes/wardrobe";
import type { HeroRecipe } from "./parse-appearance";

export type { HairAccent, HeroMarks, HeroRecipe } from "./parse-appearance";

/// shortcut: «bard» означає «тривимірна модель»; перейменувати, коли actor-crew перейде на prepareHero.
export const HERO_MODELS = ["figurine", "bard"] as const;
export const HERO_DYES = ["jacket", "lining", "cloak", "leather", "trim", "shirt", "cloth", "metal", "fur", "satin"] as const;
export const HERO_RIG = "biped-53";
/// Колір матеріалу, поки його не перефарбували: ним малюється і герой, і зразок у майстерні.
export const NATURAL_DYES: Record<(typeof HERO_DYES)[number], string> = { jacket: "#17494c", lining: "#123c40", cloak: "#4d2238", leather: "#6e4124", trim: "#1b2a2c", shirt: "#d8cbb0", cloth: "#40332b", metal: "#878a87", satin: "#93703c", fur: "#5b4636" };
export type HeroModel = (typeof HERO_MODELS)[number];
export type HeroDye = (typeof HERO_DYES)[number];

/// Назва, під якою рецепт ходить у протоколі світу.
export type HeroAppearance = HeroRecipe;

export const HEIGHT_RANGE_CM = { low: 60, high: 280 } as const;

export const DEFAULT_APPEARANCE: HeroRecipe = {
  version: 2,
  rig: HERO_RIG,
  model: "figurine",
  body: { species: "halfElf", femininity: 0, heightCm: 180, build: { muscle: 0.6, weight: 0.42, age: 0.5, proportions: 0.9 }, skin: "#d3a48d", hair: "#4a3324", eyes: "#6a5234", stubble: 0.75 },
  morphs: {},
  parts: { hair: "mane", beard: null, torso: "bard-doublet", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers", shoulders: null, cloak: "bard-cloak", helm: null },
  dyes: { jacket: "#17494c", lining: "#93703c", cloak: "#4d2238", leather: "#6e4124", trim: "#c69547" },
  slots: { main: "rapier", off: "lute" },
  pose: "rest",
  helmetVisible: true,
};

/// Скільки зморшок уже має обличчя посередині шкали віку; гладке молодшати не має куди.
export const readPrimeYears = (recipe: HeroRecipe) => Math.max(readHeadShares(recipe).shares.old ?? 0, readFaceYears(findFace(recipe)));

/// Скільки якої виліпленої форми лежить у цій голові: вид, стать, вік і повзунки разом.
/// Повний хід цих форм — уже карикатура: повзунок веде лише до краю живого обличчя.
export function listFaceShares(recipe: HeroRecipe): Record<string, number> {
  const { body, morphs } = recipe;
  const { shares: born, strength } = readHeadShares(recipe);
  const face = findFace(recipe), prime = readPrimeYears(recipe), later = body.build.age * 2 - 1;
  const shares: Record<string, number> = { ...born, old: prime + later * (later > 0 ? 1 - prime : prime) };
  for (const [name, value] of Object.entries(morphs)) shares[name] = value * (SLIDER_REACH[name] ?? 1);
  if (face !== "plain") shares[`face-${face}`] = strength;
  if (findHelm(recipe)?.closesEars) shares.ears_long = readCoveredEars(recipe);
  return Object.fromEntries(Object.entries(shares).filter(([, value]) => value !== 0));
}

const findHelm = ({ parts, helmetVisible, body, horns, beast, monster }: HeroRecipe) => (helmetVisible && parts.helm && fitsHelm({ body, horns, beast, monster }) ? readPart(parts.helm) : null);
/// Звіроподоба заміняє голову, хвіст і ступні будь-якої раси.
const BEAST_FEATURES = { wolf: ["wolf-head", "wolf-tail", "wolf-claws", "leonin-feet"] } as const;
const MONSTER_FEATURES = { goblin: ["goblin-ears"], kobold: [], brute: [], dread: [] } as const;
/// Рогам, вінцю, плавцям, камінню й нелюдській голові людські шоломи не налазять.
export const fitsHelm = (recipe: Pick<HeroRecipe, "body" | "horns" | "crest" | "beast" | "monster">) => !recipe.beast && !hasBeastHead(recipe.body.species) && !listFeatures(recipe).some((feature) => /horns|crown|fins|(stones|gears)$/.test(feature));

/// Лапи, копита й пташині ступні стоять замість взуття.
export const fitsBoots = (species: HeroSpecies) => !readSpecies(species).features.some((feature) => /-(feet|steed)$/.test(feature));

/// Зламаний ріг — той самий пеньок, на який не вдягли кінчика.
const listHorns = ({ shape, broken }: NonNullable<HeroRecipe["horns"]>) => [`horns-${shape}`, ...HERO_SIDES.filter((side) => side !== broken).map((side) => `horns-${shape}-${side}`)];
/// Драконяча голова має власні роги, виліплені разом із нею.
const listSpeciesFeatures = (species: HeroSpecies, crest: HeroRecipe["crest"] = "swept") => {
  const { features } = readSpecies(species);
  return features.includes("dragon-head") ? [...features, `dragon-crest-${crest}`] : [...features];
};
function listFeatures({ body, horns, crest, cat, beast, monster }: Pick<HeroRecipe, "body" | "horns" | "crest" | "cat" | "beast" | "monster">): string[] {
  if (beast) return [...BEAST_FEATURES[beast]];
  if (monster && monster !== "charm") return [...listSpeciesFeatures(body.species, crest), ...MONSTER_FEATURES[monster]];
  const { hasHair } = readSpecies(body.species);
  const features = listSpeciesFeatures(body.species, crest);
  if (cat && isCat(body.species)) return [...listCatParts(cat), ...features.filter((feature) => !/-(head|tail)$/.test(feature))];
  return horns && hasHair ? [...features.filter((feature) => !/^horns-|^tiefling-horns$/.test(feature)), ...listHorns(horns)] : features;
}

export function isClashing(parts: HeroRecipe["parts"], slot: WearSlot): boolean {
  const part = parts[slot];
  return Boolean(part && parts.torso && readPart(parts.torso).clashes?.includes(part));
}

/// Збруя лишає груди голими, тож жінці під неї йде смуга.
const listChestCovers = ({ parts, body }: Pick<HeroRecipe, "parts" | "body">) => (parts.torso === "fiend-harness" && body.femininity > 0 ? ["fiend-band"] : []);

export function listWear(recipe: HeroRecipe): string[] {
  const { parts, body } = recipe;
  const torso = parts.torso && readPart(parts.torso);
  const isHidden: Partial<Record<WearSlot, boolean>> = { helm: !findHelm(recipe), legs: Boolean(torso?.closesLegs) || hasSteedBody(body.species), feet: Boolean(recipe.beast) || !fitsBoots(body.species), cloak: hasSteedBody(body.species) || (recipe.monster !== "dread" && (!torso?.takesCloak || (parts.shoulders !== null && !isClashing(parts, "shoulders")))) || findBackCover(body.species) !== null };
  const worn = WEAR_SLOTS.map((slot) => (isHidden[slot] || isClashing(parts, slot) ? null : parts[slot])).filter((part): part is WearPart => part !== null);
  const isGloved = parts.arms !== null && readPart(parts.arms).closesHands;
  return [...worn, ...listChestCovers(recipe), ...listFeatures(recipe).filter((feature) => !(feature.endsWith("-hands") && isGloved))];
}
export const growsOwnHair = ({ body, beast }: HeroRecipe) => !beast && growsHair(body.species);
export const showsHair = (recipe: HeroRecipe) => growsOwnHair(recipe) && !findHelm(recipe)?.closesHair;
