"use server";

import { revalidatePath } from "next/cache";
import { Skills } from "@prisma/client";
import { z } from "zod";
import { findPersEditProblem } from "@/lib/actions/pers-edit-access";
import { backgroundAsiChoiceSchema, featAcquisitionSchema } from "@/lib/zod/schemas/persCreateSchema";
import { changePersBackground, type BackgroundChangeInput } from "@/server/db/background-change";
import { signalPersRooms } from "@/server/db/game-sessions";
import type { IdentityChangeResult } from "@/server/db/identity-change";

const idSchema = z.number().int().positive();
const changeSchema = z.object({
  backgroundId: idSchema,
  removedSkills: z.array(z.nativeEnum(Skills)),
  addedSkills: z.array(z.nativeEnum(Skills)),
  abilityChange: z.object({ previous: backgroundAsiChoiceSchema.nullable(), next: backgroundAsiChoiceSchema.nullable() }).nullable(),
  removedFeatIds: z.array(idSchema),
  gainedFeat: featAcquisitionSchema.nullable(),
});

export async function changeBackgroundOfPers(persId: number, change: BackgroundChangeInput): Promise<IdentityChangeResult> {
  const accessProblem = await findPersEditProblem(persId);
  if (accessProblem) return { success: false, error: accessProblem };

  const parsed = changeSchema.safeParse(change);
  if (!parsed.success) return { success: false, error: "Некоректні дані передісторії" };

  try {
    const result = await changePersBackground(persId, parsed.data);
    if ("error" in result) return { success: false, error: result.error };
    await signalPersRooms(persId).catch(() => undefined);
    for (const path of [`/char/${persId}`, "/char/home", `/character/${persId}`]) revalidatePath(path);
    return result;
  } catch (error) {
    console.error("Error changing pers background:", error);
    return { success: false, error: "Не вдалося змінити передісторію" };
  }
}
