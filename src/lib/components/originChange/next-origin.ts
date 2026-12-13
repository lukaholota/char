import { hasRaceFeatChoice } from "@/lib/components/characterCreator/creation-step-resolver";
import type { CreationSpellFeat } from "@/lib/components/characterCreator/CreationFeatSpellsForm";
import { SkillsEnum } from "@/lib/types/enums";
import type { BackgroundI, FeatPrisma } from "@/lib/types/model-types";
import type { PersFormData } from "@/lib/zod/schemas/persCreateSchema";
import { findBackgroundAsiStep } from "@/rules/background-asi";
import { changeScoresByBackground, countBackgroundSkills } from "@/rules/background-change";
import { hasFeatSpellChoice } from "@/rules/feat-spell-choices";
import { findSkillsGrantedByChosenOption } from "@/rules/proficiency";
import { changeScoresByRace, countRaceSkills, findRacialBonusProblem, listOpenRaceOptions, pickRaceOrigin } from "@/rules/race-change";
import type { AbilityScores } from "@/rules/types";
import type { BackgroundChangeInput } from "@/server/db/background-change";
import type { OriginChangePers } from "@/server/db/origin-change-pers";
import type { RaceChangeInput } from "@/server/db/race-change";
import { listFeatIdsOfBackground, listSpeciesFeats, readRacialBonus, type FormerOrigin, type RaceOriginOf, type RaceWithTraits } from "./former-origin";

type FormData = Partial<PersFormData>;
type ChosenFeat = FeatPrisma | null;
type FeatSelections = Record<string, number | number[]> | undefined;

export type NextOrigin = {
  scores: AbilityScores;
  keptSkills: string[];
  addedSkills: string[];
  skillCount: number;
  keptFeatIds: number[];
  gainedFeat: ChosenFeat;
  spellFeats: CreationSpellFeat[];
};

export type NextRace = NextOrigin & { origin: RaceOriginOf; racialBonus: ReturnType<typeof readRacialBonus>; hasFeatStep: boolean; speciesFeat: ChosenFeat };
export type NextBackground = NextOrigin & { background: BackgroundI; hasFeatStep: boolean };

export function readNextRace(pers: OriginChangePers, race: RaceWithTraits, feats: readonly FeatPrisma[], former: FormerOrigin, formData: FormData): NextRace {
  const selection = readRaceSelection(race, formData);
  const origin = pickRaceOrigin(race, selection);
  const is2014 = pers.ruleset === "RULES_2014";
  const isDefaultASI = formData.isDefaultASI ?? true;
  const racialBonus = is2014 ? readRacialBonus(origin, isDefaultASI, formData.racialBonusChoiceSchema?.[isDefaultASI ? "basicChoices" : "tashaChoices"] ?? []) : readRacialBonus(origin);
  const optionSkills = origin.options.flatMap((option) => findSkillsGrantedByChosenOption(option.skillProficiencies, SkillsEnum));
  const hasFeatStep = hasRaceFeatChoice(race.name, origin.variant?.name);
  const keptFeatIds = listKeptFeatIds(pers, former);
  const speciesFeat = hasFeatStep ? null : (listSpeciesFeats(origin, feats).find((feat) => !keptFeatIds.includes(feat.featId)) ?? null);
  const canCountScores = is2014 && former.race && !former.bonusProblem && !findRacialBonusProblem(origin, racialBonus);

  return {
    origin,
    racialBonus,
    hasFeatStep,
    speciesFeat,
    scores: canCountScores && former.race ? changeScoresByRace(pers.scores, { previous: former.race, previousBonus: former.racialBonus, next: origin, nextBonus: racialBonus }) : pers.scores,
    ...readSkills(pers, former, formData, countRaceSkills(origin, SkillsEnum), optionSkills),
    keptFeatIds,
    gainedFeat: hasFeatStep ? (feats.find((feat) => feat.featId === formData.featId) ?? null) : speciesFeat,
    spellFeats: listSpellFeats(pers, speciesFeat, "SPECIES_VERSATILITY", formData.speciesFeatChoiceSelections),
  };
}

export function readNextBackground(pers: OriginChangePers, background: BackgroundI, feats: readonly FeatPrisma[], former: FormerOrigin, formData: FormData): NextBackground {
  const keptFeatIds = listKeptFeatIds(pers, former);
  const offeredFeatIds = listFeatIdsOfBackground(background);
  const isOfferKept = offeredFeatIds.some((featId) => keptFeatIds.includes(featId));
  const hasFeatStep = !isOfferKept && (background.gainsFeats?.length ?? 0) > 0;
  const gainedFeatId = isOfferKept ? null : hasFeatStep ? formData.backgroundFeatId : background.originFeatId;
  const gainedFeat = feats.find((feat) => feat.featId === gainedFeatId) ?? null;

  return {
    background,
    hasFeatStep,
    scores: changeScoresByBackground(pers.scores, { previous: former.backgroundAsi, next: formData.backgroundAsiChoice ?? null }),
    ...readSkills(pers, former, formData, countBackgroundSkills(background.skillProficiencies, SkillsEnum)),
    keptFeatIds,
    gainedFeat,
    spellFeats: listSpellFeats(pers, gainedFeat, "BACKGROUND_ORIGIN", formData.backgroundFeatChoiceSelections),
  };
}

export function buildRaceChange(next: NextRace, former: FormerOrigin, formData: FormData): RaceChangeInput {
  return {
    raceId: next.origin.race.raceId,
    subraceId: next.origin.subrace?.subraceId ?? null,
    raceVariantId: next.origin.variant?.raceVariantId ?? null,
    optionIds: next.origin.options.map((option) => option.optionId),
    removedSkills: former.removedSkills,
    addedSkills: next.addedSkills,
    previousBonus: former.racialBonus,
    nextBonus: next.racialBonus,
    removedFeatIds: former.removedFeatIds,
    gainedFeat: buildGainedFeat(next.gainedFeat, next.hasFeatStep ? formData.featChoiceSelections : formData.speciesFeatChoiceSelections, formData.featSpellSelections?.SPECIES_VERSATILITY),
    spellIds: formData.raceSpellIds ?? [],
  };
}

export function buildBackgroundChange(pers: OriginChangePers, next: NextBackground, former: FormerOrigin, formData: FormData): BackgroundChangeInput {
  const hasAbilityChange = former.backgroundAsiStep !== null || findBackgroundAsiStep(pers.ruleset, next.background.abilityOptions) !== null;
  return {
    backgroundId: next.background.backgroundId,
    removedSkills: former.removedSkills,
    addedSkills: next.addedSkills,
    abilityChange: hasAbilityChange ? { previous: former.backgroundAsi, next: formData.backgroundAsiChoice ?? null } : null,
    removedFeatIds: former.removedFeatIds,
    gainedFeat: buildGainedFeat(next.gainedFeat, formData.backgroundFeatChoiceSelections, formData.featSpellSelections?.BACKGROUND_ORIGIN),
  };
}

function readRaceSelection(race: RaceWithTraits, formData: FormData) {
  const chosenIds = Object.values(formData.raceChoiceSelections ?? {});
  const branch = { subraceId: formData.subraceId ?? null, raceVariantId: formData.raceVariantId ?? null };
  const openIds = listOpenRaceOptions(race, branch).flatMap((group) => group.options.map((option) => option.optionId));
  return { ...branch, optionIds: chosenIds.filter((optionId) => openIds.includes(optionId)) };
}

function readSkills(pers: OriginChangePers, former: FormerOrigin, formData: FormData, grantedCount: number, optionSkills: readonly string[] = []) {
  const keptSkills = pers.skills
    .filter((skill) => skill.proficiencyType === "PROFICIENT" || skill.proficiencyType === "EXPERTISE")
    .map((skill) => skill.name)
    .filter((skill) => !former.removedSkills.includes(skill));
  const skillCount = grantedCount - optionSkills.length;
  const gainedSkills = new Set<string>([...optionSkills, ...(skillCount > 0 ? (formData.skills ?? []) : [])]);
  return { skillCount, keptSkills, addedSkills: [...gainedSkills].filter((skill) => !keptSkills.some((kept) => kept === skill)) };
}

function listKeptFeatIds(pers: OriginChangePers, former: FormerOrigin): number[] {
  return pers.featIds.filter((featId) => !former.removedFeatIds.includes(featId));
}

function listSpellFeats(pers: OriginChangePers, feat: ChosenFeat, source: CreationSpellFeat["source"], selections: FeatSelections): CreationSpellFeat[] {
  return feat && hasFeatSpellChoice(pers.ruleset, feat.name) ? [{ source, featId: feat.featId, featName: feat.name, selections }] : [];
}

function buildGainedFeat(feat: ChosenFeat, selections: FeatSelections, featSpellIds: number[] | undefined): RaceChangeInput["gainedFeat"] {
  if (!feat) return null;
  const offeredIds = feat.featChoiceOptions.map((option) => option.choiceOptionId);
  const choiceOptionIds = Object.values(selections ?? {}).flat().filter((optionId) => offeredIds.includes(optionId));
  return { featId: feat.featId, choiceOptionIds, featSpellIds: featSpellIds ?? [] };
}
