import { prisma } from "@/lib/prisma";
import type { RaceSelection } from "@/rules/race-change";
import { toAbilityScores } from "@/server/db/identity-change";
import { parseOriginChoices } from "@/server/db/origin-choices";

export type OriginChangePers = NonNullable<Awaited<ReturnType<typeof findOriginChangePers>>>;

export async function findOriginChangePers(persId: number) {
  const pers = await prisma.pers.findUnique({
    where: { persId },
    select: {
      persId: true,
      name: true,
      ruleset: true,
      level: true,
      str: true, dex: true, con: true, int: true, wis: true, cha: true,
      raceId: true,
      subraceId: true,
      backgroundId: true,
      originChoices: true,
      class: { select: { name: true, spellcastingType: true } },
      subclass: { select: { spellcastingType: true } },
      multiclasses: { select: { class: { select: { spellcastingType: true } }, subclass: { select: { spellcastingType: true } } } },
      raceVariants: { select: { raceVariantId: true } },
      raceChoiceOptions: { select: { optionId: true } },
      skills: { select: { name: true, proficiencyType: true } },
      feats: { select: { featId: true } },
      choiceOptions: { select: { choiceOptionId: true } },
      persSpells: { select: { spellId: true, origin: true } },
    },
  });
  if (!pers) return null;

  const casters = [pers.class, pers.subclass, ...pers.multiclasses.flatMap((entry) => [entry.class, entry.subclass])];
  const race: RaceSelection & { raceId: number } = {
    raceId: pers.raceId,
    subraceId: pers.subraceId,
    raceVariantId: pers.raceVariants[0]?.raceVariantId ?? null,
    optionIds: pers.raceChoiceOptions.map(({ optionId }) => optionId),
  };
  return {
    persId: pers.persId,
    name: pers.name,
    ruleset: pers.ruleset,
    level: pers.level,
    scores: toAbilityScores(pers),
    className: pers.class.name,
    hasSpellcasting: casters.some((caster) => caster && caster.spellcastingType !== "NONE"),
    race,
    backgroundId: pers.backgroundId,
    originChoices: parseOriginChoices(pers.originChoices),
    skills: pers.skills,
    featIds: pers.feats.map(({ featId }) => featId),
    choiceOptionIds: pers.choiceOptions.map(({ choiceOptionId }) => choiceOptionId),
    spells: pers.persSpells,
  };
}
