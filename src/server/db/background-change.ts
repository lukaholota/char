import { Skills, type Prisma } from "@prisma/client";
import { formatList } from "@/lib/components/characterCreator/infoUtils";
import { findBackgroundAsiProblem } from "@/rules/background-asi";
import {
  changeHitPointsByConstitution,
  changeScoresByBackground,
  countBackgroundSkills,
  findAddedSkillProblem,
  listBackgroundFeatIds,
  listSkillsOpenToAdd,
  replaceTextLine,
  type BackgroundAsiChange,
} from "@/rules/background-change";
import type { FeatAcquisitionInput } from "@/server/db/feat-acquisition";
import { removePersFeatInTransaction } from "@/server/db/feat-removal";
import { changePersSkills, gainOriginFeat, runIdentityChange, toAbilityScores, type IdentityChangeSuccess } from "@/server/db/identity-change";
import { replaceOriginChoices } from "@/server/db/origin-choices";

export type BackgroundChangeInput = {
  backgroundId: number;
  removedSkills: string[];
  addedSkills: string[];
  abilityChange: BackgroundAsiChange | null;
  removedFeatIds: number[];
  gainedFeat: FeatAcquisitionInput | null;
};

export type BackgroundChangeResult = IdentityChangeSuccess | { error: string };

type ChangingPers = NonNullable<Awaited<ReturnType<typeof loadChangingPers>>>;
type Background = NonNullable<ChangingPers["background"]>;

const ALL_SKILLS = Object.values(Skills);

const BACKGROUND_SELECT = {
  backgroundId: true,
  name: true,
  source: true,
  ruleset: true,
  skillProficiencies: true,
  toolProficiencies: true,
  languagesToChooseCount: true,
  specialAbilityName: true,
  abilityOptions: true,
  originFeatId: true,
  gainsFeats: { select: { featId: true } },
} as const;

export async function changePersBackground(persId: number, input: BackgroundChangeInput): Promise<BackgroundChangeResult> {
  return runIdentityChange(async (tx) => {
    const [pers, next] = await Promise.all([
      loadChangingPers(tx, persId),
      tx.background.findUnique({ where: { backgroundId: input.backgroundId }, select: BACKGROUND_SELECT }),
    ]);
    if (!pers) return { error: "Персонажа не знайдено" };
    if (!next || next.ruleset !== pers.ruleset) return { error: "Ця передісторія належить іншій редакції правил" };

    const problem = findBackgroundChangeProblem(pers, next, input);
    if (problem) return { error: problem };

    const notices = buildChangeNotices(pers, next);
    await tx.pers.update({ where: { persId }, data: buildPersUpdate(pers, next, input) });
    await changePersSkills(tx, persId, input);
    for (const featId of input.removedFeatIds) await removePersFeatInTransaction(tx, persId, featId);
    await gainOriginFeat(tx, persId, input.gainedFeat);
    return { success: true, notices };
  });
}

function loadChangingPers(tx: Prisma.TransactionClient, persId: number) {
  return tx.pers.findUnique({
    where: { persId },
    select: {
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
      background: { select: BACKGROUND_SELECT },
    },
  });
}

function findBackgroundChangeProblem(pers: ChangingPers, next: Background, input: BackgroundChangeInput): string | null {
  const openSkills = listSkillsOpenToAdd(pers.skills, input.removedSkills, ALL_SKILLS);
  const skillProblem = findAddedSkillProblem(input.addedSkills, openSkills, countBackgroundSkills(next.skillProficiencies, ALL_SKILLS));
  if (skillProblem) return skillProblem;

  const previousFeatIds = listBackgroundFeatIds(pers.background);
  if (input.removedFeatIds.some((featId) => !previousFeatIds.includes(featId))) return "Цю рису дала не передісторія";
  if (input.gainedFeat && !listBackgroundFeatIds(next).includes(input.gainedFeat.featId)) return "Нова передісторія не дає цієї риси";

  if (!input.abilityChange) return null;
  const { previous, next: nextChoice } = input.abilityChange;
  return (
    (previous && findBackgroundAsiProblem(pers.ruleset, pers.background?.abilityOptions, previous)) ||
    findBackgroundAsiProblem(pers.ruleset, next.abilityOptions, nextChoice)
  );
}

function buildPersUpdate(pers: ChangingPers, next: Background, input: BackgroundChangeInput): Prisma.PersUncheckedUpdateInput {
  const before = toAbilityScores(pers);
  const scores = input.abilityChange ? changeScoresByBackground(before, input.abilityChange) : before;

  return {
    backgroundId: next.backgroundId,
    str: scores.STR, dex: scores.DEX, con: scores.CON, int: scores.INT, wis: scores.WIS, cha: scores.CHA,
    ...changeHitPointsByConstitution(pers.level, pers, before, scores),
    customProficiencies: replaceTextLine(pers.customProficiencies, findSavedToolLine(pers), findToolLine(next)),
    customLanguagesKnown: addLanguageChoice(pers, next),
    originChoices: replaceOriginChoices(pers.originChoices, { background: { asi: input.abilityChange?.next ?? null, skills: input.addedSkills } }),
  };
}

function addLanguageChoice(pers: ChangingPers, next: Background): string {
  const extraCount = countExtraLanguages(pers, next);
  return extraCount > 0 ? replaceTextLine(pers.customLanguagesKnown, null, `Обери ще ${extraCount}`) : pers.customLanguagesKnown;
}

function countExtraLanguages(pers: ChangingPers, next: Background): number {
  return next.languagesToChooseCount - (pers.background?.languagesToChooseCount ?? 0);
}

function buildChangeNotices(pers: ChangingPers, next: Background): string[] {
  const previousToolLine = findToolLine(pers.background);
  const hasToolLine = !previousToolLine || findSavedToolLine(pers) !== null;
  const extraLanguages = countExtraLanguages(pers, next);

  return [
    ...(hasToolLine ? [] : [`Приберіть володіння минулої передісторії вручну: ${previousToolLine}`]),
    ...(extraLanguages > 0 ? [`Впишіть нові мови на листі: ${extraLanguages}`] : []),
    ...(extraLanguages < 0 ? [`Приберіть зайві мови на листі: ${-extraLanguages}`] : []),
  ];
}

function findToolLine(background: Pick<Background, "toolProficiencies"> | null): string | null {
  return background?.toolProficiencies.length ? formatList(background.toolProficiencies) : null;
}

/** Створення персонажа пише самі інструменти, а лист дописує бракуючі рядком «Інструменти: …». */
function findSavedToolLine(pers: ChangingPers): string | null {
  const toolLine = findToolLine(pers.background);
  return pers.customProficiencies.split("\n").find((line) => line === toolLine || line === `Інструменти: ${toolLine}`) ?? null;
}
