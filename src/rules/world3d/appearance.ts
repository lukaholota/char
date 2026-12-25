import { z } from "zod";
import { FACE_SLIDERS, HERO_SPECIES, readSpecies, type HeroSpecies } from "./heroes/species";
import { HERO_ITEMS, HERO_POSES } from "./heroes/items";
import { BEARDS, HAIRSTYLES, WARDROBE, WEAR_SLOTS, readPart, type WearPart, type WearSlot } from "./heroes/wardrobe";

/// shortcut: «bard» означає «тривимірна модель»; перейменувати, коли actor-crew перейде на prepareHero.
export const HERO_MODELS = ["figurine", "bard"] as const;
export const HERO_DYES = ["jacket", "lining", "cloak", "leather", "trim", "shirt", "cloth", "metal", "fur"] as const;
export const HERO_RIG = "biped-53";
/// Колір матеріалу, поки його не перефарбували: ним малюється і герой, і зразок у майстерні.
export const NATURAL_DYES: Record<(typeof HERO_DYES)[number], string> = { jacket: "#17494c", lining: "#123c40", cloak: "#4d2238", leather: "#6e4124", trim: "#1b2a2c", shirt: "#d8cbb0", cloth: "#40332b", metal: "#878a87", fur: "#5b4636" };
export type HeroModel = (typeof HERO_MODELS)[number];
export type HeroDye = (typeof HERO_DYES)[number];

const listKeys = <Key extends string>(facts: Readonly<Record<Key, unknown>>) => Object.keys(facts) as [Key, ...Key[]];
const share = z.number().min(0).max(1);
const color = z.string().regex(/^#[0-9a-f]{6}$/);
const wearPart = z.enum(listKeys(WARDROBE));
const item = z.enum(HERO_ITEMS).nullable();

const recipe = z.object({
  version: z.literal(2),
  rig: z.literal(HERO_RIG),
  model: z.enum(HERO_MODELS),
  body: z.object({
    species: z.enum(listKeys(HERO_SPECIES)),
    /// 0 — чоловіча будова, 1 — жіноча; між ними все можливе.
    femininity: share,
    heightCm: z.number().int().min(90).max(230),
    build: z.object({ muscle: share, weight: share, age: share, proportions: share }),
    skin: color, hair: color, eyes: color,
    stubble: share,
  }),
  morphs: z.partialRecord(z.enum(listKeys(FACE_SLIDERS)), share),
  parts: z.object({ hair: z.enum(listKeys(HAIRSTYLES)).nullable(), beard: z.enum(listKeys(BEARDS)).nullable(), ...(Object.fromEntries(WEAR_SLOTS.map((slot) => [slot, wearPart.nullable()])) as Record<WearSlot, z.ZodNullable<typeof wearPart>>) }),
  dyes: z.partialRecord(z.enum(HERO_DYES), color),
  slots: z.object({ main: item, off: item }),
  pose: z.enum(HERO_POSES),
  helmetVisible: z.boolean(),
}).superRefine(({ parts, slots }, check) => {
  const refuse = (message: string) => check.addIssue({ code: "custom", message });
  for (const slot of WEAR_SLOTS) if (parts[slot] && readPart(parts[slot]).slot !== slot) refuse("wrong_slot");
  /// Герой завжди вдягнений.
  if (!parts.torso || !parts.legs || !parts.feet) refuse("bare_body");
  /// shortcut: дві однакові речі не розрізняються за назвою моделі; зняти разом із парною зброєю.
  if (slots.main && slots.main === slots.off) refuse("same_item");
  if (slots.main === "shield" || slots.main === "lute") refuse("wrong_hand");
});
export type HeroRecipe = z.infer<typeof recipe>;
/// Назва, під якою рецепт ходить у протоколі світу.
export type HeroAppearance = HeroRecipe;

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

/// null — рецепт застарів або зіпсований; тоді герой стоїть фігуркою з портретом.
export function parseHeroAppearance(raw: unknown): HeroRecipe | null {
  const parsed = recipe.safeParse(upgradeRecipe(raw));
  return parsed.success ? parsed.data : null;
}

/// Перша версія знала одного барда й не мала ні виду, ні частин.
function upgradeRecipe(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || !("version" in raw) || raw.version !== 1) return raw;
  const { model, heightCm, build, skin, hair, eyes, stubble, dyes, carry } = raw as Record<string, unknown>;
  const pose = carry === "rapier" ? "armed" : carry === "lute" ? "play" : "rest";
  return { ...DEFAULT_APPEARANCE, model, body: { ...DEFAULT_APPEARANCE.body, heightCm, build, skin, hair, eyes, stubble }, dyes, pose };
}

/// Скільки якої виліпленої форми лежить у цій голові: вид, стать, вік і повзунки разом.
export function listFaceShares(recipe: HeroRecipe): Record<string, number> {
  const { body, morphs } = recipe;
  const { face } = readSpecies(body.species);
  const shares: Record<string, number> = { ...face, female: body.femininity, old: Math.max((face as Record<string, number>).old ?? 0, (body.build.age - 0.5) * 2, 0) };
  for (const [name, value] of Object.entries(morphs)) shares[name] = value;
  if (findHelm(recipe)?.closesEars) shares.ears_long = 0;
  return Object.fromEntries(Object.entries(shares).filter(([, value]) => value > 0));
}

const findHelm = ({ parts, helmetVisible, body }: HeroRecipe) => (helmetVisible && parts.helm && fitsHelm(body.species) ? readPart(parts.helm) : null);
/// Рогам і драконячій голові людські шоломи не налазять.
export const fitsHelm = (species: HeroSpecies) => !readSpecies(species).features.some((feature) => feature === "tiefling-horns" || feature === "dragon-head");

export function listWear(recipe: HeroRecipe): string[] {
  const { parts, body } = recipe;
  const torso = parts.torso && readPart(parts.torso);
  const isHidden: Partial<Record<WearSlot, boolean>> = { helm: !findHelm(recipe), legs: Boolean(torso?.closesLegs), cloak: !torso?.takesCloak || parts.shoulders !== null };
  const worn = WEAR_SLOTS.map((slot) => (isHidden[slot] ? null : parts[slot])).filter((part): part is WearPart => part !== null);
  const isGloved = parts.arms !== null && readPart(parts.arms).closesHands;
  return [...worn, ...readSpecies(body.species).features.filter((feature) => !(feature === "dragon-hands" && isGloved))];
}
export const showsHair = (recipe: HeroRecipe) => readSpecies(recipe.body.species).hasHair && !findHelm(recipe)?.closesHair;
