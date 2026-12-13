import { isRecord } from "./abilities";
import { buildCreationAbilityScores } from "./character-creation";
import { ABILITY_KEYS } from "./feat-grants";
import { removeAbilityIncreases } from "./feat-removal";
import { findSkillsGrantedByChosenOption, normalizeSkillProficiencies } from "./proficiency";
import { keepRaceChoiceOptionsOfVariant } from "./race-variant-choice-groups";
import { findRacialChoiceStepProblem, listOfferedRacialChoiceGroups, type RacialAbilityChoice } from "./racial-ability-choices";
import type { AbilityKey, AbilityScores } from "./types";

type SubraceChoice = { subraceId: number; name: string; additionalASI: unknown; replacesASI: boolean; skillProficiencies: unknown };
type VariantChoice = { raceVariantId: number; name: string; overridesRaceASI: unknown };
type OptionChoice = { optionId: number; subraceId: number | null; choiceGroupName: string; ASI: unknown; skillProficiencies: unknown };

export type RaceWithChoices = {
  ASI: unknown;
  skillProficiencies: unknown;
  subraces: readonly SubraceChoice[];
  raceVariants: readonly VariantChoice[];
  raceChoiceOptions: readonly OptionChoice[];
};

export type RaceSelection = { subraceId: number | null; raceVariantId: number | null; optionIds: readonly number[] };

export type RaceOrigin<Race extends RaceWithChoices = RaceWithChoices> = {
  race: Race;
  subrace: Race["subraces"][number] | null;
  variant: Race["raceVariants"][number] | null;
  options: Race["raceChoiceOptions"][number][];
};

type SkillSource = { skillProficiencies: unknown };
export type RaceSkillSources = { race: SkillSource; subrace: SkillSource | null; options: readonly SkillSource[] };

export type RacialBonusChoice = { isDefaultASI: boolean; choices: RacialAbilityChoice<AbilityKey>[] };

const MAX_NATURAL_SCORE = 20;
const NEUTRAL_SCORE = 10;

export function pickRaceOrigin<Race extends RaceWithChoices>(race: Race, selection: RaceSelection): RaceOrigin<Race> {
  return {
    race,
    subrace: race.subraces.find((subrace) => subrace.subraceId === selection.subraceId) ?? null,
    variant: race.raceVariants.find((variant) => variant.raceVariantId === selection.raceVariantId) ?? null,
    options: race.raceChoiceOptions.filter((option) => selection.optionIds.includes(option.optionId)),
  };
}

export function listOpenRaceOptions<Option extends OptionChoice>(
  race: { raceVariants: readonly VariantChoice[]; raceChoiceOptions: readonly Option[] },
  selection: Pick<RaceSelection, "subraceId" | "raceVariantId">,
): { groupName: string; options: Option[] }[] {
  const variantName = race.raceVariants.find((variant) => variant.raceVariantId === selection.raceVariantId)?.name;
  const open = keepRaceChoiceOptionsOfVariant(race.raceChoiceOptions, variantName).filter((option) => option.subraceId === null || option.subraceId === selection.subraceId);
  const groupNames = [...new Set(open.map((option) => option.choiceGroupName))];
  return groupNames.map((groupName) => ({ groupName, options: open.filter((option) => option.choiceGroupName === groupName) }));
}

export function findRaceSelectionProblem(race: RaceWithChoices, selection: RaceSelection): string | null {
  const { subraceId, raceVariantId, optionIds } = selection;
  if (subraceId !== null && !race.subraces.some((subrace) => subrace.subraceId === subraceId)) return "Ця підраса належить іншій расі";
  if (raceVariantId !== null && !race.raceVariants.some((variant) => variant.raceVariantId === raceVariantId)) return "Цей варіант належить іншій расі";
  if (subraceId !== null && raceVariantId !== null) return "Оберіть або підрасу, або варіант";
  if (race.subraces.length > 0 && subraceId === null && raceVariantId === null) return race.raceVariants.length > 0 ? "Оберіть підрасу або варіант" : "Оберіть підрасу";

  const groups = listOpenRaceOptions(race, selection);
  const isOpen = (optionId: number) => groups.some((group) => group.options.some((option) => option.optionId === optionId));
  if (!optionIds.every(isOpen)) return "Цей вибір недоступний для обраної раси";
  const unfinished = groups.find((group) => group.options.filter((option) => optionIds.includes(option.optionId)).length !== 1);
  return unfinished ? `Оберіть одне: ${unfinished.groupName}` : null;
}

export function listRaceSkills(origin: RaceSkillSources, allSkills: readonly string[]): string[] {
  return [...new Set(listSkillSources(origin).flatMap((source) => findSkillsGrantedByChosenOption(source, allSkills)))];
}

export function countRaceSkills(origin: RaceOrigin, allSkills: readonly string[]): number {
  const choiceCounts = listSkillSources(origin).map((source) => {
    if (findSkillsGrantedByChosenOption(source, allSkills).length > 0) return 0;
    const normalized = normalizeSkillProficiencies(source, allSkills);
    return normalized?.type === "choice" ? normalized.choiceCount : 0;
  });
  return listRaceSkills(origin, allSkills).length + sum(choiceCounts) + (origin.variant?.name === "HUMAN_VARIANT" ? 1 : 0);
}

export function listRacialBonusGroups(origin: RaceOrigin, isDefaultASI: boolean): unknown[] {
  return listOfferedRacialChoiceGroups({ ...readRaceASI(origin), isDefaultASI });
}

export function findRacialBonusProblem(origin: RaceOrigin, bonus: RacialBonusChoice): string | null {
  return findRacialChoiceStepProblem(listRacialBonusGroups(origin, bonus.isDefaultASI), bonus.choices);
}

/** Минулу й нову расу рахує та сама функція, що й створення персонажа, тож бонуси не розійдуться. */
export function changeScoresByRace(scores: AbilityScores, change: { previous: RaceOrigin; previousBonus: RacialBonusChoice; next: RaceOrigin; nextBonus: RacialBonusChoice }): AbilityScores {
  const raised = removeAbilityIncreases(scores, listRacialBonuses(change.previous, change.previousBonus));
  for (const { ability, amount } of listRacialBonuses(change.next, change.nextBonus)) {
    raised[ability] = Math.min(raised[ability] + amount, Math.max(MAX_NATURAL_SCORE, scores[ability]));
  }
  return raised;
}

export function findRaceNaturalArmorName(raceArmorClass: unknown): string | null {
  if (!isRecord(raceArmorClass) || typeof raceArmorClass.base !== "number") return null;
  const base = Math.trunc(raceArmorClass.base);
  const bonus = raceArmorClass.bonus ?? null;
  if (base === 17 && bonus === null) return "NATURAL_ARMOR_TORTLE";
  if (base === 13 && bonus === "DEX") return "NATURAL_ARMOR_13_DEX";
  if (base === 12 && bonus === "DEX") return "NATURAL_ARMOR_12_DEX";
  return base === 12 && bonus === "CON" ? "NATURAL_ARMOR_12_CON" : null;
}

function listSkillSources({ race, subrace, options }: RaceSkillSources): unknown[] {
  return [race.skillProficiencies, subrace?.skillProficiencies, ...options.map((option) => option.skillProficiencies)];
}

function listRacialBonuses(origin: RaceOrigin, { isDefaultASI, choices }: RacialBonusChoice): { ability: AbilityKey; amount: number }[] {
  const { scores } = buildCreationAbilityScores({
    ...readRaceASI(origin),
    asiSystem: "CUSTOM",
    pointBuy: [],
    simple: [],
    isDefaultASI,
    racialChoices: { basicChoices: choices, tashaChoices: choices },
    raceChoiceAbilityBonuses: origin.options,
    feats: [],
  });
  return ABILITY_KEYS.map((ability) => ({ ability, amount: scores[ability] - NEUTRAL_SCORE })).filter(({ amount }) => amount !== 0);
}

function readRaceASI({ race, subrace, variant }: RaceOrigin) {
  return { raceASI: race.ASI, variantASI: variant?.overridesRaceASI, subraceASI: subrace?.additionalASI, subraceReplacesASI: subrace?.replacesASI ?? false };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
