import { Color, MathUtils } from "three";
import { listFaceShares, listWear, growsOwnHair, NATURAL_DYES, showsHair, type HeroDye, type HeroRecipe } from "@/rules/world3d/appearance";
import { findExtremes, findStature, PLAIN_BUILD } from "@/rules/world3d/hero-build";
import { isCat } from "@/rules/world3d/heroes/cats";
import { findHeadBase } from "@/rules/world3d/heroes/head-bases";
import { layScarGaps } from "@/rules/world3d/heroes/marks";
import { growsHair, hasBeastHead, hasSteedBody, readSpecies, type HeroSpecies } from "@/rules/world3d/heroes/species";
import { readPart } from "@/rules/world3d/heroes/wardrobe";
import type { CostumeDyes } from "./costume-material";
import type { BoneScales } from "./shape-body";
import { layCatPelt } from "./pelt";
import { findCardHair, GREY_FADE } from "./strand-detail";
import type { StrandLook } from "./strand-hair";
import type { HeroLook } from "./tailored-hero";

/// Сталі властивості волосся й шкіри еталонного героя; колір, статуру й тканини задає рецепт.
const HAIR = { width: 0.0021, taper: 0.3, gloss: 0.6, spread: 0.42, thins: 2.6, solid: 2.2, loose: 0.0008, lock: 13 };
/// Коротка стрижка й борода — дрібні пучки: широка стрічка завдовжки сантиметр виглядає лускою.
const CROPPED = { width: 0.0007, taper: 0.3, gloss: 0.45, lock: 5 };
const SHORT_CUTS = new Set(["crop", "crest", "ring", "quiff"]);
const BEARD = { ...HAIR, width: 0.0005, taper: 0.25, gloss: 0.4, solid: 1.4, lock: 4 };
const BROWS = { width: 0.00026, taper: 0.2, gloss: 0.2, spread: 0.3, thins: 9, solid: 0.7, lock: 2 };
/// Чиї брови не схожі на людські: у дворфа кошлаті й нависають, у пів-орка рідкі й короткі.
const BROW_PACKS: Partial<Record<HeroRecipe["body"]["species"], string>> = { dwarf: "brows-bushy", duergar: "brows-bushy", halfOrc: "brows-sparse" };
const BUSHY = { width: 0.0005 };
/// Небо фарбує світлі брови в синє; ця домішка тримає їх теплими.
const GREY_WARMTH = "#9a7a52";
const LASHES = { width: 0.00021, taper: 0.1, gloss: 0.1, spread: 0.12, thins: 14, solid: 2.6 };
/// Вії й у білявих темніші за волосся: до кольору волосся світлішають лише кінчики.
const LASH_DYE = "#1d120c";
/// Скільки волосся затемнює шкіру: на щоках, підборідді й над губою. Ключ — той самий набір пасом, що росте.
const NO_COVER = [0, 0] as const;
const NO_BEARD = [0, 0, 0] as const;
const BEARD_COVER: Record<string, readonly [cheeks: number, chin: number, lip: number]> = { short: [0.65, 1.1, 1.1], full: [0.88, 1.15, 1.15], long: [0.88, 1.15, 1.15], braids: [0.88, 1.15, 1.15], whiskers: [0.88, 1.15, 1.15], goatee: [0, 1.1, 1.1], chin: [0, 1.1, 0] };
const findBeardPack = ({ body, parts }: HeroRecipe) => (body.species === "halfOrc" && parts.beard === "goatee" ? "chin" : parts.beard);
/// Голена голова: фарба під гребенем і вінцем не має виглядати шапочкою.
const SHAVEN = new Set(["crest", "ring"]);
const HALF_SHAVEN = new Set(["undercut"]);
const DYED: Record<HeroDye, readonly (keyof CostumeDyes)[]> = { jacket: ["velvet"], lining: ["jacquard"], cloak: ["cloak"], leather: ["leather"], trim: ["braid"], shirt: ["linen"], cloth: ["wool"], metal: ["steel"], fur: ["fur"], satin: ["satin"] };
const readLightness = (color: string) => new Color(color).getHSL({ h: 0, s: 0, l: 0 }, "srgb").l;

/// Дуже світла шкіра: без власного рожевого вона сіра, а плями й пори на ній виглядають брудом.
const findFairness = (skin: string) => MathUtils.smoothstep(readLightness(skin), 0.7, 0.8);

const shade = (color: string, light: number) => `#${new Color(color).multiplyScalar(light).getHexString()}`;
const mix = (color: string, other: string, share: number) => `#${new Color(color).lerp(new Color(other), share).getHexString()}`;

/// Небо й обробка кадру додають шкірі насиченості; палітра вже має свою, тож частину забираємо наперед.
const PALLOR = 0.22;
/// У тіні небо й розсіювання зсувають шкіру в рожеве; жовтішою вона приходить наперед.
const WARMTH = new Color(0.98, 1.03, 0.97);
const ROSE = new Color(1, 0.98, 0.99);
/// Губи — та сама шкіра, крізь яку видно більше крові, а не окрема фарба.
const LIP_TINT = { man: new Color(0.5, 0.435, 0.425), woman: new Color(0.83, 0.71, 0.7) };
const SCLERA = "#cdc3b9";
const calmSclera = (skin: string, share: number) => shade(mix(SCLERA, "#b89f86", 0.32 * share), 1 - (0.05 + 0.18 * (1 - findPaleness(skin))) * share);
const calmIris = (iris: string, share: number) => shade(mix(iris, shade("#ffffff", new Color(iris).g), 0.3 * share), 1 - 0.3 * share);
/// На світлій голеній щоці чоловічий рельєф у тіні читається як бруд.
const findSmoothness = (skin: string) => MathUtils.smoothstep(readLightness(skin), 0.66, 0.73);
const findPaleness = (skin: string) => MathUtils.smoothstep(readLightness(skin), 0.4, 0.72);
const tintLips = (skin: string, femininity: number) => `#${new Color(skin).multiply(LIP_TINT.man.clone().lerp(LIP_TINT.woman, femininity)).getHexString()}`;

/// На темній шкірі світліші за неї губи виглядають помадою.
const findLipShade = (skin: string, lips: string) => Math.min(1, ((readLightness(skin) / readLightness(lips)) * 0.9) ** 2.2);

/// Жива світла шкіра відбиває не більше ≈ 43 % світла: зразок із палітри як є світиться в тіні порцеляною.
const calmSkin = (color: string) => {
  const { r, g, b } = new Color(color);
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const fair = findFairness(color);
  const grey = `#${new Color(light, light, light).getHexString()}`;
  const warm = `#${new Color(mix(color, grey, PALLOR * (1 - 4.6 * fair))).multiply(WARMTH.clone().lerp(ROSE, fair)).getHexString()}`;
  return shade(warm, Math.min(1 - 0.24 * MathUtils.smoothstep(light, 0.08, 0.45), 0.43 / Math.max(light, 0.01)));
};

/// Білка у звірів майже не видно: навколо райдужки око темне.
const BEAST_SCLERA = "#1a110b";
/// Шерсть кольору шкіри з рецепта, ікла й пазурі кольору кістки, очі світяться.
const BEAST_LOOKS = {
  wolf: {
    pelt: { name: "Шерсть", spots: 0, belly: 0.4 }, horn: "#e8e0c8", gaze: { glow: 0.5, slit: 0, irisSize: 2.4 }, hasHair: false,
    bones: { upperarm: { long: 1.1, thick: 1.34 }, lowerarm: { long: 1.14, thick: 1.4 }, hand: { long: 1.3, thick: 1.36 }, clavicle: { long: 1.3, thick: 1.2 }, spine_02: { long: 1, thick: 1.16 }, spine_03: { long: 1, thick: 1.36 }, neck: { long: 0.9, thick: 1.5 }, thigh: { thick: 1.2 }, calf: { thick: 1.16 }, foot: { long: 1.14, thick: 1.2 }, head: { long: 1.14, thick: 1.14 } },
  },
};
const BEAST_CLAW = "#2a2420";
const DREAD_GLOW = 0.7;
/// Спокусниця: темні винні губи й пишніші груди під корсетом.
const CHARM_LIPS = "#560d22";
const CHARM_BUST = 0.9;
/// У скільки разів громило товщий за людей свого виду.
const BRUTE_BULK = { spine_01: 1.08, spine_02: 1.16, spine_03: 1.22, neck: 1.2, clavicle: 1.1, upperarm: 1.22, lowerarm: 1.18, hand: 1.1, thigh: 1.14, calf: 1.12 } as const;
function broadenBones(scales: BoneScales): BoneScales {
  return { ...scales, ...Object.fromEntries(Object.entries(BRUTE_BULK).map(([bone, bulk]) => [bone, { ...scales[bone as keyof typeof BRUTE_BULK], thick: (scales[bone as keyof typeof BRUTE_BULK]?.thick ?? 1) * bulk }])) };
}

export function buildLookFromRecipe(recipe: HeroRecipe): HeroLook {
  const { body, dyes, slots } = recipe;
  const parts = growsOwnHair(recipe) ? recipe.parts : { ...recipe.parts, hair: null, beard: null };
  const species = { ...readSpecies(body.species), ...(recipe.beast && BEAST_LOOKS[recipe.beast]) };
  const aging = findAging(recipe);
  /// Юнацький румʼянець — лише для людської шкіри: зелену луску й панцир він робить сіро-бежевими.
  const canBlush = !recipe.beast && !hasBeastHead(body.species) && !species.metal;
  const cat = isCat(body.species) ? recipe.cat : undefined;
  const skin = cat || recipe.beast || recipe.monster ? body.skin : ageSkin(calmSkin(body.skin), canBlush ? aging : { ...aging, young: 0 });
  const { flesh } = species;
  const charmLips = recipe.monster === "charm" && body.femininity > 0.5 ? CHARM_LIPS : undefined;
  const gaze = recipe.monster === "dread" ? { ...species.gaze, glow: DREAD_GLOW } : species.gaze;
  const morphs = ageFace(openEyes(listFaceShares(recipe), recipe), recipe, aging);
  const hair = greyScalp(recipe);
  const agedBody = ageBody(body.build, aging);
  return {
    build: { ...PLAIN_BUILD, ...agedBody, bust: charmLips ? CHARM_BUST : body.build.bust ?? PLAIN_BUILD.bust, tallness: 0.6, feminine: body.femininity, traits: {} },
    height: (body.heightCm / 100) * findStature(agedBody), scales: recipe.monster === "brute" ? broadenBones(species.bones) : species.bones, head: findHeadBase(recipe), morphs: exaggerateFace(morphs, agedBody), gear: slots, isSkeleton: recipe.remains === "bones", stoop: recipe.beast ? "beast" : recipe.monster === "dread" || recipe.monster === "charm" ? null : recipe.monster, wear: listWear(recipe), worn: recipe.remains === "corpse" ? "grave" : parts.torso ? readPart(parts.torso).worn : undefined,
    skin: {
      slime: species.isSlime ? { height: body.heightCm / 100 } : undefined, isRotten: recipe.remains === "corpse", pelt: species.pelt && { ...(cat ? layCatPelt(species.pelt, cat) : species.pelt), height: body.heightCm / 100 }, fur: species.hasFurryLimbs && { color: shade(hair, 0.8), height: body.heightCm / 100, isWhole: species.hasFurryFace }, metal: species.metal && { color: species.metal.color ?? skin, height: body.heightCm / 100 }, skin, lips: charmLips ?? shade(mix(mix(tintLips(skin, body.femininity), skin, 0.45 * aging.old), shade(flesh.lips, findLipShade(skin, flesh.lips)), 0.08 + (0.14 + 0.26 * findPaleness(skin)) * body.femininity), 1 - 0.26 * findPaleness(skin) * body.femininity), lipShare: charmLips ? 0.85 : species.hasHair ? Math.min(1, flesh.lipShare * (1.9 - 0.4 * body.femininity)) : 0, lids: flesh.lids, rested: recipe.monster === "charm" ? 1 : Math.max(0.65 * body.femininity, 0.9 * aging.young) * (1 - 0.7 * aging.old), depth: (recipe.monster === "charm" ? 0.5 : 1) * flesh.depth * (1 - 0.5 * findFairness(body.skin)) * (1 - 0.5 * aging.young - 0.25 * aging.old), blood: flesh.blood, old: Math.max(0, morphs.old ?? 0), folds: findFolds(morphs.old ?? 0, isAging(recipe)), fair: species.hasHair && recipe.monster !== "dread" ? findFairness(body.skin) : 0, feminine: body.femininity, muscle: findDefinition(body.build, aging, body.femininity), relief: (recipe.monster === "charm" ? 0.35 : 1) * (flesh.relief ?? 1) * (1.6 - 0.7 * Math.max(body.femininity, parts.beard ? 0 : findSmoothness(body.skin))) * (1 - 0.2 * findFairness(body.skin)) * (1 - 0.7 * aging.young - 0.35 * aging.old), gloss: 1.18, stubble: recipe.monster === "charm" ? body.stubble : Math.max(body.stubble, flesh.stubble * Math.max(0, 1 - 2 * body.femininity)), beard: shade(turnGrey(body.hair, readGrey(recipe).beard * 0.9), 0.9), beardCover: BEARD_COVER[findBeardPack(recipe) ?? ""] ?? NO_BEARD,
      brow: recipe.styling ? dyeBrows(recipe) : shade(tintBrow(calmHair(greyBrow(recipe)), body.femininity), 0.8), browCover: !growsOwnHair(recipe) ? NO_COVER : body.femininity > 0.5 ? [0, 0.7] : [0.75, 0],
      ...(findCardHair(`hair-${parts.hair}`) ? { hair: lightenParting(shade(calmHair(hair), 0.46), hair, skin), cover: HALF_SHAVEN.has(parts.hair ?? "") ? 0.88 : 2 } : parts.hair && !SHAVEN.has(parts.hair) ? { hair: lightenParting(shade(hair, 0.72), hair, skin), cover: 1 } : { hair: shade(hair, 0.72), cover: 0.11 }), marks: species.hasHair ? addAgeSpots(recipe.marks, aging.old) : undefined,
    },
    eyes: { isAwake: !!recipe.styling, feminine: body.femininity, iris: gaze.glow ? body.eyes : calmIris(body.eyes, body.femininity), ring: "#12100c", sclera: species.pelt ? mix(BEAST_SCLERA, body.eyes, 0.2) : gaze.glow ? mix(SCLERA, body.eyes, 0.3) : calmSclera(body.skin, body.femininity), pupil: 0.34, ...gaze, ...(cat && CAT_GAZE), other: recipe.otherEye && { side: recipe.otherEye.side, kind: recipe.otherEye.kind, iris: recipe.otherEye.kind === "living" && !gaze.glow ? calmIris(recipe.otherEye.color, body.femininity) : recipe.otherEye.color } },
    strands: findStrands(recipe),
    dyes: { horn: recipe.horns?.color ?? (recipe.beast ? BEAST_CLAW : species.horn), keratin: recipe.beast ? BEAST_CLAW : species.horn, plate: species.metal?.color ?? skin, slime: skin, hide: species.features.includes("demon-wings") ? recipe.wingColor ?? shade(skin, 0.32) : skin, pelt: hasSteedBody(body.species) ? shade(body.hair, 0.8) : species.hasFurryLimbs ? shade(hair, 0.8) : skin, ...Object.fromEntries(Object.entries({ ...NATURAL_DYES, ...dyes }).flatMap(([dye, color]) => DYED[dye as HeroDye].map((kind) => [kind, color]))) },
  };
}

/// Домашній кіт дивиться ширшою зіницею: вузька щілина робить морду сердитою.
const CAT_GAZE = { glow: 0.1, slit: 0.45, irisSize: 2.5, pupil: 0.75 };

/// Вік 0,5 — близько сорока: там змін немає. Герой, збережений до цього, старіє, як і раніше.
const isAging = ({ styling, aging }: HeroRecipe) => !!(styling || aging);
function findAging(recipe: HeroRecipe) {
  const later = isAging(recipe) ? recipe.body.build.age * 2 - 1 : 0;
  return { young: Math.max(0, -later), old: Math.max(0, later) };
}
type Aging = ReturnType<typeof findAging>;

/// Вік забирає лише набране понад нуль: гротескно худого чи горбатого він не випрямляє.
const shrink = (value: number, share: number) => Math.min(value, value * share);
const ageBody = (build: HeroRecipe["body"]["build"], { young, old }: Aging) => ({
  ...build, muscle: shrink(build.muscle, 1 - 0.5 * young - 0.45 * old), weight: shrink(build.weight, 1 - 0.4 * young), proportions: shrink(build.proportions, 1 - 0.6 * old),
});

/// Рельєф видно лише в справді мʼязистих: у звичайного героя шкіра гладка, жир і жіночність його ховають. Юність обʼєм зменшує, а прес — ні.
const findDefinition = ({ muscle, weight }: HeroRecipe["body"]["build"], { old }: Aging, femininity: number) =>
  MathUtils.smoothstep(muscle * (1 - 0.45 * old), 0.55, 0.95) * (1 - 0.6 * femininity) * (1 - 0.7 * MathUtils.smoothstep(weight, 0.55, 1.1));

/// Перші зморшки — близько двадцяти п'яти, у сорок їх видно з першого погляду; повзунок «Зморшки» лишається головнішим.
const FIRST_LINES = 0.15;
/// Повні щоки й вузька щелепа видають юність раніше за гладку шкіру.
const YOUTH = { cheeks_full: 1, jaw_narrow: 0.8, eyes_big: 0.4, lips_full: 0.3, smile: 0.5 } as const;
/// Малі очі під важкими бровами здаються сонними, хоч повіки й розкриті.
const WIDER_EYES: Partial<Record<HeroSpecies, number>> = { dwarf: 0.4, duergar: 0.4, halfOrc: 0.3 };
function openEyes(shares: Record<string, number>, { styling, body }: HeroRecipe): Record<string, number> {
  const wider = WIDER_EYES[body.species];
  return styling && wider ? { ...shares, eyes_big: (shares.eyes_big ?? 0) + wider } : shares;
}

function ageFace(shares: Record<string, number>, recipe: HeroRecipe, { young }: Aging): Record<string, number> {
  const { morphs, body } = recipe;
  if (!isAging(recipe) || morphs.old !== undefined) return shares;
  const lined = shares.old ?? 0, later = (body.build.age - FIRST_LINES) / (1 - FIRST_LINES);
  const ancient = findExtremes(body.build).ancient;
  if (!readSpecies(body.species).hasHair) return { ...shares, old: Math.max(lined, later, 0) + ancient };
  const softened = Object.fromEntries(Object.entries(YOUTH).map(([name, share]) => [name, Math.min(1, (shares[name] ?? 0) + share * young)]));
  return { ...shares, ...(young > 0 ? softened : {}), old: later > 0 ? Math.max(lined, later) + ancient : lined - 0.25 * young };
}

/// Понад одиницю зморшки стають давниною з обвислими щоками; товсте й виснажене тіло мають і відповідне обличчя.
function exaggerateFace(shares: Record<string, number>, build: HeroRecipe["body"]["build"]): Record<string, number> {
  const { obese, gaunt, frail } = findExtremes(build), old = shares.old ?? 0;
  return { ...shares, old: Math.min(1, old), ancient: Math.max(0, old - 1), fat: obese, cheeks_full: (shares.cheeks_full ?? 0) + 1.2 * obese - 1.1 * gaunt - 0.5 * frail };
}
const findFolds = (old: number, isAged: boolean) => (isAged ? Math.min(1, Math.max(0, old)) ** 0.6 : 0) + 0.9 * Math.max(0, old - 1);

/// Молода шкіра світліша й рожевіша; від старої кров відходить, і вона блідне й жовкне.
const ageSkin = (skin: string, { young, old }: Aging) => (old > 0 ? mix(skin, shade("#fff0d8", new Color(skin).g), 0.45 * old) : young > 0 ? mix(skin, shade(mix(skin, "#ffd9cf", 0.22), 1.1), young) : skin);
const addAgeSpots = (marks: HeroRecipe["marks"], old: number) => (old > 0 ? { ...marks, moles: Math.max(marks?.moles ?? 0, 0.35 * old) } : marks);

/// Сонце крізь пасмо вже додає рудого, тож у самій фарбі його менше. Майже чорне світлішає: інакше в тіні пасма зливаються в шолом.
const calmHair = (hair: string) => mix(mix(hair, shade("#ffffff", new Color(hair).g), 0.25), "#5a4436", 0.5 * Math.max(0, 1 - readLightness(hair) / 0.22));
const calmBrow = (brow: string, share: number) => shade(mix(brow, shade("#ffffff", new Color(brow).g * 0.6), 0.5 * share), 1 - 0.5 * share);
const tintBrow = (hair: string, femininity: number) => calmBrow(mix(shade(hair, 0.72), GREY_WARMTH, 0.4 * readLightness(hair) ** 2), femininity);
/// Сонце й небо сцени вже теплі: тепла сивина під ними жовтіє.
const GREY_HAIR = "#a3a4a4";
const readGrey = ({ greying }: HeroRecipe) => greying ?? { hair: 0, temples: 0, beard: 0 };
/// Те саме згасання, що в dyeHair. Нульова частка лишає сам рядок: перерахунок кольору зсунув би його на одиницю.
function turnGrey(color: string, share: number): string {
  if (share <= 0) return color;
  const dye = new Color(color), soft = Math.max(0.0001, dye.r * 0.3 + dye.g * 0.5 + dye.b * 0.2);
  const faded = dye.toArray().map((part) => soft * Math.max(part / soft, 0.0001) ** (1 - Math.min(1, share * GREY_FADE)));
  return mix(`#${new Color().fromArray(faded).getHexString()}`, GREY_HAIR, share);
}
/// Шкіра під проділом сивіє нарівно з волоссям: інакше між сивими пасмами світить стара фарба.
const greyScalp = (recipe: HeroRecipe) => turnGrey(recipe.body.hair, Math.min(1, readGrey(recipe).hair * 1.08));
/// Темна шкіра під світлим волоссям виглядає плямою на проділі: там тон іде до справжньої шкіри голови.
const lightenParting = (scalp: string, hair: string, skin: string) => mix(scalp, shade(mix(hair, skin, 0.5), 1.3), MathUtils.smoothstep(readLightness(hair), 0.4, 0.65));
/// Брови сивіють пізніше за голову.
const greyBrow = (recipe: HeroRecipe) => turnGrey(recipe.body.hair, readGrey(recipe).hair ** 1.6 * 0.75);
/// Брови кольору волосся, лише трохи темніші, й сивіють разом із ним.
function dyeBrows(recipe: HeroRecipe): string {
  const dye = calmHair(turnGrey(recipe.body.hair, readGrey(recipe).hair * 0.9));
  return mix(shade(dye, 0.8), GREY_WARMTH, 0.2 * readLightness(dye) ** 2);
}

function findHairDyes({ greying, hairAccent }: HeroRecipe): StrandLook["dyes"] {
  if (!greying?.hair && !greying?.temples && !hairAccent) return undefined;
  return { grey: GREY_HAIR, share: greying?.hair ?? 0, temples: greying?.temples ?? 0, accent: hairAccent && { color: calmHair(hairAccent.color), streak: hairAccent.where === "tips" ? 0 : hairAccent.side === "left" ? 1 : -1 } };
}

function findStrands(recipe: HeroRecipe): Record<string, StrandLook> {
  const { body: { species, hair, femininity }, parts } = recipe;
  if (!growsHair(species)) return {};
  const brow = recipe.styling ? dyeBrows(recipe) : tintBrow(calmHair(greyBrow(recipe)), femininity), gaps = recipe.marks?.scars && layScarGaps(recipe.marks.scars), grey = readGrey(recipe).beard;
  const brows = femininity > 0.5 ? "brows-fine" : (BROW_PACKS[species] ?? "brows");
  const dye = calmHair(hair), color = { root: shade(dye, 0.72), tip: shade(dye, 1.12) };
  return {
    ...(parts.hair && (showsHair(recipe) || findCardHair(`hair-${parts.hair}`)) ? { [`hair-${parts.hair}`]: { ...HAIR, ...(SHORT_CUTS.has(parts.hair) && CROPPED), ...color, dyes: findHairDyes(recipe) } } : {}),
    ...(parts.beard ? { [`beard-${findBeardPack(recipe)}`]: { ...BEARD, ...color, gaps, dyes: grey ? { grey: GREY_HAIR, share: grey, temples: 0 } : undefined } } : {}),
    [brows]: { root: shade(brow, recipe.styling ? 0.85 : 0.72), tip: shade(brow, 1.25), ...BROWS, width: (brows === "brows-bushy" ? BUSHY : BROWS).width * (1 + findAging(recipe).old * (femininity > 0.5 ? -0.25 : 0.35)), gaps },
    lashes: { root: mix(LASH_DYE, hair, 0.04), tip: mix(LASH_DYE, hair, 0.22), ...LASHES, width: LASHES.width * (1 + 0.3 * femininity) },
  };
}
