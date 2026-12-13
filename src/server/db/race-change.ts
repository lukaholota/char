import { ArmorCategory, Skills, SpellOrigin, type Prisma } from "@prisma/client";
import { hasRaceFeatChoice } from "@/lib/components/characterCreator/creation-step-resolver";
import { formatArmorProficiencies, formatToolProficiencies, formatWeaponProficiencies, translateValue } from "@/lib/components/characterCreator/infoUtils";
import { changeHitPointsByConstitution, findAddedSkillProblem, listSkillsOpenToAdd, replaceTextLine } from "@/rules/background-change";
import { characterLevelOnly } from "@/rules/character-level";
import { sumFeatureHitPointsPerLevel } from "@/rules/hit-points";
import { changeScoresByRace, countRaceSkills, findRaceNaturalArmorName, findRaceSelectionProblem, findRacialBonusProblem, pickRaceOrigin, type RaceOrigin, type RaceSelection, type RacialBonusChoice } from "@/rules/race-change";
import { dropReplacedSpeciesTraits, findEarnedSpeciesFeatureIds, findVariantReplacedFeatureIds } from "@/rules/species-grants";
import type { GrantedSpell } from "@/rules/spell-sources";
import type { FeatAcquisitionInput } from "@/server/db/feat-acquisition";
import { removePersFeatInTransaction } from "@/server/db/feat-removal";
import { changePersSkills, gainOriginFeat, runIdentityChange, toAbilityScores, type IdentityChangeSuccess } from "@/server/db/identity-change";
import { parseStringArray, parseWeaponProficiencies } from "@/server/db/json";
import { replaceOriginChoices } from "@/server/db/origin-choices";
import { findRaceSpellChoiceProblem2014 } from "@/server/db/race-spell-choices-2014";
import { saveRaceSpellGrants2014 } from "@/server/db/race-spell-grants-2014";
import { buildSpeciesPersSpellRows, findMissingSpeciesGrants } from "@/server/db/species-level-grants";

export type RaceChangeInput = RaceSelection & {
  raceId: number;
  removedSkills: string[];
  addedSkills: string[];
  previousBonus: RacialBonusChoice;
  nextBonus: RacialBonusChoice;
  removedFeatIds: number[];
  gainedFeat: FeatAcquisitionInput | null;
  spellIds: number[];
};

export type RaceChangeResult = IdentityChangeSuccess | { error: string };

type Transaction = Prisma.TransactionClient;
type ChangingPers = NonNullable<Awaited<ReturnType<typeof loadChangingPers>>>;
type Origin = RaceOrigin<ChangingPers["race"]>;
type OriginFeat = Awaited<ReturnType<typeof loadOriginFeats>>[number];

const ALL_SKILLS = Object.values(Skills);

const FEATURE_SELECT = { select: { name: true, engName: true, bonusHitPointsPerLevel: true, givesSpells: { select: { spellId: true } } } } as const;
const TRAIT_SELECT = { select: { featureId: true, feature: FEATURE_SELECT } } as const;
const PROFICIENCY_SELECT = { skillProficiencies: true, toolProficiencies: true, toolToChooseCount: true, weaponProficiencies: true, armorProficiencies: true, languagesToChooseCount: true } as const;

const RACE_SELECT = {
  raceId: true,
  name: true,
  ruleset: true,
  ASI: true,
  ac: true,
  languages: true,
  ...PROFICIENCY_SELECT,
  traits: { select: { featureId: true, level: true, feature: FEATURE_SELECT } },
  subraces: {
    orderBy: { subraceId: "asc" },
    select: { subraceId: true, name: true, additionalASI: true, replacesASI: true, additionalLanguages: true, ...PROFICIENCY_SELECT, traits: TRAIT_SELECT },
  },
  raceVariants: {
    orderBy: { raceVariantId: "asc" },
    select: { raceVariantId: true, name: true, overridesRaceASI: true, traits: TRAIT_SELECT, replacesFeatures: { select: { featureId: true } } },
  },
  raceChoiceOptions: {
    orderBy: { optionId: "asc" },
    select: {
      optionId: true, subraceId: true, choiceGroupName: true, optionName: true, description: true, ASI: true, skillProficiencies: true,
      languages: true, languagesToChooseCount: true, spellcastingAbility: true,
      traitFeature: { select: { name: true, engName: true } },
      traits: TRAIT_SELECT,
      spells: { select: { spellId: true, characterLevel: true } },
    },
  },
} as const satisfies Prisma.RaceSelect;

const ORIGIN_SELECT = {
  race: { select: RACE_SELECT },
  subraceId: true,
  raceVariants: { select: { raceVariantId: true } },
  raceChoiceOptions: { select: { optionId: true } },
  persSpells: { select: { spellId: true, origin: true } },
} as const satisfies Prisma.PersSelect;

export async function changePersRace(persId: number, input: RaceChangeInput): Promise<RaceChangeResult> {
  return runIdentityChange(async (tx) => {
    const [pers, nextRace] = await Promise.all([loadChangingPers(tx, persId), tx.race.findUnique({ where: { raceId: input.raceId }, select: RACE_SELECT })]);
    if (!pers) return { error: "Персонажа не знайдено" };
    if (!nextRace || nextRace.ruleset !== pers.ruleset) return { error: "Ця раса належить іншій редакції правил" };

    const previous = pickPreviousOrigin(pers);
    const next = pickRaceOrigin(nextRace, input);
    const originFeats = await loadOriginFeats(tx, [previous.race, nextRace]);
    const spellChoice = await findSpellChoice(tx, pers, next, input.spellIds);
    const problem = findRaceSelectionProblem(nextRace, input) ?? findRaceChangeProblem(pers, previous, next, originFeats, input) ?? spellChoice.problem;
    if (problem) return { error: problem };

    const features = planFeatures(pers, previous, next, originFeats, input.removedFeatIds);
    await tx.pers.update({ where: { persId }, data: buildPersUpdate(pers, previous, next, features, input) });
    await changePersSkills(tx, persId, input);
    for (const featId of input.removedFeatIds) await removePersFeatInTransaction(tx, persId, featId);
    await replaceFeatures(tx, persId, features);
    await replaceRaceSpells(tx, pers, next, spellChoice.spells);
    await replaceNaturalArmor(tx, pers, previous, next);
    await gainOriginFeat(tx, persId, input.gainedFeat);

    return { success: true, notices: buildChangeNotices(pers, previous, next) };
  });
}

function loadChangingPers(tx: Transaction, persId: number) {
  return tx.pers.findUnique({
    where: { persId },
    select: {
      ...ORIGIN_SELECT,
      persId: true,
      ruleset: true,
      level: true,
      str: true, dex: true, con: true, int: true, wis: true, cha: true,
      maxHp: true,
      currentHp: true,
      customLanguagesKnown: true,
      customProficiencies: true,
      originChoices: true,
      skills: { select: { name: true, proficiencyType: true } },
      features: { select: { featureId: true, feature: { select: { bonusHitPointsPerLevel: true } } } },
      feats: { select: { featId: true, feat: { select: { grantsFeature: { select: { featureId: true } } } } } },
    },
  });
}

/** Риси, які 2024 дає через вибір виду: їхню фічу видає сама риса, а не раса. */
async function loadOriginFeats(client: Transaction, races: readonly ChangingPers["race"][]) {
  const featureIds = races.flatMap((race) => race.raceChoiceOptions.flatMap((option) => option.traits.map((trait) => trait.featureId)));
  const feats = await client.feat.findMany({
    where: { grantsFeature: { some: { featureId: { in: featureIds } } } },
    select: { featId: true, name: true, grantsFeature: { select: { featureId: true } } },
  });
  return feats.map(({ grantsFeature, ...feat }) => ({ ...feat, featureIds: grantsFeature.map(({ featureId }) => featureId) }));
}

function pickPreviousOrigin(pers: Pick<ChangingPers, "race" | "subraceId" | "raceVariants" | "raceChoiceOptions">): Origin {
  return pickRaceOrigin(pers.race, {
    subraceId: pers.subraceId,
    raceVariantId: pers.raceVariants[0]?.raceVariantId ?? null,
    optionIds: pers.raceChoiceOptions.map(({ optionId }) => optionId),
  });
}

function listKeptSpellIds(pers: Pick<ChangingPers, "persSpells">): number[] {
  return pers.persSpells.filter((spell) => spell.origin !== SpellOrigin.RACE).map((spell) => spell.spellId);
}

async function findSpellChoice(tx: Transaction, pers: ChangingPers, next: Origin, spellIds: number[]): Promise<{ problem: string | null; spells: GrantedSpell[] }> {
  if (pers.ruleset !== "RULES_2014") return { problem: null, spells: [] };
  return findRaceSpellChoiceProblem2014(tx, {
    race: next.race.name,
    subrace: next.subrace?.name ?? null,
    chosenRaceOptionNames: next.options.map((option) => option.optionName),
    selectedSpellIds: spellIds,
    unavailableSpellIds: listKeptSpellIds(pers),
  });
}

function findRaceChangeProblem(pers: ChangingPers, previous: Origin, next: Origin, originFeats: readonly OriginFeat[], input: RaceChangeInput): string | null {
  const openSkills = listSkillsOpenToAdd(pers.skills, input.removedSkills, ALL_SKILLS);
  const skillProblem = findAddedSkillProblem(input.addedSkills, openSkills, countRaceSkills(next, ALL_SKILLS));
  if (skillProblem) return skillProblem;

  const removableFeatIds = hasRaceFeatChoice(previous.race.name, previous.variant?.name) ? pers.feats.map((entry) => entry.featId) : listOriginFeatIds(previous, originFeats);
  if (!input.removedFeatIds.every((featId) => removableFeatIds.includes(featId))) return "Цю рису дала не раса";

  return findGainedFeatProblem(pers, next, originFeats, input) ?? findBonusProblem(pers, previous, next, input);
}

function findGainedFeatProblem(pers: ChangingPers, next: Origin, originFeats: readonly OriginFeat[], { gainedFeat, removedFeatIds }: RaceChangeInput): string | null {
  if (hasRaceFeatChoice(next.race.name, next.variant?.name)) return gainedFeat ? null : "Оберіть рису нової раси";
  const keptFeatIds = pers.feats.map((entry) => entry.featId).filter((featId) => !removedFeatIds.includes(featId));
  const grantedFeatId = listOriginFeatIds(next, originFeats).find((featId) => !keptFeatIds.includes(featId)) ?? null;
  return (gainedFeat?.featId ?? null) === grantedFeatId ? null : "Нова раса дає іншу рису";
}

function findBonusProblem(pers: ChangingPers, previous: Origin, next: Origin, { previousBonus, nextBonus }: RaceChangeInput): string | null {
  return pers.ruleset === "RULES_2014" ? (findRacialBonusProblem(previous, previousBonus) ?? findRacialBonusProblem(next, nextBonus)) : null;
}

function listOriginFeatIds(origin: Origin, originFeats: readonly OriginFeat[]): number[] {
  const featureIds = origin.options.flatMap((option) => option.traits.map((trait) => trait.featureId));
  return originFeats.filter((feat) => feat.featureIds.some((featureId) => featureIds.includes(featureId))).map((feat) => feat.featId);
}

function planFeatures(pers: ChangingPers, previous: Origin, next: Origin, originFeats: readonly OriginFeat[], removedFeatIds: readonly number[]) {
  const grantedByOriginFeat = originFeats.flatMap((feat) => feat.featureIds);
  const grantedByKeptFeat = pers.feats.filter((entry) => !removedFeatIds.includes(entry.featId)).flatMap((entry) => entry.feat.grantsFeature.map(({ featureId }) => featureId));
  const ownedIds = pers.features.map(({ featureId }) => featureId);
  const nextIds = listEarnedFeatureIds(next, pers.level).filter((featureId) => !grantedByOriginFeat.includes(featureId));
  const removedIds = listTraits(previous).map(({ featureId }) => featureId).filter((featureId) => !nextIds.includes(featureId) && !grantedByKeptFeat.includes(featureId));
  const addedIds = [...new Set(nextIds)].filter((featureId) => !ownedIds.includes(featureId));

  return {
    removedIds,
    addedIds,
    hitPointsPerLevel:
      sumFeatureHitPointsPerLevel(listTraits(next).filter(({ featureId }) => addedIds.includes(featureId)).map(toHitPointSource)) -
      sumFeatureHitPointsPerLevel(listTraits(previous).filter(({ featureId }) => ownedIds.includes(featureId) && removedIds.includes(featureId)).map(toHitPointSource)),
  };
}

function listTraits({ race, subrace, variant, options }: Origin) {
  return [
    ...race.traits,
    ...[...(subrace?.traits ?? []), ...(variant?.traits ?? []), ...options.flatMap((option) => option.traits)].map((trait) => ({ ...trait, level: 1 })),
  ];
}

function listEarnedFeatureIds(origin: Origin, level: number): number[] {
  return findEarnedSpeciesFeatureIds(dropReplacedSpeciesTraits(listTraits(origin), listReplacedFeatureIds(origin)), characterLevelOnly(level));
}

function listReplacedFeatureIds({ variant }: Origin): number[] {
  return variant ? findVariantReplacedFeatureIds([variant]) : [];
}

function toHitPointSource({ featureId, feature }: { featureId: number; feature: { bonusHitPointsPerLevel: number | null } }) {
  return { featureId, bonusHitPointsPerLevel: feature.bonusHitPointsPerLevel };
}

function buildPersUpdate(pers: ChangingPers, previous: Origin, next: Origin, features: ReturnType<typeof planFeatures>, input: RaceChangeInput): Prisma.PersUncheckedUpdateInput {
  const before = toAbilityScores(pers);
  const scores = pers.ruleset === "RULES_2014" ? changeScoresByRace(before, { previous, next, ...input }) : before;
  const hitPoints = changeHitPointsByConstitution(pers.level, pers, before, scores);
  const featureHitPoints = features.hitPointsPerLevel * pers.level;
  const maxHp = Math.max(1, hitPoints.maxHp + featureHitPoints);

  return {
    raceId: next.race.raceId,
    subraceId: next.subrace?.subraceId ?? null,
    raceVariants: { set: next.variant ? [{ raceVariantId: next.variant.raceVariantId }] : [] },
    raceChoiceOptions: { set: next.options.map(({ optionId }) => ({ optionId })) },
    raceCustom: "",
    raceStaticAcBonus: 0,
    str: scores.STR, dex: scores.DEX, con: scores.CON, int: scores.INT, wis: scores.WIS, cha: scores.CHA,
    maxHp,
    currentHp: Math.min(maxHp, Math.max(Math.min(0, pers.currentHp), hitPoints.currentHp + featureHitPoints)),
    customLanguagesKnown: changeLanguages(pers.customLanguagesKnown, previous, next),
    customProficiencies: changeProficiencies(pers.customProficiencies, previous, next),
    originChoices: replaceOriginChoices(pers.originChoices, { race: { bonus: input.nextBonus, skills: input.addedSkills, featIds: input.gainedFeat ? [input.gainedFeat.featId] : [] } }),
  };
}

function changeLanguages(text: string, previous: Origin, next: Origin): string {
  const nextLanguages = listLanguages(next);
  const extraCount = countLanguageChoices(next) - countLanguageChoices(previous);
  const withoutPrevious = listLanguages(previous).filter((language) => !nextLanguages.includes(language)).reduce((lines, language) => replaceTextLine(lines, language, null), text);
  const missing = nextLanguages.filter((language) => !withoutPrevious.split("\n").includes(language));
  return [...missing, ...(extraCount > 0 ? [`Обери ще ${extraCount}`] : [])].reduce((lines, line) => replaceTextLine(lines, null, line), withoutPrevious);
}

function listLanguages({ race, subrace, options }: Origin): string[] {
  return [...new Set([...race.languages, ...(subrace?.additionalLanguages ?? []), ...options.flatMap((option) => option.languages)].map((language) => translateValue(language)))];
}

function countLanguageChoices({ race, subrace, options }: Origin): number {
  return [race, ...(subrace ? [subrace] : []), ...options].reduce((total, source) => total + source.languagesToChooseCount, 0);
}

function changeProficiencies(text: string, previous: Origin, next: Origin): string {
  const withoutPrevious = listProficiencyLines(previous).reduce((lines, line) => replaceTextLine(lines, findSavedLine(text, line), null), text);
  return listProficiencyLines(next).reduce((lines, line) => replaceTextLine(lines, null, line), withoutPrevious);
}

function listProficiencyLines({ race, subrace }: Origin): string[] {
  return [race, ...(subrace ? [subrace] : [])]
    .flatMap((source) => [
      formatToolProficiencies(parseStringArray(source.toolProficiencies), source.toolToChooseCount),
      formatWeaponProficiencies(parseWeaponProficiencies(source.weaponProficiencies)),
    ])
    .filter((line) => line && line !== "—");
}

/** Створення персонажа пише самі володіння, а лист дописує бракуючі рядком «Інструменти: …» чи «Зброя: …». */
function findSavedLine(text: string, proficiencyLine: string): string | null {
  return text.split("\n").find((line) => [proficiencyLine, `Інструменти: ${proficiencyLine}`, `Зброя: ${proficiencyLine}`].includes(line)) ?? null;
}

async function replaceFeatures(tx: Transaction, persId: number, { removedIds, addedIds }: ReturnType<typeof planFeatures>): Promise<void> {
  await tx.persFeature.deleteMany({ where: { persId, featureId: { in: removedIds } } });
  await tx.persFeatureDescription.deleteMany({ where: { persId, kind: "FEATURE", refId: { in: removedIds } } });
  await tx.persFeature.createMany({ data: addedIds.map((featureId) => ({ persId, featureId })), skipDuplicates: true });
}

async function replaceRaceSpells(tx: Transaction, pers: ChangingPers, next: Origin, chosenSpells: readonly GrantedSpell[]): Promise<void> {
  const { persId, level } = pers;
  await tx.persSpell.deleteMany({ where: { persId, origin: SpellOrigin.RACE } });
  const { spells } = findMissingSpeciesGrants({
    ruleset: pers.ruleset,
    characterLevel: level,
    raceTraits: next.race.traits,
    replacedTraitFeatureIds: listReplacedFeatureIds(next),
    raceChoiceOptions: next.options,
    ownedFeatureIds: [],
    ownedSpellIds: listKeptSpellIds(pers),
  });
  await tx.persSpell.createMany({ data: buildSpeciesPersSpellRows(persId, [...spells, ...chosenSpells], level), skipDuplicates: true });
  if (pers.ruleset === "RULES_2014") {
    await saveRaceSpellGrants2014(tx, { persId, race: next.race.name, subrace: next.subrace?.name ?? null, characterLevel: level, learnedAtLevel: level });
  }
}

async function replaceNaturalArmor(tx: Transaction, pers: ChangingPers, previous: Origin, next: Origin): Promise<void> {
  const { persId, ruleset } = pers;
  const previousName = findRaceNaturalArmorName(previous.race.ac) as ArmorCategory | null;
  const nextName = findRaceNaturalArmorName(next.race.ac) as ArmorCategory | null;
  if (previousName === nextName) return;

  if (previousName) await tx.persArmor.deleteMany({ where: { persId, armor: { name: previousName } } });
  const armor = nextName ? await tx.armor.findFirst({ where: { ruleset, name: nextName }, select: { armorId: true, abilityBonuses: true, abilityBonusType: true } }) : null;
  if (!armor) return;

  const isArmored = (await tx.persArmor.count({ where: { persId, equipped: true } })) > 0;
  await tx.persArmor.create({ data: { persId, ...armor, miscACBonus: 0, isProficient: true, equipped: nextName === ArmorCategory.NATURAL_ARMOR_TORTLE || !isArmored } });
}

function buildChangeNotices(pers: ChangingPers, previous: Origin, next: Origin): string[] {
  const extraLanguages = countLanguageChoices(next) - countLanguageChoices(previous);
  const leftoverLines = listProficiencyLines(previous).filter((line) => findSavedLine(pers.customProficiencies, line) === null);
  const armorChange = describeArmorChange(previous, next);

  return [
    ...(leftoverLines.length ? [`Приберіть володіння минулої раси вручну: ${leftoverLines.join("; ")}`] : []),
    ...(armorChange ? [armorChange] : []),
    ...(extraLanguages > 0 ? [`Впишіть нові мови на листі: ${extraLanguages}`] : []),
    ...(extraLanguages < 0 ? [`Приберіть зайві мови на листі: ${-extraLanguages}`] : []),
  ];
}

function describeArmorChange(previous: Origin, next: Origin): string | null {
  const [lost, gained] = [previous, next].map(({ race, subrace }) => formatArmorProficiencies([...race.armorProficiencies, ...(subrace?.armorProficiencies ?? [])]) || "—");
  return lost === gained ? null : `Перевірте володіння обладунками на листі. Минула раса давала: ${lost}, нова: ${gained}.`;
}
