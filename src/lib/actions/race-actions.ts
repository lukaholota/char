"use server";

import { revalidatePath } from "next/cache";
import { Ability, Skills } from "@prisma/client";
import { z } from "zod";
import { findPersEditProblem } from "@/lib/actions/pers-edit-access";
import { featAcquisitionSchema } from "@/lib/zod/schemas/persCreateSchema";
import type { IdentityChangeResult } from "@/server/db/identity-change";
import { changePersRace, type RaceChangeInput } from "@/server/db/race-change";

const idSchema = z.number().int().positive();
const bonusSchema = z.object({
  isDefaultASI: z.boolean(),
  choices: z.array(z.object({ groupIndex: z.number().int().min(0), choiceCount: z.number().int().min(0), selectedAbilities: z.array(z.nativeEnum(Ability)) })).max(10),
});
const changeSchema = z.object({
  raceId: idSchema,
  subraceId: idSchema.nullable(),
  raceVariantId: idSchema.nullable(),
  optionIds: z.array(idSchema),
  removedSkills: z.array(z.nativeEnum(Skills)),
  addedSkills: z.array(z.nativeEnum(Skills)),
  previousBonus: bonusSchema,
  nextBonus: bonusSchema,
  removedFeatIds: z.array(idSchema),
  gainedFeat: featAcquisitionSchema.nullable(),
  spellIds: z.array(idSchema),
});

export async function changeRaceOfPers(persId: number, change: RaceChangeInput): Promise<IdentityChangeResult> {
  const accessProblem = await findPersEditProblem(persId);
  if (accessProblem) return { success: false, error: accessProblem };

  const parsed = changeSchema.safeParse(change);
  if (!parsed.success) return { success: false, error: "Некоректні дані раси" };

  try {
    const result = await changePersRace(persId, parsed.data);
    if ("error" in result) return { success: false, error: result.error };
    for (const path of [`/char/${persId}`, "/char/home", `/character/${persId}`]) revalidatePath(path);
    return result;
  } catch (error) {
    console.error("Error changing pers race:", error);
    return { success: false, error: "Не вдалося змінити расу" };
  }
}
