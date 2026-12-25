/// Будова тіла в частках 0…1, де 0,5 — звичайна людина; traits — точкові зміни −1…1.
export type HeroBuild = {
  feminine: number;
  age: number;
  muscle: number;
  weight: number;
  tallness: number;
  proportions: number;
  bust: number;
  kin: { african: number; asian: number; caucasian: number };
  traits: Readonly<Record<string, number>>;
};
export type MorphShare = { name: string; share: number };

export const PLAIN_BUILD: HeroBuild = { feminine: 0, age: 0.5, muscle: 0.5, weight: 0.5, tallness: 0.5, proportions: 0.5, bust: 0.5, kin: { african: 0, asian: 0, caucasian: 1 }, traits: {} };

const MUSCLES = ["minmuscle", "averagemuscle", "maxmuscle"] as const;
const WEIGHTS = ["minweight", "averageweight", "maxweight"] as const;
const KINS = ["african", "asian", "caucasian"] as const;

const splitAround = (value: number) => [Math.max(0, 1 - value * 2), 1 - Math.abs(value * 2 - 1), Math.max(0, value * 2 - 1)] as const;

/// Які загальні форми тіла змішати для однієї статі; назви — ключі пакетів body-male й body-female.
export function listBodyMorphs(build: HeroBuild): MorphShare[] {
  const [muscles, weights] = [splitAround(build.muscle), splitAround(build.weight)];
  const oldness = Math.max(0, build.age * 2 - 1);
  const [low, , high] = splitAround(build.tallness);
  const [plain, , ideal] = splitAround(build.proportions);
  const [small, , large] = splitAround(build.bust);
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
  ];
  return morphs.filter(({ share }) => Math.abs(share) > 1e-4);
}

export function listTraitMorphs(traits: HeroBuild["traits"]): MorphShare[] {
  return Object.entries(traits).filter(([, value]) => Math.abs(value) > 1e-3).map(([name, value]) => ({ name: `${name}${value < 0 ? "-" : "+"}`, share: Math.abs(value) }));
}
