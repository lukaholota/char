import { CAT_EARS, CAT_FACES, CAT_FLUFFS, CAT_PATTERNS } from "./heroes/cat-traits";
import { z } from "zod";
import { DEFAULT_APPEARANCE, HEIGHT_RANGE_CM, HERO_DYES, HERO_MODELS, HERO_RIG } from "./appearance";
import { HEAD_BASES, HEAD_FACES } from "./heroes/head-bases";
import { BUILD_RANGES, DRAGON_CRESTS, FACE_RANGES, FACE_SLIDERS, HERO_SPECIES, HORN_SHAPES, type FaceSlider } from "./heroes/species";
import { HERO_ITEMS, HERO_POSES } from "./heroes/items";
import { ACCENT_PLACES, EYE_KINDS, HERO_SIDES, MARK_PATTERNS, MOST_SCARS, PATTERN_SIDES, SCAR_PLACES, SCAR_SHAPES } from "./heroes/marks";
import { BEARDS, HAIRSTYLES, WARDROBE, WEAR_SLOTS, readPart, type WearSlot } from "./heroes/wardrobe";

const listKeys = <Key extends string>(facts: Readonly<Record<Key, unknown>>) => Object.keys(facts) as [Key, ...Key[]];
const share = z.number().min(0).max(1);
const within = ([min, max]: readonly [number, number]) => z.number().min(min).max(max);
const isWithinRange = ([name, value]: [string, number | undefined]) => within(FACE_RANGES[name as FaceSlider]).safeParse(value).success;
const color = z.string().regex(/^#[0-9a-f]{6}$/);
const originCode = z.string().max(60).regex(/^[A-Z0-9_]+$/);
const wearPart = z.enum(listKeys(WARDROBE));
const item = z.enum(HERO_ITEMS).nullable();

/// Зайве звужується до краю, а сотих досить: рецепт їздить у кожному повідомленні світу.
const trimmedShare = z.number().transform((value) => Math.round(Math.min(1, Math.max(0, value)) * 100) / 100);
const skinInk = z.object({ pattern: z.enum(MARK_PATTERNS), side: z.enum(PATTERN_SIDES), color, strength: trimmedShare });
const scar = z.object({ shape: z.enum(SCAR_SHAPES), place: z.enum(SCAR_PLACES), side: z.enum(HERO_SIDES), strength: trimmedShare });
/// Незнайома мітка зникає сама, решта героя лишається.
const marks = z.object({
  scars: z.array(scar.nullable().catch(null)).transform((scars) => scars.filter((each) => each !== null).slice(0, MOST_SCARS)).optional().catch(undefined),
  tattoo: skinInk.optional().catch(undefined),
  paint: skinInk.optional().catch(undefined),
  freckles: trimmedShare.optional().catch(undefined),
  moles: trimmedShare.optional().catch(undefined),
});
export type HeroMarks = z.infer<typeof marks>;
/// Друге око: інше за кольором, більмо або штучне. Бік — самого героя.
const otherEye = z.object({ side: z.enum(HERO_SIDES), color, kind: z.enum(EYE_KINDS) });
/// Скільки сивих волосин у зачісці, на скронях і в бороді.
const greying = z.object({ hair: trimmedShare, temples: trimmedShare, beard: trimmedShare });
const hairAccent = z.object({ where: z.enum(ACCENT_PLACES), side: z.enum(HERO_SIDES), color });
export type HairAccent = z.infer<typeof hairAccent>;
/// Роги замість типових для виду; без кольору — рідний колір виду.
const horns = z.object({ shape: z.enum(HORN_SHAPES), color: color.optional(), broken: z.enum(HERO_SIDES).optional() });

/// Домашня кішка замість типової табаксі: масть, барва візерунка, пухнастість, морда й вуха.
const cat = z.object({ pattern: z.enum(CAT_PATTERNS), color, fluff: z.enum(CAT_FLUFFS), face: z.enum(CAT_FACES), ears: z.enum(CAT_EARS) });
export type HeroCat = z.infer<typeof cat>;

const recipe = z.object({
  version: z.literal(2),
  rig: z.literal(HERO_RIG),
  /// Вигляд, з яким героя створено; без поля він лишається таким, як його зберегли.
  styling: z.literal(2).optional().catch(undefined),
  /// Гравець сам рушив вік збереженого героя: старіння нове, решта вигляду — як збережено.
  aging: z.literal(2).optional().catch(undefined),
  /// Раса й підраса чи родовід з креатора: від них назва в майстерні й рідні барви. Без поля — лише тіло.
  origin: z.object({ race: originCode, lineage: originCode.nullable() }).optional().catch(undefined),
  model: z.enum(HERO_MODELS),
  body: z.object({
    species: z.enum(listKeys(HERO_SPECIES)),
    /// 0 — чоловіча будова, 1 — жіноча; між ними все можливе.
    femininity: share,
    heightCm: z.number().int().min(HEIGHT_RANGE_CM.low).max(HEIGHT_RANGE_CM.high),
    build: z.object({ muscle: within(BUILD_RANGES.muscle), weight: within(BUILD_RANGES.weight), age: share, proportions: within(BUILD_RANGES.proportions), bust: within(BUILD_RANGES.bust).optional(), butt: within(BUILD_RANGES.butt).optional() }),
    skin: color, hair: color, eyes: color,
    stubble: share,
  }),
  /// Незнайома голова чи обличчя не псують героя: він бере голову свого виду з типовим обличчям.
  head: z.enum(HEAD_BASES).optional().catch(undefined),
  face: z.enum(HEAD_FACES).optional().catch(undefined),
  marks: marks.optional().catch(undefined),
  otherEye: otherEye.optional().catch(undefined),
  greying: greying.optional().catch(undefined),
  hairAccent: hairAccent.optional().catch(undefined),
  horns: horns.optional().catch(undefined),
  wingColor: color.optional().catch(undefined),
  crest: z.enum(DRAGON_CRESTS).optional().catch(undefined),
  cat: cat.optional().catch(undefined),
  /// Нежить: "bones" — замість тіла й одягу кістки, "corpse" — тіло мерця в рваному.
  remains: z.enum(["bones", "corpse"]).optional().catch(undefined),
  beast: z.enum(["wolf"]).optional().catch(undefined),
  /// Істота з бестіарію, якій мало рис раси: свої вуха, ширша статура й сутулість; dread — очі світяться, а постава пряма.
  monster: z.enum(["goblin", "kobold", "brute", "dread", "charm"]).optional().catch(undefined),
  morphs: z.partialRecord(z.enum(listKeys(FACE_SLIDERS)), z.number()).refine((morphs) => Object.entries(morphs).every(isWithinRange)),
  parts: z.object({ hair: z.enum(listKeys(HAIRSTYLES)).nullable(), beard: z.enum(listKeys(BEARDS)).nullable(), ...(Object.fromEntries(WEAR_SLOTS.map((slot) => [slot, wearPart.nullable()])) as Record<WearSlot, z.ZodNullable<typeof wearPart>>) }),
  dyes: z.partialRecord(z.enum(HERO_DYES), color),
  slots: z.object({ main: item, off: item }),
  pose: z.enum(HERO_POSES),
  helmetVisible: z.boolean(),
}).superRefine(({ parts, slots, beast, monster, remains }, check) => {
  const refuse = (message: string) => check.addIssue({ code: "custom", message });
  for (const slot of WEAR_SLOTS) if (parts[slot] && readPart(parts[slot]).slot !== slot) refuse("wrong_slot");
  /// Герой завжди вдягнений; істоті бестіарію можна голий торс і босі ноги.
  if (!parts.legs || (!(beast || monster || remains) && !(parts.torso && parts.feet))) refuse("bare_body");
  /// shortcut: дві однакові речі не розрізняються за назвою моделі; зняти разом із парною зброєю.
  if (slots.main && slots.main === slots.off) refuse("same_item");
  if (slots.main === "shield" || slots.main === "lute") refuse("wrong_hand");
});
export type HeroRecipe = z.infer<typeof recipe>;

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
