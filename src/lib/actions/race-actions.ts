"use server";

import { revalidatePath } from "next/cache";
import { Skills } from "@prisma/client";
import { z } from "zod";
import { findPersEditProblem } from "@/lib/actions/pers-edit-access";
import { featAcquisitionSchema } from "@/lib/zod/schemas/persCreateSchema";
import { signalPersRooms } from "@/server/db/game-sessions";
import type { IdentityChangeResult } from "@/server/db/identity-change";
import { racialBonusSchema } from "@/server/db/origin-choices";
import { changePersRace, type RaceChangeInput } from "@/server/db/race-change";

const idSchema = z.number().int().positive();
const changeSchema = z.object({
  raceId: idSchema,
  subraceId: idSchema.nullable(),
  raceVariantId: idSchema.nullable(),
  optionIds: z.array(idSchema),
  removedSkills: z.array(z.nativeEnum(Skills)),
  addedSkills: z.array(z.nativeEnum(Skills)),
  previousBonus: racialBonusSchema,
  nextBonus: racialBonusSchema,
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
    await signalPersRooms(persId).catch(() => undefined);
    for (const path of [`/char/${persId}`, "/char/home", `/character/${persId}`]) revalidatePath(path);
    return result;
  } catch (error) {
    console.error("Error changing pers race:", error);
    return { success: false, error: "Не вдалося змінити расу" };
  }
}
