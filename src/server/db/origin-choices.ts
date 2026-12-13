import { Ability, Skills, type Prisma } from "@prisma/client";
import { z } from "zod";
import { hasRaceFeatChoice } from "@/lib/components/characterCreator/creation-step-resolver";
import { backgroundAsiChoiceSchema, type PersFormData } from "@/lib/zod/schemas/persCreateSchema";
import { listFixedSkillProficiencies } from "@/rules/proficiency";
import { listRaceSkills, type RaceSkillSources } from "@/rules/race-change";

const ALL_SKILLS = Object.values(Skills);

export const racialBonusSchema = z.object({
  isDefaultASI: z.boolean(),
  choices: z.array(z.object({ groupIndex: z.number().int().min(0), choiceCount: z.number().int().min(0), selectedAbilities: z.array(z.nativeEnum(Ability)) })).max(10),
});

/** Незаписане поле означає «невідомо»: тоді крок зі старим походженням питає гравця. */
const originChoicesSchema = z.object({
  race: z.object({ bonus: racialBonusSchema, skills: z.array(z.string()).optional(), featIds: z.array(z.number().int()).optional() }).optional(),
  background: z.object({ asi: backgroundAsiChoiceSchema.nullable(), skills: z.array(z.string()).optional() }).optional(),
});

export type OriginChoices = z.infer<typeof originChoicesSchema>;

type CreationOrigin = RaceSkillSources & {
  race: { name: string };
  variant: { name: string } | null;
  background: { skillProficiencies: unknown };
  areSkillsChosenFreely: boolean;
};

export function parseOriginChoices(value: unknown): OriginChoices {
  return originChoicesSchema.safeParse(value).data ?? {};
}

export function buildCreationOriginChoices(data: PersFormData, origin: CreationOrigin): OriginChoices {
  const picked = data.skillsSchema?.basicChoices;
  const areSkillsKnown = picked !== undefined && !origin.areSkillsChosenFreely;
  const { isDefaultASI, racialBonusChoiceSchema } = data;

  return {
    race: {
      bonus: { isDefaultASI, choices: racialBonusChoiceSchema?.[isDefaultASI ? "basicChoices" : "tashaChoices"] ?? [] },
      skills: areSkillsKnown ? mergeSkills(listRaceSkills(origin, ALL_SKILLS), picked.race) : undefined,
      featIds: data.featId && hasRaceFeatChoice(origin.race.name, origin.variant?.name) ? [data.featId] : undefined,
    },
    background: {
      asi: data.backgroundAsiChoice ?? null,
      skills: data.backgroundCustomization?.skills ?? (areSkillsKnown ? mergeSkills(listFixedSkillProficiencies(origin.background.skillProficiencies, ALL_SKILLS), picked.background) : undefined),
    },
  };
}

/** Заміна раси не чіпає записаного про передісторію, і навпаки. */
export function replaceOriginChoices(saved: Prisma.JsonValue, changed: OriginChoices): OriginChoices {
  return { ...parseOriginChoices(saved), ...changed };
}

function mergeSkills(fixed: readonly string[], picked: readonly string[]): string[] {
  return [...new Set([...fixed, ...picked])];
}
