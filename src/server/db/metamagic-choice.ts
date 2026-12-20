"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { canEditPers } from "@/lib/actions/pers";
import { findCurrentUserId } from "@/server/db/current-user";
import { CHOICE_GROUPS, picksAtLevelForGroup } from "@/lib/logic/choicePoolRules";
import { findMainClassLevel } from "@/rules/hit-dice";
import { countBookMetamagicPicks, findMetamagicChoiceChange } from "@/rules/metamagic-choice";

const GROUP = CHOICE_GROUPS.SORCERER_METAMAGIC;

type Failure = { ok: false; error: string };
export type MetamagicChoiceOffer = {
  chosenIds: number[];
  bookCount: number;
  options: Array<{ choiceOptionId: number; optionName: string; description: string }>;
};

export async function loadMetamagicChoice(persId: number): Promise<{ ok: true; offer: MetamagicChoiceOffer } | Failure> {
  const accessError = await findEditAccessError(persId);
  if (accessError) return { ok: false, error: accessError };
  const pers = await loadPersForMetamagic(persId);
  if (!pers) return { ok: false, error: "Персонажа не знайдено" };

  const links = await prisma.classChoiceOption.findMany({
    where: { ruleset: pers.ruleset, classId: { in: listClassIds(pers) }, choiceOption: { groupName: GROUP } },
    select: { choiceOption: { select: { choiceOptionId: true, optionName: true, features: { select: { feature: { select: { description: true } } } } } } },
    orderBy: { choiceOption: { optionName: "asc" } },
  });
  const options = [...new Map(links.map(({ choiceOption }) => [choiceOption.choiceOptionId, {
    choiceOptionId: choiceOption.choiceOptionId,
    optionName: choiceOption.optionName,
    description: choiceOption.features[0]?.feature.description ?? "",
  }])).values()];
  if (options.length === 0) return { ok: false, error: "У класів персонажа немає метамагії" };

  return { ok: true, offer: { chosenIds: listChosenIds(pers), bookCount: countSorcererBookPicks(pers), options } };
}

export async function saveMetamagicChoice(persId: number, wantedIds: number[]): Promise<{ ok: true; changed: boolean } | Failure> {
  const accessError = await findEditAccessError(persId);
  if (accessError) return { ok: false, error: accessError };
  if (!Array.isArray(wantedIds) || !wantedIds.every(Number.isInteger)) return { ok: false, error: "Невідома метамагія" };
  const pers = await loadPersForMetamagic(persId);
  if (!pers) return { ok: false, error: "Персонажа не знайдено" };

  const allowed = await prisma.classChoiceOption.findMany({
    where: { ruleset: pers.ruleset, classId: { in: listClassIds(pers) }, choiceOption: { groupName: GROUP } },
    select: { choiceOptionId: true, choiceOption: { select: { features: { select: { featureId: true } } } } },
  });
  const change = findMetamagicChoiceChange(listChosenIds(pers), wantedIds, allowed.map((link) => link.choiceOptionId));
  if ("error" in change) return { ok: false, error: change.error };
  if (change.addIds.length === 0 && change.removeIds.length === 0) return { ok: true, changed: false };

  const featuresOf = (ids: number[]) => allowed.filter((link) => ids.includes(link.choiceOptionId)).flatMap((link) => link.choiceOption.features.map((entry) => entry.featureId));
  const keptFeatureIds = new Set([...featuresOf(wantedIds), ...pers.feats.flatMap((persFeat) => persFeat.choices.flatMap((choice) => choice.choiceOption.features.map((entry) => entry.featureId)))]);
  const removedFeatureIds = featuresOf(change.removeIds).filter((featureId) => !keptFeatureIds.has(featureId));

  await prisma.$transaction([
    prisma.persFeature.deleteMany({ where: { persId, featureId: { in: removedFeatureIds } } }),
    prisma.pers.update({
      where: { persId },
      data: { choiceOptions: { disconnect: change.removeIds.map((choiceOptionId) => ({ choiceOptionId })), connect: change.addIds.map((choiceOptionId) => ({ choiceOptionId })) } },
    }),
    prisma.persFeature.createMany({ data: featuresOf(change.addIds).map((featureId) => ({ persId, featureId })), skipDuplicates: true }),
  ]);
  revalidatePath(`/char/${persId}`);
  revalidatePath(`/character/${persId}`);
  return { ok: true, changed: true };
}

async function findEditAccessError(persId: number): Promise<string | null> {
  const userId = await findCurrentUserId();
  if (!userId) return "Не авторизовано";
  return (await canEditPers(persId, userId)) ? null : "Немає доступу до персонажа";
}

function loadPersForMetamagic(persId: number) {
  return prisma.pers.findUnique({
    where: { persId },
    select: {
      ruleset: true,
      level: true,
      classId: true,
      class: { select: { name: true } },
      multiclasses: { select: { classId: true, classLevel: true, class: { select: { name: true } } } },
      choiceOptions: { where: { groupName: GROUP }, select: { choiceOptionId: true } },
      feats: { select: { choices: { select: { choiceOption: { select: { features: { select: { featureId: true } } } } } } } },
    },
  });
}

type PersForMetamagic = NonNullable<Awaited<ReturnType<typeof loadPersForMetamagic>>>;

function listClassIds(pers: PersForMetamagic): number[] {
  return [pers.classId, ...pers.multiclasses.map((row) => row.classId)];
}

function listChosenIds(pers: PersForMetamagic): number[] {
  return pers.choiceOptions.map((option) => option.choiceOptionId);
}

function countSorcererBookPicks(pers: PersForMetamagic): number {
  const classes = [
    { className: String(pers.class.name), classLevel: findMainClassLevel(pers.level, pers.multiclasses) },
    ...pers.multiclasses.map((row) => ({ className: String(row.class.name), classLevel: row.classLevel })),
  ].filter((entry) => entry.className.startsWith("SORCERER"));
  return classes.reduce((total, entry) => total + countBookMetamagicPicks(entry.classLevel, (levelAfter) =>
    picksAtLevelForGroup({ scope: "class", groupName: GROUP, className: entry.className, levelAfter })), 0);
}
