import { hasRaceFeatChoice } from "@/lib/components/characterCreator/creation-step-resolver";
import type { RacialBonusGroup, RacialChoice } from "@/lib/components/characterCreator/RacialBonusPicker";
import type { FormerOriginDraft } from "@/lib/stores/formerOriginDraft";
import { SkillsEnum } from "@/lib/types/enums";
import type { BackgroundI, FeatPrisma, RaceI } from "@/lib/types/model-types";
import { findBackgroundAsiStep, findCompleteBackgroundAsi, type BackgroundAsiStep } from "@/rules/background-asi";
import { countBackgroundSkills, findBackgroundFeatsToRemove, findDefaultSkillsToRemove, listBackgroundFeatIds } from "@/rules/background-change";
import { hasFeatSpellChoice } from "@/rules/feat-spell-choices";
import { listFixedSkillProficiencies } from "@/rules/proficiency";
import { countRaceSkills, findRacialBonusProblem, listRaceSkills, listRacialBonusGroups, pickRaceOrigin, type RaceOrigin, type RacialBonusChoice } from "@/rules/race-change";
import { keepFittingRacialChoices } from "@/rules/racial-ability-choices";
import type { BackgroundASIChoice } from "@/rules/types";
import type { OriginChangePers } from "@/server/db/origin-change-pers";

export type RaceWithTraits = RaceI & { raceChoiceOptions: { traits?: { featureId: number }[] }[] };
export type RaceOriginOf = RaceOrigin<RaceWithTraits>;

/** Що з листа дало старе походження: сайт цього не зберігав, тож фіксоване позначаємо самі, а вибір гравця питаємо. */
export type FormerOrigin = {
  race: RaceOriginOf | null;
  racialBonus: RacialBonusChoice & { choices: RacialChoice[] };
  background: BackgroundI | null;
  backgroundAsiStep: BackgroundAsiStep | null;
  backgroundAsi: BackgroundASIChoice | null;
  ownedSkills: string[];
  removedSkills: string[];
  chosenSkillCount: number;
  removableFeatIds: number[];
  removedFeatIds: number[];
  hasChosenFeat: boolean;
  bonusProblem: string | null;
};

const STARTING_BONUS: FormerOrigin["racialBonus"] = { isDefaultASI: true, choices: [] };

export function readFormerRace(pers: OriginChangePers, races: readonly RaceWithTraits[], feats: readonly FeatPrisma[], draft: FormerOriginDraft | null): FormerOrigin {
  const race = races.find((candidate) => candidate.raceId === pers.race.raceId);
  const origin = race ? pickRaceOrigin(race, pers.race) : null;
  const grantedSkillCount = origin ? countRaceSkills(origin, SkillsEnum) : 0;
  const fixedSkills = origin ? listRaceSkills(origin, SkillsEnum) : [];
  const hasChosenFeat = hasRaceFeatChoice(origin?.race.name, origin?.variant?.name);
  const ownedFeatIds = [...new Set(pers.featIds)];
  const removableFeatIds = hasChosenFeat ? ownedFeatIds : listSpeciesFeats(origin, feats).map((feat) => feat.featId).filter((featId) => ownedFeatIds.includes(featId));
  const racialBonus = origin && pers.ruleset === "RULES_2014" ? readRacialBonus(origin, draft?.isDefaultASI, draft?.racialChoices) : STARTING_BONUS;

  return {
    race: origin,
    racialBonus,
    background: null,
    backgroundAsiStep: null,
    backgroundAsi: null,
    ownedSkills: origin && grantedSkillCount === 0 ? [] : listProficientSkills(pers),
    removedSkills: draft?.removedSkills ?? listProficientSkills(pers).filter((skill) => fixedSkills.includes(skill)),
    chosenSkillCount: grantedSkillCount - fixedSkills.length,
    removableFeatIds,
    removedFeatIds: draft?.removedFeatIds ?? (hasChosenFeat && ownedFeatIds.length > 1 ? [] : removableFeatIds),
    hasChosenFeat,
    bonusProblem: origin && pers.ruleset === "RULES_2014" ? findRacialBonusProblem(origin, racialBonus) : null,
  };
}

export function readFormerBackground(pers: OriginChangePers, backgrounds: readonly BackgroundI[], feats: readonly FeatPrisma[], next: BackgroundI | undefined, draft: FormerOriginDraft | null): FormerOrigin {
  const background = backgrounds.find((candidate) => candidate.backgroundId === pers.backgroundId) ?? null;
  const previousFeatIds = listFeatIdsOfBackground(background);
  const nextFeatIds = listFeatIdsOfBackground(next);
  const isChosenAnew = (featId: number) => nextFeatIds.length > 1 || hasFeatSpellChoice(pers.ruleset, feats.find((feat) => feat.featId === featId)?.name);
  const backgroundAsiStep = background ? findBackgroundAsiStep(pers.ruleset, background.abilityOptions) : null;
  const backgroundAsi = backgroundAsiStep ? findCompleteBackgroundAsi(backgroundAsiStep, draft?.backgroundAsi) : null;

  return {
    race: null,
    racialBonus: STARTING_BONUS,
    background,
    backgroundAsiStep,
    backgroundAsi,
    ownedSkills: listProficientSkills(pers),
    removedSkills: draft?.removedSkills ?? (background ? findDefaultSkillsToRemove(background.skillProficiencies, pers.skills, SkillsEnum) : []),
    chosenSkillCount: background ? countBackgroundSkills(background.skillProficiencies, SkillsEnum) - listFixedSkillProficiencies(background.skillProficiencies, SkillsEnum).length : 0,
    removableFeatIds: previousFeatIds.filter((featId) => pers.featIds.includes(featId)),
    removedFeatIds: draft?.removedFeatIds ?? findBackgroundFeatsToRemove(previousFeatIds, nextFeatIds, pers.featIds, isChosenAnew),
    hasChosenFeat: false,
    bonusProblem: backgroundAsiStep && !backgroundAsi ? "Вкажіть, які характеристики підняла стара передісторія." : null,
  };
}

export function hasFormerGrants(former: FormerOrigin, ruleset: OriginChangePers["ruleset"]): boolean {
  return (former.race !== null && ruleset === "RULES_2014") || former.ownedSkills.length > 0 || former.removableFeatIds.length > 0;
}

export function readRacialBonus(origin: RaceOriginOf, isDefaultASI = true, choices: readonly RacialChoice[] = []): FormerOrigin["racialBonus"] {
  return { isDefaultASI, choices: keepFittingRacialChoices(listRacialBonusGroups(origin, isDefaultASI), choices) };
}

export function listFeatIdsOfBackground(background: BackgroundI | null | undefined): number[] {
  return background ? listBackgroundFeatIds({ originFeatId: background.originFeatId, gainsFeats: background.gainsFeats ?? [] }) : [];
}

/** Людина 2024 дістає другу рису через опцію виду: опція дає фічу, фіча висить на рисі. */
export function listSpeciesFeats(origin: RaceOriginOf | null, feats: readonly FeatPrisma[]): FeatPrisma[] {
  const featureIds = origin?.options.flatMap((option) => (option.traits ?? []).map((trait) => trait.featureId)) ?? [];
  return feats.filter((feat) => feat.grantsFeature.some((granted) => featureIds.includes(granted.featureId)));
}

function listProficientSkills(pers: OriginChangePers): string[] {
  return pers.skills.filter((skill) => skill.proficiencyType === "PROFICIENT").map((skill) => skill.name);
}

export function listRacialBonusGroupsOf(origin: RaceOriginOf, isDefaultASI: boolean): RacialBonusGroup[] {
  return listRacialBonusGroups(origin, isDefaultASI) as RacialBonusGroup[];
}
