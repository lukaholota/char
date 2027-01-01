/// Будова тіла, де 0,5 — звичайна людина, а 0 і 1 — межі звичайного; поза ними починається гротеск. traits — точкові зміни −1…1.
export type HeroBuild = {
  feminine: number;
  age: number;
  muscle: number;
  weight: number;
  tallness: number;
  proportions: number;
  bust: number;
  butt: number;
  kin: { african: number; asian: number; caucasian: number };
  traits: Readonly<Record<string, number>>;
};
export type MorphShare = { name: string; share: number };

export const PLAIN_BUILD: HeroBuild = { feminine: 0, age: 0.5, muscle: 0.5, weight: 0.5, tallness: 0.5, proportions: 0.5, bust: 0.5, butt: 0, kin: { african: 0, asian: 0, caucasian: 1 }, traits: {} };

const MUSCLES = ["minmuscle", "averagemuscle", "maxmuscle"] as const;
const WEIGHTS = ["minweight", "averageweight", "maxweight"] as const;
const KINS = ["african", "asian", "caucasian"] as const;

const splitAround = (value: number) => [Math.max(0, 1 - value * 2), 1 - Math.abs(value * 2 - 1), Math.max(0, value * 2 - 1)] as const;

const clampShare = (value: number) => Math.min(1, Math.max(0, value));
/// Нуль біля from, повна сила біля to; to може бути й меншим за from.
const ramp = (value: number, from: number, to: number) => clampShare((value - from) / (to - from));

/// Частки карикатурних форм: вони вмикаються лише за межами звичайної шкали 0…1, а старість — після середини віку.
/// Ті, що тонять, у сумі не більші за одиницю: інакше кістки вилізали б крізь шкіру навиворіт.
export function findExtremes({ muscle, weight, proportions, age }: Pick<HeroBuild, "muscle" | "weight" | "proportions" | "age">) {
  const thinning = { stick: ramp(muscle, 0, -1.5), gaunt: ramp(weight, 0, -2), frail: ramp(proportions, 0, -1), ancient: ramp(age, 0.5, 1) ** 2 };
  const total = Math.max(1, thinning.stick + thinning.gaunt + thinning.frail + thinning.ancient);
  return {
    bulk: ramp(muscle, 1, 2.5), obese: ramp(weight, 1, 2.5), glam: ramp(proportions, 1, 2),
    stick: thinning.stick / total, gaunt: thinning.gaunt / total, frail: thinning.frail / total, ancient: thinning.ancient / total,
  };
}

/// Наскільки гнеться спина від старості. Важкому чи накачаному тілу лише трохи: інакше плечі виходять поперед спини й постава стає дзеркальною S.
function findAgeStoop(build: Parameters<typeof findExtremes>[0]) {
  const { ancient, bulk, obese } = findExtremes(build);
  return ancient * (1 - 0.75 * Math.max(bulk, obese));
}

/// Важке тіло має сідниці й на нулі повзунка: інакше поперек випирає над пласким задом.
export function findButtShare({ butt, ...build }: Parameters<typeof findExtremes>[0] & Pick<HeroBuild, "butt">) {
  const heavy = 0.5 * findExtremes(build).obese;
  return heavy + (1 - heavy) * clampShare(butt) ** 2;
}

/// Горбаті нижчі за свій зріст: інакше нова постава лише розтяглася б назад угору.
export function findStature(build: Parameters<typeof findExtremes>[0]) {
  return 1 - 0.18 * findExtremes(build).frail - 0.07 * findAgeStoop(build);
}

/// Які загальні форми тіла змішати для однієї статі; назви — ключі пакетів body-male й body-female.
export function listBodyMorphs(build: HeroBuild): MorphShare[] {
  const [muscles, weights] = [splitAround(clampShare(build.muscle)), splitAround(clampShare(build.weight))];
  const oldness = Math.max(0, build.age * 2 - 1);
  const [low, , high] = splitAround(build.tallness);
  const [plain, , ideal] = splitAround(clampShare(build.proportions));
  const [small, , large] = splitAround(clampShare(build.bust));
  const strength = muscles[2];
  const total = KINS.reduce((sum, kin) => sum + build.kin[kin], 0) || 1;
  const morphs: MorphShare[] = [
    ...MUSCLES.flatMap((muscle, at) => WEIGHTS.map((weight, by) => ({ name: `${muscle}/${weight}`, share: muscles[at] * weights[by] }))),
    ...KINS.map((kin) => ({ name: kin, share: build.kin[kin] / total - (kin === "caucasian" ? oldness : 0) })),
    { name: "kinOld", share: oldness },
    ...([["minheight", low], ["maxheight", high]] as const).flatMap(([name, share]) => [{ name: `maxmuscle/${name}`, share: share * strength }, { name: `averagemuscle/${name}`, share: share * (1 - strength) }]),
    { name: "uncommonproportions", share: plain },
    { name: "idealproportions", share: ideal },
    { name: "mincup", share: small },
    { name: "maxcup", share: large },
    { name: "hugecup", share: ramp(build.bust, 1, 1.5) },
    { name: "vastcup", share: ramp(build.bust, 1.5, 2.5) },
    { name: "butt", share: findButtShare(build) },
    ...Object.entries({ ...findExtremes(build), ancient: findAgeStoop(build) }).map(([name, share]) => ({ name, share })),
  ];
  return morphs.filter(({ share }) => Math.abs(share) > 1e-4);
}

export function listTraitMorphs(traits: HeroBuild["traits"]): MorphShare[] {
  return Object.entries(traits).filter(([, value]) => Math.abs(value) > 1e-3).map(([name, value]) => ({ name: `${name}${value < 0 ? "-" : "+"}`, share: Math.abs(value) }));
}
